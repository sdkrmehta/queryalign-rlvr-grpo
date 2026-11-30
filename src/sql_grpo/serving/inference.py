"""Local LLM Inference Backend for QueryAlign Serving.

Loads Qwen2.5-Coder-1.5B-Instruct and trained PEFT LoRA adapters (GRPO / SFT)
strictly from local directories or Hugging Face Hub checkpoints with zero
external SQL-generation API calls.
"""

from __future__ import annotations

from contextlib import nullcontext
from dataclasses import dataclass, field
import hashlib
import importlib.util
import inspect
import logging
import os
from pathlib import Path
import threading
import time
from typing import Any, Dict, List, Optional, Protocol

import yaml

logger = logging.getLogger(__name__)

_REPO_ROOT = Path(__file__).resolve().parents[3]
_DEFAULT_CONFIG_PATH = _REPO_ROOT / "configs" / "serving.yaml"


def load_local_env(dotenv_path: Optional[str | Path] = None) -> None:
    """Load local .env configuration once without overriding existing environment variables."""
    try:
        from dotenv import load_dotenv
    except ImportError:
        return

    candidate = Path(dotenv_path) if dotenv_path else (_REPO_ROOT / ".env")
    if not candidate.is_file():
        cwd_env = Path.cwd() / ".env"
        if cwd_env.is_file():
            candidate = cwd_env
    if candidate.is_file():
        load_dotenv(dotenv_path=candidate, override=False)


class ModelUnavailableError(RuntimeError):
    """Raised when local open-weight model dependencies or checkpoints cannot be loaded."""


def _parse_env_bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


def _parse_env_int(name: str, default: Optional[int]) -> Optional[int]:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    try:
        return int(raw.strip())
    except ValueError:
        logger.warning("Ignoring invalid integer env var %s=%r", name, raw)
        return default


def _resolve_cpu_torch_dtype(torch_mod: Any, configured: str) -> Any:
    norm = (configured or "float32").strip().lower()
    if norm in ("bf16", "bfloat16", "auto"):
        return torch_mod.bfloat16
    if norm in ("fp16", "float16", "half"):
        return torch_mod.float16
    return torch_mod.float32


@dataclass
class ServingModelConfig:
    """Configuration for local base model, LoRA adapters, and decoding parameters."""

    base_model_id: str = "Qwen/Qwen2.5-Coder-1.5B-Instruct"
    revision: str = "main"
    default_adapter: str = "./outputs/grpo/final_adapter"
    sft_adapter: str = "./outputs/sft/best_adapter"
    grpo_adapter_repo_id: Optional[str] = None
    sft_adapter_repo_id: Optional[str] = None
    hf_token: Optional[str] = None
    device: str = "auto"
    cpu_dtype: str = "float32"
    load_in_4bit: bool = True
    lazy_load: bool = True
    torch_num_threads: Optional[int] = None
    max_prompt_tokens: int = 1536
    max_new_tokens: int = 256
    sampling_temperature: float = 0.8
    sampling_top_p: float = 0.95
    num_candidates: int = 8
    min_plurality_threshold: int = 3


@dataclass
class InferenceOutput:
    """Raw completions and timing metadata produced by local model generation."""

    completions: List[str]
    generation_latency_ms: float
    model_choice: str
    base_model_id: str
    adapter_sha256: Optional[str] = None
    truncated_flags: List[bool] = field(default_factory=list)


class SQLInferenceBackend(Protocol):
    """Protocol implemented by local model inference backends (and test doubles)."""

    def is_ready(self) -> bool:
        """Return whether the model and adapters are currently loaded in memory."""

    def status(self) -> Dict[str, Any]:
        """Return non-sensitive diagnostic status for readiness checks."""

    def generate(
        self,
        prompt_messages: List[Dict[str, str]],
        num_candidates: int = 1,
        model_choice: str = "SFT + GRPO (RLVR)",
        temperature: Optional[float] = None,
        top_p: Optional[float] = None,
        max_new_tokens: Optional[int] = None,
    ) -> InferenceOutput:
        """Generate one greedy or N stochastic completions locally."""


def _compute_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest().upper()


def _resolve_adapter_dir(configured: Optional[str], fallbacks: List[str]) -> Optional[Path]:
    """Resolve a local adapter directory containing adapter_model.safetensors."""
    candidates: List[str] = []
    if configured:
        candidates.append(configured)
    candidates.extend(fallbacks)

    for raw in candidates:
        p = Path(raw)
        search_paths = [p] if p.is_absolute() else [Path.cwd() / p, _REPO_ROOT / p]
        for candidate in search_paths:
            resolved = candidate.resolve(strict=False)
            if (resolved / "adapter_model.safetensors").is_file():
                return resolved
    return None


def _download_adapter_repo(repo_id: str, hf_token: Optional[str] = None) -> Path:
    """Download a PEFT adapter repository from Hugging Face Hub into HF_HOME cache."""
    from huggingface_hub import snapshot_download

    kwargs: Dict[str, Any] = {"repo_id": repo_id}
    if hf_token:
        kwargs["token"] = hf_token
    local_dir = Path(snapshot_download(**kwargs)).resolve(strict=False)
    if not (local_dir / "adapter_model.safetensors").is_file():
        raise ModelUnavailableError(
            f"Adapter repository '{repo_id}' does not contain adapter_model.safetensors."
        )
    return local_dir


def _resolve_cached_hf_snapshot(
    repo_id: str,
    revision: Optional[str] = None,
    token: Optional[str] = None,
) -> Optional[Path]:
    """Return a complete cached Hugging Face snapshot path if config and weights exist offline."""
    try:
        from huggingface_hub import snapshot_download
    except ImportError:
        return None

    kwargs: Dict[str, Any] = {"repo_id": repo_id, "local_files_only": True}
    if revision:
        kwargs["revision"] = revision
    if token:
        kwargs["token"] = token
    try:
        snap_dir = Path(snapshot_download(**kwargs)).resolve(strict=False)
    except Exception:
        return None

    has_config = (snap_dir / "config.json").is_file()
    has_weights = any(snap_dir.glob("*.safetensors")) or any(snap_dir.glob("*.bin"))
    if has_config and has_weights:
        return snap_dir
    return None


def load_serving_config(config_path: Optional[str | Path] = None) -> ServingModelConfig:
    """Load serving configuration from YAML with environment variable overrides."""
    load_local_env()
    if config_path:
        path = Path(config_path)
    elif _DEFAULT_CONFIG_PATH.is_file():
        path = _DEFAULT_CONFIG_PATH
    else:
        path = Path.cwd() / "configs" / "serving.yaml"
    raw: Dict[str, Any] = {}
    if path.is_file():
        with open(path, "r", encoding="utf-8") as f:
            raw = yaml.safe_load(f) or {}

    model_cfg = raw.get("model", {})
    gen_cfg = raw.get("generation", {})

    output_root = os.getenv("OUTPUT_ROOT")
    default_grpo = model_cfg.get("default_adapter", "./outputs/grpo/final_adapter")
    default_sft = model_cfg.get("sft_adapter", "./outputs/sft/best_adapter")
    if output_root and not os.getenv("GRPO_ADAPTER_PATH"):
        default_grpo = str(Path(output_root) / "grpo" / "final_adapter")
    if output_root and not os.getenv("SFT_ADAPTER_PATH"):
        default_sft = str(Path(output_root) / "sft" / "best_adapter")

    return ServingModelConfig(
        base_model_id=os.getenv("MODEL_ID") or model_cfg.get("base_model_id", "Qwen/Qwen2.5-Coder-1.5B-Instruct"),
        revision=os.getenv("MODEL_REVISION") or model_cfg.get("revision", "main"),
        default_adapter=os.getenv("GRPO_ADAPTER_PATH") or default_grpo,
        sft_adapter=os.getenv("SFT_ADAPTER_PATH") or default_sft,
        grpo_adapter_repo_id=(os.getenv("GRPO_ADAPTER_REPO_ID") or model_cfg.get("grpo_adapter_repo_id") or None),
        sft_adapter_repo_id=(os.getenv("SFT_ADAPTER_REPO_ID") or model_cfg.get("sft_adapter_repo_id") or None),
        hf_token=os.getenv("HF_TOKEN") or None,
        device=os.getenv("SERVING_DEVICE") or model_cfg.get("device", "auto"),
        cpu_dtype=os.getenv("SERVING_CPU_DTYPE") or model_cfg.get("cpu_dtype", "float32"),
        load_in_4bit=_parse_env_bool("SERVING_LOAD_IN_4BIT", bool(model_cfg.get("load_in_4bit", True))),
        lazy_load=_parse_env_bool("SERVING_LAZY_LOAD", bool(model_cfg.get("lazy_load", True))),
        torch_num_threads=_parse_env_int("TORCH_NUM_THREADS", model_cfg.get("torch_num_threads")),
        max_prompt_tokens=_parse_env_int("MAX_PROMPT_TOKENS", int(gen_cfg.get("max_prompt_tokens", 1536))) or 1536,
        max_new_tokens=_parse_env_int("MAX_NEW_TOKENS", int(gen_cfg.get("max_new_tokens", 256))) or 256,
        sampling_temperature=float(gen_cfg.get("sampling_temperature", 0.8)),
        sampling_top_p=float(gen_cfg.get("sampling_top_p", 0.95)),
        num_candidates=_parse_env_int("NUM_CANDIDATES", int(gen_cfg.get("num_candidates", 8))) or 8,
        min_plurality_threshold=_parse_env_int(
            "MIN_PLURALITY_THRESHOLD", int(gen_cfg.get("min_plurality_threshold", 3))
        ) or 3,
    )


class LocalSQLInferenceBackend:
    """Thread-safe local Hugging Face Transformers + PEFT inference backend."""

    _GRPO_FALLBACKS = [
        "./outputs/grpo/final_adapter",
        "./outputs/grpo/run_001/final_adapter",
        "./artifacts/phase_4/grpo/final_adapter",
        "./artifacts/phase_4/outputs/grpo/final_adapter",
        "./artifacts/Backup/phase_4/grpo/final_adapter",
    ]
    _SFT_FALLBACKS = [
        "./outputs/sft/best_adapter",
        "./outputs/sft/run_001/best_adapter",
        "./artifacts/phase_2&3/outputs/sft/best_adapter",
        "./artifacts/Backup/phase_2&3/outputs/sft/best_adapter",
    ]

    def __init__(self, config: Optional[ServingModelConfig] = None):
        self.config = config or load_serving_config()
        self._load_lock = threading.Lock()
        self._gen_lock = threading.Lock()
        self._tokenizer: Any = None
        self._model: Any = None
        self._device: Any = None
        self._grpo_adapter_dir: Optional[Path] = None
        self._sft_adapter_dir: Optional[Path] = None
        self._grpo_sha256: Optional[str] = None
        self._sft_sha256: Optional[str] = None
        self._loaded_adapters: List[str] = []
        self._load_error: Optional[str] = None

        if not self.config.lazy_load:
            self._ensure_loaded()

    def is_ready(self) -> bool:
        return self._model is not None and self._tokenizer is not None

    def status(self) -> Dict[str, Any]:
        return {
            "loaded": self.is_ready(),
            "base_model_id": self.config.base_model_id,
            "revision": self.config.revision,
            "device": str(self._device) if self._device is not None else self.config.device,
            "cpu_dtype": self.config.cpu_dtype,
            "active_adapters": list(self._loaded_adapters),
            "grpo_adapter_sha256": self._grpo_sha256,
            "sft_adapter_sha256": self._sft_sha256,
            "error": self._load_error,
        }

    def _ensure_loaded(self) -> None:
        if self.is_ready():
            return

        with self._load_lock:
            if self.is_ready():
                return

            try:
                import torch
                from peft import PeftModel
                from transformers import AutoModelForCausalLM, AutoTokenizer
            except ImportError as exc:
                self._load_error = f"Missing local ML inference dependency: {exc}"
                raise ModelUnavailableError(
                    "Local ML dependencies (torch, transformers, peft, accelerate) are required "
                    f"for inference: {exc}"
                ) from exc

            if self.config.torch_num_threads and self.config.torch_num_threads > 0:
                try:
                    torch.set_num_threads(self.config.torch_num_threads)
                except Exception as exc:
                    logger.warning("Failed to set torch_num_threads=%s: %s", self.config.torch_num_threads, exc)

            grpo_dir = _resolve_adapter_dir(self.config.default_adapter, self._GRPO_FALLBACKS)
            if grpo_dir is None and self.config.grpo_adapter_repo_id:
                try:
                    grpo_dir = _download_adapter_repo(
                        self.config.grpo_adapter_repo_id,
                        hf_token=self.config.hf_token,
                    )
                except ModelUnavailableError:
                    raise
                except Exception as exc:
                    self._load_error = f"Failed to download GRPO adapter repo: {type(exc).__name__}"
                    raise ModelUnavailableError(
                        f"Failed to download GRPO adapter repo '{self.config.grpo_adapter_repo_id}': {exc}"
                    ) from exc

            if grpo_dir is None:
                self._load_error = f"GRPO adapter weights not found at {self.config.default_adapter}"
                raise ModelUnavailableError(
                    f"Trained GRPO adapter not found (checked {self.config.default_adapter})."
                )

            sft_dir = _resolve_adapter_dir(self.config.sft_adapter, self._SFT_FALLBACKS)
            if sft_dir is None and self.config.sft_adapter_repo_id:
                try:
                    sft_dir = _download_adapter_repo(
                        self.config.sft_adapter_repo_id,
                        hf_token=self.config.hf_token,
                    )
                except Exception as exc:
                    logger.warning("Optional SFT adapter repo download failed (%s); continuing with GRPO only.", type(exc).__name__)
                    sft_dir = None

            self._grpo_adapter_dir = grpo_dir
            self._sft_adapter_dir = sft_dir
            self._grpo_sha256 = _compute_sha256(grpo_dir / "adapter_model.safetensors")
            if sft_dir is not None:
                self._sft_sha256 = _compute_sha256(sft_dir / "adapter_model.safetensors")

            req_device = (self.config.device or "auto").lower()
            use_cuda = req_device in ("auto", "cuda") and torch.cuda.is_available()
            if req_device == "cuda" and not use_cuda:
                logger.warning("CUDA requested in serving config but unavailable; falling back to CPU.")

            try:
                is_local_base = Path(self.config.base_model_id).exists()
                cached_base = (
                    None
                    if is_local_base
                    else _resolve_cached_hf_snapshot(
                        self.config.base_model_id,
                        revision=self.config.revision,
                        token=self.config.hf_token,
                    )
                )
                base_source = str(cached_base) if cached_base is not None else self.config.base_model_id
                offline_base = cached_base is not None

                tok_source = str(grpo_dir) if (grpo_dir / "tokenizer_config.json").is_file() else base_source
                tok_kwargs: Dict[str, Any] = {"trust_remote_code": False}
                if tok_source == base_source:
                    if offline_base:
                        tok_kwargs["local_files_only"] = True
                    elif not is_local_base:
                        if self.config.revision:
                            tok_kwargs["revision"] = self.config.revision
                        if self.config.hf_token:
                            tok_kwargs["token"] = self.config.hf_token
                tokenizer = AutoTokenizer.from_pretrained(tok_source, **tok_kwargs)
                if tokenizer.pad_token is None:
                    tokenizer.pad_token = tokenizer.eos_token
                tokenizer.padding_side = "left"

                model_kwargs: Dict[str, Any] = {"trust_remote_code": False}
                if offline_base:
                    model_kwargs["local_files_only"] = True
                elif not is_local_base:
                    if self.config.revision:
                        model_kwargs["revision"] = self.config.revision
                    if self.config.hf_token:
                        model_kwargs["token"] = self.config.hf_token
                if importlib.util.find_spec("accelerate") is not None:
                    model_kwargs["low_cpu_mem_usage"] = True

                dtype_kw = (
                    "dtype"
                    if "dtype" in inspect.signature(AutoModelForCausalLM.from_pretrained).parameters
                    else "torch_dtype"
                )

                if use_cuda:
                    major, _ = torch.cuda.get_device_capability(0)
                    compute_dtype = torch.bfloat16 if major >= 8 else torch.float16
                    model_kwargs[dtype_kw] = compute_dtype
                    model_kwargs["device_map"] = {"": 0}

                    if self.config.load_in_4bit:
                        try:
                            from transformers import BitsAndBytesConfig

                            model_kwargs["quantization_config"] = BitsAndBytesConfig(
                                load_in_4bit=True,
                                bnb_4bit_quant_type="nf4",
                                bnb_4bit_compute_dtype=compute_dtype,
                                bnb_4bit_use_double_quant=True,
                            )
                        except Exception as bnb_exc:
                            logger.warning("4-bit BitsAndBytes unavailable (%s); loading %s.", bnb_exc, compute_dtype)

                    target_device = torch.device("cuda:0")
                else:
                    cpu_dtype = _resolve_cpu_torch_dtype(torch, self.config.cpu_dtype)
                    model_kwargs[dtype_kw] = cpu_dtype
                    target_device = torch.device("cpu")

                base_model = AutoModelForCausalLM.from_pretrained(base_source, **model_kwargs)
                if not use_cuda:
                    base_model = base_model.to(target_device)

                peft_model = PeftModel.from_pretrained(
                    base_model,
                    str(grpo_dir),
                    adapter_name="grpo",
                    is_trainable=False,
                )
                loaded_adapters = ["grpo"]
                if sft_dir is not None:
                    peft_model.load_adapter(str(sft_dir), adapter_name="sft", is_trainable=False)
                    loaded_adapters.append("sft")

                peft_model.set_adapter("grpo")
                peft_model.eval()

                self._tokenizer = tokenizer
                self._model = peft_model
                self._device = target_device
                self._loaded_adapters = loaded_adapters
                self._load_error = None
                logger.info(
                    "Loaded local model %s (%s, dtype=%s) with adapters=%s grpo_sha256=%s",
                    self.config.base_model_id,
                    target_device,
                    self.config.cpu_dtype if not use_cuda else "cuda",
                    loaded_adapters,
                    self._grpo_sha256,
                )
            except ModelUnavailableError:
                raise
            except Exception as exc:
                self._load_error = f"{type(exc).__name__}: {exc}"
                raise ModelUnavailableError(
                    f"Failed to load local model '{self.config.base_model_id}': {exc}"
                ) from exc

    def _select_adapter_context(self, model_choice: str):
        choice_low = (model_choice or "").lower()
        if "zero-shot" in choice_low or "zero shot" in choice_low or choice_low == "base":
            return self._model.disable_adapter(), None
        if "sft" in choice_low and "grpo" not in choice_low and "rlvr" not in choice_low:
            if "sft" not in self._loaded_adapters:
                raise ModelUnavailableError("SFT baseline adapter is not loaded.")
            self._model.set_adapter("sft")
            return nullcontext(), self._sft_sha256
        self._model.set_adapter("grpo")
        return nullcontext(), self._grpo_sha256

    def generate(
        self,
        prompt_messages: List[Dict[str, str]],
        num_candidates: int = 1,
        model_choice: str = "SFT + GRPO (RLVR)",
        temperature: Optional[float] = None,
        top_p: Optional[float] = None,
        max_new_tokens: Optional[int] = None,
    ) -> InferenceOutput:
        self._ensure_loaded()
        import torch

        max_tokens = max_new_tokens or self.config.max_new_tokens
        temp = self.config.sampling_temperature if temperature is None else temperature
        p_val = self.config.sampling_top_p if top_p is None else top_p

        prompt_text = self._tokenizer.apply_chat_template(
            prompt_messages,
            tokenize=False,
            add_generation_prompt=True,
        )
        inputs = self._tokenizer(
            prompt_text,
            return_tensors="pt",
            truncation=True,
            max_length=self.config.max_prompt_tokens,
        )
        inputs = {k: v.to(self._device) for k, v in inputs.items()}
        input_len = int(inputs["input_ids"].shape[1])

        gen_kwargs: Dict[str, Any] = {
            "max_new_tokens": max_tokens,
            "pad_token_id": self._tokenizer.pad_token_id,
            "eos_token_id": self._tokenizer.eos_token_id,
        }
        if num_candidates > 1:
            gen_kwargs.update(
                {
                    "do_sample": True,
                    "temperature": max(temp, 1e-4),
                    "top_p": p_val,
                    "num_return_sequences": num_candidates,
                }
            )
        else:
            gen_kwargs.update(
                {
                    "do_sample": False,
                    "temperature": None,
                    "top_p": None,
                    "top_k": None,
                    "num_return_sequences": 1,
                }
            )

        t0 = time.perf_counter()
        with self._gen_lock:
            ctx, active_sha = self._select_adapter_context(model_choice)
            with ctx, torch.inference_mode():
                outputs = self._model.generate(**inputs, **gen_kwargs)
        latency_ms = (time.perf_counter() - t0) * 1000.0

        completions: List[str] = []
        truncated_flags: List[bool] = []
        eos_id = self._tokenizer.eos_token_id
        for seq in outputs:
            gen_tokens = seq[input_len:]
            is_trunc = len(gen_tokens) >= max_tokens and (eos_id is None or int(gen_tokens[-1]) != int(eos_id))
            truncated_flags.append(bool(is_trunc))
            completions.append(self._tokenizer.decode(gen_tokens, skip_special_tokens=True))

        return InferenceOutput(
            completions=completions,
            generation_latency_ms=latency_ms,
            model_choice=model_choice,
            base_model_id=self.config.base_model_id,
            adapter_sha256=active_sha,
            truncated_flags=truncated_flags,
        )

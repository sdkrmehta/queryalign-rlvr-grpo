"""Runtime Bootstrap for Render & Container Deployments.

Ensures deterministic SQLite fixtures exist under DATA_ROOT, optionally hydrates
trained LoRA adapter archives (with SHA-256 and Zip-Slip checks) into OUTPUT_ROOT,
and optionally acquires Spider 1.0 databases when DOWNLOAD_SPIDER_ON_BOOT=true.
"""

from __future__ import annotations

import logging
import os
from pathlib import Path
import shutil
import tempfile
from typing import Optional

from sql_grpo.data.download import acquire_dataset_archive, safe_extract_zip
from sql_grpo.data.fixtures.create_fixtures import create_test_db

logger = logging.getLogger(__name__)


def _parse_bool(raw: Optional[str], default: bool = False) -> bool:
    if raw is None or not raw.strip():
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


def ensure_fixture_database(data_root: str | Path) -> Path:
    """Create test_company.sqlite inside data_root/fixtures if missing or empty."""
    root = Path(data_root)
    fixture_db = root / "fixtures" / "test_company.sqlite"
    if not fixture_db.is_file() or fixture_db.stat().st_size == 0:
        logger.info("Creating deterministic fixture database at %s", fixture_db)
        create_test_db(fixture_db)
    return fixture_db


def _find_extracted_adapter_root(extract_dir: Path) -> Optional[Path]:
    """Locate the directory containing adapter_model.safetensors inside an extracted archive."""
    if (extract_dir / "adapter_model.safetensors").is_file():
        return extract_dir
    matches = sorted(extract_dir.rglob("adapter_model.safetensors"))
    if not matches:
        return None
    return matches[0].parent


def ensure_adapter_from_archive(
    target_dir: Path,
    archive_url: Optional[str],
    expected_sha256: Optional[str] = None,
    label: str = "adapter",
) -> Optional[Path]:
    """Download and extract a zipped PEFT adapter archive safely if target weights are absent."""
    if (target_dir / "adapter_model.safetensors").is_file():
        return target_dir
    if not archive_url or not archive_url.strip():
        return None

    clean_url = archive_url.strip()
    target_dir.parent.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix=f"sqlgrpo_{label}_") as tmp:
        tmp_path = Path(tmp)
        archive_path = tmp_path / f"{label}.zip"
        logger.info("Fetching %s archive into temporary staging directory.", label)
        acquire_dataset_archive(
            urls=[clean_url],
            dest_path=archive_path,
            expected_sha256=expected_sha256 or None,
            force=True,
        )
        extract_dir = tmp_path / "extracted"
        safe_extract_zip(archive_path, extract_dir, overwrite=True)

        src_adapter_dir = _find_extracted_adapter_root(extract_dir)
        if src_adapter_dir is None:
            raise ValueError(
                f"Downloaded {label} archive did not contain adapter_model.safetensors."
            )

        if target_dir.exists():
            shutil.rmtree(target_dir)
        shutil.copytree(src_adapter_dir, target_dir)
        logger.info("Provisioned %s adapter weights at %s", label, target_dir)
        return target_dir


def ensure_spider_databases(data_root: str | Path, config_path: str | Path = "configs/data.yaml") -> None:
    """Download and extract Spider 1.0 databases into data_root/raw/spider if absent."""
    import yaml

    root = Path(data_root)
    sentinel = root / "raw" / "spider" / "database" / "concert_singer" / "concert_singer.sqlite"
    if sentinel.is_file():
        return

    cfg_file = Path(config_path)
    if not cfg_file.is_file():
        cfg_file = Path(__file__).resolve().parents[3] / "configs" / "data.yaml"
    if not cfg_file.is_file():
        logger.warning("Spider config not found at %s; skipping Spider download.", cfg_file)
        return

    cfg = yaml.safe_load(cfg_file.read_text(encoding="utf-8")) or {}
    spider_cfg = cfg.get("datasets", {}).get("spider", {})
    urls = []
    if spider_cfg.get("source_url"):
        urls.append(spider_cfg["source_url"])
    urls.extend(spider_cfg.get("fallback_mirrors", []))

    raw_dir = root / "raw"
    archive_path = raw_dir / "spider.zip"
    logger.info("Bootstrapping Spider 1.0 dataset into %s", raw_dir)
    acquire_dataset_archive(
        urls=urls,
        dest_path=archive_path,
        expected_sha256=spider_cfg.get("sha256"),
        force=False,
    )
    safe_extract_zip(archive_path, raw_dir / "spider", overwrite=False)


def bootstrap_runtime() -> None:
    """Idempotent runtime initialization executed before starting uvicorn."""
    data_root = Path(os.getenv("DATA_ROOT", "./data"))
    output_root = Path(os.getenv("OUTPUT_ROOT", "./outputs"))

    hf_home = os.getenv("HF_HOME")
    if hf_home:
        Path(hf_home).mkdir(parents=True, exist_ok=True)

    ensure_fixture_database(data_root)

    grpo_target = Path(os.getenv("GRPO_ADAPTER_PATH") or (output_root / "grpo" / "final_adapter"))
    ensure_adapter_from_archive(
        target_dir=grpo_target,
        archive_url=os.getenv("GRPO_ADAPTER_ARCHIVE_URL"),
        expected_sha256=os.getenv("GRPO_ADAPTER_ARCHIVE_SHA256"),
        label="grpo",
    )

    sft_target = Path(os.getenv("SFT_ADAPTER_PATH") or (output_root / "sft" / "best_adapter"))
    ensure_adapter_from_archive(
        target_dir=sft_target,
        archive_url=os.getenv("SFT_ADAPTER_ARCHIVE_URL"),
        expected_sha256=os.getenv("SFT_ADAPTER_ARCHIVE_SHA256"),
        label="sft",
    )

    if _parse_bool(os.getenv("DOWNLOAD_SPIDER_ON_BOOT"), default=False):
        ensure_spider_databases(data_root)


def main() -> None:
    logging.basicConfig(
        level=os.getenv("LOG_LEVEL", "INFO"),
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    bootstrap_runtime()


if __name__ == "__main__":
    main()

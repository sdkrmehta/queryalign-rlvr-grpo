# QueryAlign — Autonomous Text-to-SQL Generator (RLVR + GRPO)

*Master Engineering Blueprint V2.0 Implementation*

An open-weight Text-to-SQL system built on `Qwen/Qwen2.5-Coder-1.5B-Instruct` (QLoRA SFT + Group Relative Policy Optimization) with verifiable execution rewards, a 6-layer read-only SQLite sandbox, and Majority@8 confidence-calibrated plurality voting—using **100% local open-weight model inference** (no external SQL Generator APIs).

---

## 📊 Verified Benchmark Results (Spider 1.0 Dev Set)

Full metrics, 20-database breakdown, self-corrections, latency quantiles, and verified SHA-256 checksums are documented in [reports/final_benchmark_report.md](file:///c:/Projects/queryalign-rlvr-grpo/reports/final_benchmark_report.md).

### Stage Progression (`dev[:100]` & Full `N = 1,034` Dev)

| Stage | Scope | Execution Accuracy (EX) | Format / Exec Validity |
| :--- | :---: | :---: | :---: |
| **1. Zero-Shot Baseline** (`02_kaggle_sft_baseline.ipynb`) | `dev[:100]` (`N=100`) | **55.0%** (`55/100`) | `100.0%` fmt / `97.0%` AST / `83.0%` exec |
| **2. QLoRA SFT Baseline** (`02_kaggle_sft_baseline.ipynb`) | `dev[:100]` (`N=100`) | **61.0%** (`61/100`, `+6.0 pp`) | `100.0%` fmt / `99.0%` AST / `80.0%` exec |
| **3a. RLVR + GRPO Greedy** (`03_kaggle_grpo_training.ipynb`) | `dev[:100]` (`N=100`) | **60.0%** (`60/100`, `+5.0 pp` vs ZS) | `100.0%` fmt / `99.0%` AST / `78.0%` exec |
| **3b. RLVR + GRPO Greedy Pass@1** (`04_kaggle_evaluation_majority8.ipynb`) | **Full Dev (`N=1,034`, 20 DBs)** | **57.16%** (`591/1,034`) | `82.21%` valid (`850/1,034`) |
| **4. Majority@8 Consensus Voting** (`04_kaggle_evaluation_majority8.ipynb`) | **Full Dev (`N=1,034`, 20 DBs)** | **63.64%** (`658/1,034`, **`+6.48 pp`**) | **`96.62%` valid** (`999/1,034`) |

- **Consensus Calibration (`N = 1,034`):** When `CONSENSUS_ELECTED` (`K >= 3` matching SHA-256 multiset results) triggers (**`828 / 1,034` = `80.08%`** coverage), accuracy reaches **`73.31%` (`607/828`)**, while `LOW_CONFIDENCE` (`34.38%`), `NO_CONSENSUS_TIE` (`24.00%`), and `ALL_FAILED` (`0.00%`) trigger abstention in production serving.
- **Self-Corrections vs. Regressions (`N = 1,034`):** `93` self-corrections (`8.99%`) minus `26` regressions (`2.51%`) = **`+67` net solved queries** (`3.74 hours` wall-clock on Kaggle Tesla T4).

---

## 🚀 Kaggle Execution Runbook (4 Sequential Notebooks)

Because local machines without GPUs cannot train 4-bit QLoRA/GRPO adapters quickly, training and full-dev evaluation run across four standalone Kaggle notebooks:

| Notebook | Purpose | Input Archives | Output Archive |
| :--- | :--- | :--- | :--- |
| [01_kaggle_data_engineering.ipynb](file:///c:/Projects/queryalign-rlvr-grpo/notebooks/01_kaggle_data_engineering.ipynb) | Spider 1.0 download, gold execution cache, M-Schema prompts | Internet ON | `sql_grpo_data.zip` |
| [02_kaggle_sft_baseline.ipynb](file:///c:/Projects/queryalign-rlvr-grpo/notebooks/02_kaggle_sft_baseline.ipynb) | Zero-shot eval (`dev[:100]`), 3-epoch QLoRA SFT (`7,000` Spider pairs), standalone SFT eval | `sql_grpo_data.zip` | `sql_grpo_sft_artifacts.zip` |
| [03_kaggle_grpo_training.ipynb](file:///c:/Projects/queryalign-rlvr-grpo/notebooks/03_kaggle_grpo_training.ipynb) | Mandatory SFT resume, `100`-step GRPO (`G=8`, 4 active NB3 rewards), held-out eval | `sql_grpo_data.zip` + `sql_grpo_sft_artifacts.zip` | `sql_grpo_rlvr_artifacts.zip` |
| [04_kaggle_evaluation_majority8.ipynb](file:///c:/Projects/queryalign-rlvr-grpo/notebooks/04_kaggle_evaluation_majority8.ipynb) | Full `1,034`-example GRPO Greedy Pass@1 vs Majority@8 benchmark (`EVAL_MODE = "full"`) | `sql_grpo_data.zip` + NB2 + NB3 zips | `sql_grpo_evaluation_results.zip` |

---

## 🛡️ Sandbox Security & Verifiable Rewards

### 6-Layer Defense-in-Depth Sandbox (`src/sql_grpo/safety/` & `src/sql_grpo/env/`)
1. **Path & Registry Boundary (`db_registry.py`):** Regex ID validation (`^[A-Za-z0-9_-]+$`) and strict root containment.
2. **Default-Deny SQLGlot AST Policy (`ast_policy.py`):** Enforces single read-only `SELECT`-family root, rejects DML/DDL/PRAGMA/recursive CTEs/table-valued functions, validates approved SQL functions, and checks table/column allowlists.
3. **Read-Only SQLite URI:** Connects strictly with `?mode=ro` and `PRAGMA query_only = ON`.
4. **C-Level Authorizer (`authorizer.py`):** Denies catalog access (`sqlite_*`, `pragma_*`), unapproved schemas (`temp`/`attached`), unapproved tables/columns (preserving empty `set()`), and unsafe functions at engine compile time.
5. **Dual Execution Deadlines (`sqlite_sandbox.py` + `worker.py`):** In-process `set_progress_handler` deadline paired with a spawned subprocess kill watchdog.
6. **Row & Payload Caps:** Aborts queries exceeding `5,000` rows or `1,048,576` bytes (`1 MiB`) and marks them `truncated=True`.

### Verifiable Reward Formulation (`[-0.70, +2.00]` Package / `[-0.70, +1.70]` Active NB3)

$$R_{\text{total}} = R_{\text{fmt}} + R_{\text{ast}} + R_{\text{exec\_valid}} + R_{\text{result}} + \mathbb{I}[R_{\text{result}} = 1.0] \cdot R_{\text{eff}}$$

- **$R_{\text{fmt}} \in \{-0.50, +0.20\}$:** Single `<sql>...</sql>` block with no trailing prose (`sql_parser.py`).
- **$R_{\text{ast}} \in \{0.00, +0.20\}$:** Default-deny SQLGlot AST & schema policy (`schema_reward.py`).
- **$R_{\text{exec\_valid}} \in \{-0.20, +0.30\}$:** Sandbox execution without timeout, truncation, or runtime failure (`execution_reward.py`).
- **$R_{\text{result}} \in \{0.00, +1.00\}$:** Strict canonical multiset/ordered equivalence against verified gold outputs with anti-hacking `empty_gold_verified=False` protection (`accuracy_reward.py`, `result_normalizer.py`).
- **$R_{\text{eff}} \in [0.00, +0.30]$:** Correctness-gated latency efficiency reward in `composite.py` (inactive `0.0` during NB3 4-reward GRPO training).

---

## 💻 Local Setup, CLI & Serving Quickstart

### 1. Reproducible Environment & Lockfiles
- Core & optional specs: [pyproject.toml](file:///c:/Projects/queryalign-rlvr-grpo/pyproject.toml)
- Universal hash-pinned lock: [requirements-lock.txt](file:///c:/Projects/queryalign-rlvr-grpo/requirements-lock.txt) and [uv.lock](file:///c:/Projects/queryalign-rlvr-grpo/uv.lock)

```bash
# Install package & dev/serving extras cleanly
pip install -e ".[dev,serving]"

# Generate synthetic test_company.sqlite fixture database
python data/fixtures/create_fixtures.py

# Environment diagnostics & CLI scripts (--dry-run works without GPU)
python -m sql_grpo.cli doctor
python scripts/run_sft.py --dry-run
python scripts/run_grpo_pilot.py --dry-run --sample-size 20
```

### 2. Local Serving (`FastAPI` + `Streamlit` + React Frontend)
```bash
# Start FastAPI backend (loads ./outputs/grpo/final_adapter & ./outputs/sft/best_adapter cleanly)
uvicorn sql_grpo.serving.api:app --host 0.0.0.0 --port 8000

# Option A: Streamlit explorer UI
streamlit run app/dashboard.py --server.port 8501

# Option B: React Vite dashboard UI
cd frontend && npm ci && npm run dev
```

Or run containerized via Docker Compose (`docker compose up --build`), exposing FastAPI on `http://localhost:8000/docs` and Streamlit on `http://localhost:8501`.

---

## 🧪 Automated Testing & CI

```bash
# Lint checks
ruff check src/ tests/

# Full local test suite (57 tests covering security, rewards, normalizer, data, training, evaluation, API & local PEFT inference)
pytest tests/ -v

# Portable CI-only suite (when Spider raw DBs and outputs/ adapters are absent)
pytest tests/ -m "not local_artifacts" -v

# Frontend TypeScript check & Vite bundle
cd frontend && npx tsc --noEmit && npm run build
```

See [docs/phase-status.md](file:///c:/Projects/queryalign-rlvr-grpo/docs/phase-status.md) for the Phase 0–6 implementation ledger and [docs/known-limitations.md](file:///c:/Projects/queryalign-rlvr-grpo/docs/known-limitations.md) for documented scope and model constraints.

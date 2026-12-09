# QueryAlign — Autonomous Text-to-SQL Generator (RLVR + GRPO)

[![QueryAlign CI](https://github.com/sdkrmehta/queryalign-rlvr-grpo/actions/workflows/ci.yml/badge.svg)](https://github.com/sdkrmehta/queryalign-rlvr-grpo/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**Author:** SURAJ DEEP KUMAR MEHTA · **Repository:** [sdkrmehta/queryalign-rlvr-grpo](https://github.com/sdkrmehta/queryalign-rlvr-grpo) · **License:** [MIT License](LICENSE)

An end-to-end, open-weight Text-to-SQL engineering system built on `Qwen/Qwen2.5-Coder-1.5B-Instruct` (`1.54B` parameters). QueryAlign aligns SQL generation via **4-bit QLoRA Supervised Fine-Tuning (SFT)** followed by **Group Relative Policy Optimization (GRPO)** with deterministic **Reinforcement Learning with Verifiable Rewards (RLVR)**, enforces **6-layer read-only SQLite execution safety**, and serves **Majority@8 consensus-calibrated predictions** through a FastAPI backend, a React + TypeScript workbench, and an optional Streamlit explorer—using **100% local open-weight inference** with zero external SQL-generation APIs.

---

## Table of Contents

1. [Project Overview & Key Features](#1-project-overview--key-features)
2. [Verified Benchmark Results & Kaggle Runbook](#2-verified-benchmark-results--kaggle-runbook)
3. [Complete Folder & File Structure](#3-complete-folder--file-structure)
4. [Required Dependencies & Versions](#4-required-dependencies--versions)
5. [Step-by-Step Local Setup & Installation](#5-step-by-step-local-setup--installation)
6. [Environment Variables & Configuration](#6-environment-variables--configuration)
7. [Commands to Run Frontend, Backend & Pipelines Locally](#7-commands-to-run-frontend-backend--pipelines-locally)
8. [Testing, Linting & CI Verification](#8-testing-linting--ci-verification)
9. [License & Author](#9-license--author)

---

## 1. Project Overview & Key Features

### Core Architecture
QueryAlign turns natural-language questions over SQLite databases into safe, execution-verified `SELECT` queries through five integrated subsystems:

#### 1. Deterministic Data Engineering (`src/sql_grpo/data/`)
- Checksum-verified (`SHA-256`) and Zip-Slip-guarded Spider 1.0 acquisition (`download.py`).
- Deterministic M-Schema serialization (`schema_serializer.py`) with token-budget pruning, 1-hop foreign-key preservation, BLOB skipping, and sensitive-column sample redaction (`password`, `passwd`, `secret`, `token`, `api_key`, `private_key`, `ssn`).
- Database-disjoint splitting (`split_manifest.py`) and automated leakage/AST/readability auditing (`validate_dataset.py`): `7,000` train examples across `140` DBs and `1,034` dev examples across `20` held-out DBs with **0 shared `db_id` values**.

#### 2. Two-Stage Open-Weight Alignment (`src/sql_grpo/training/` & `src/sql_grpo/rewards/`)
- **Stage 1 — QLoRA SFT (`train_sft.py`):** 4-bit NF4 double-quantized LoRA (`r=16, alpha=16, dropout=0.05`) across attention and MLP projections (`q_proj`, `k_proj`, `v_proj`, `o_proj`, `gate_proj`, `up_proj`, `down_proj`).
- **Stage 2 — RLVR + GRPO (`train_grpo.py`):** Resumes directly from the trained SFT LoRA adapter (`G=8`, `beta=0.04`, `lr=5e-6`, `temperature=0.8`) and optimizes against deterministic verifiable rewards (`[-0.70, +1.70]` active in NB3; `[-0.70, +2.00]` in `composite.py`):

```math
R_{\text{total}} = R_{\text{fmt}} + R_{\text{ast}} + R_{\text{exec\_valid}} + R_{\text{result}} + \mathbb{I}[R_{\text{result}} = 1.0] \cdot R_{\text{eff}}
```

- $`R_{\text{fmt}} \in \{-0.50, +0.20\}`$ (`format_reward.py`): Single `<sql>...</sql>` block with no trailing text.
- $`R_{\text{ast}} \in \{0.00, +0.20\}`$ (`schema_reward.py`): Default-deny SQLGlot AST & table/column allowlist compliance.
- $`R_{\text{exec\_valid}} \in \{-0.20, +0.30\}`$ (`execution_reward.py`): Clean sandbox execution without timeout, runtime failure, or truncation.
- $`R_{\text{result}} \in \{0.00, +1.00\}`$ (`accuracy_reward.py`): Canonical multiset/ordered equivalence against gold SQLite outputs with `empty_gold_verified` anti-hacking protection.
- $`R_{\text{eff}} \in [0.00, +0.30]`$ (`efficiency_reward.py`): Correctness-gated paired latency + cross-join structural check (inactive `0.0` during NB3 4-reward GRPO training).

#### 3. 6-Layer Defense-in-Depth SQLite Sandbox (`src/sql_grpo/safety/` & `src/sql_grpo/env/`)
- **Layer 1 — Registry & Path Containment (`db_registry.py`):** Enforces regex DB IDs (`^[A-Za-z0-9_-]+$`), allowed file extensions (`.sqlite`, `.sqlite3`, `.db`), and strict `data_root` boundary checks.
- **Layer 2 — Default-Deny SQLGlot AST Policy (`sql_parser.py`, `ast_policy.py`):** Validates `<sql>...</sql>` tags (plus `<abstain>...</abstain>`), requires a single `SELECT`/`UNION`/`INTERSECT`/`EXCEPT` root, rejects DML/DDL/PRAGMA/ATTACH/DETACH/recursive CTEs/unapproved nodes, and verifies tables, columns, and safe SQL functions.
- **Layer 3 — Read-Only SQLite URI:** Opens connections strictly with `?mode=ro` and `PRAGMA query_only = ON`.
- **Layer 4 — C-Level SQLite Authorizer (`authorizer.py`):** Denies `sqlite_*`/`pragma_*` catalog tables, non-`main` schemas, unapproved tables/columns (preserving empty `set()`), and unsafe functions at engine compile time.
- **Layer 5 — Dual Execution Deadlines (`sqlite_sandbox.py`, `worker.py`):** Combines SQLite's `set_progress_handler` opcode deadline (`2.0s` default; `2.5s` in serving API) with spawn-isolated child subprocess termination (`SandboxedWorkerSupervisor`, `4.0s` hard timeout in `api.py` and POSIX `RLIMIT_AS=512 MiB` / `RLIMIT_CPU` caps).
- **Layer 6 — Row & Payload Caps:** Aborts queries exceeding `5,000` rows or `1,048,576` bytes (`1 MiB`) and marks results `truncated=True` (`RESULT_TRUNCATED`).

#### 4. Canonical Normalization & Majority@8 Consensus Voting (`result_normalizer.py`, `voting.py`)
- Preserves strict SQLite type semantics (`NULL` vs `'None'` vs `''`, `bool`, `int`, `float`, `Decimal`, `bytes`, `str`) and multiset row multiplicities.
- Clusters up to `8` stochastic candidates by deterministic SHA-256 multiset digest with exact canonical equality collision checks, returning `CONSENSUS_ELECTED` or structured abstentions (`NO_CONSENSUS_TIE`, `LOW_CONFIDENCE_THRESHOLD_UNMET`, `ALL_CANDIDATES_FAILED_OR_UNSAFE`).

#### 5. FastAPI Serving Backend & Dual Frontends (`src/sql_grpo/serving/`, `frontend/`, `app/`)
- **FastAPI Backend (`api.py`):** Exposes `/health`, `/ready`, `/databases`, `/databases/{db_id}/schema`, `/generate`, and OpenAPI `/docs`, plus unified static React SPA serving when `frontend/dist` is built. Supports switching at request time between `SFT + GRPO (RLVR)`, `QLoRA SFT Baseline`, and `Qwen2.5-Coder-1.5B (Zero-Shot)`, optional `API_AUTH_TOKEN` middleware, CORS, bounded concurrency (`MAX_CONCURRENT_INFERENCE`), and bootstrap hydration (`bootstrap.py`).
- **React + TypeScript + Vite Workbench (`frontend/`):** 6-view SPA (`Query Workspace`, `Query History`, `Evaluation Dashboard`, `Model Information`, `Schema Explorer`, `Settings`) with interactive SQL editor, dark/light themes, CSV/SQL export, `localStorage` query history, schema tree/FK diagram, and Spider 1.0 telemetry.
- **Streamlit Explorer (`app/dashboard.py`):** Lightweight Python UI supporting single-model runs and 3-way side-by-side model comparison (`Zero-Shot` vs `QLoRA SFT` vs `SFT + GRPO`).

---

## 2. Verified Benchmark Results & Kaggle Runbook

Full 20-database metrics, self-corrections, latency quantiles, and verified artifact SHA-256 checksums are captured in the local evaluation outputs (`reports/final_benchmark_report.md` and `reports/benchmark_summary.json`, gitignored) and mirrored in [frontend/src/data/benchmarkData.ts](frontend/src/data/benchmarkData.ts) and [docs/phase-status.md](docs/phase-status.md).

### Stage Progression (Spider 1.0 Dev Set)

| Stage | Scope | Execution Accuracy (EX) | Format / AST / Exec Validity |
| :--- | :---: | :---: | :---: |
| **1. Zero-Shot Baseline** (`02_kaggle_sft_baseline.ipynb`) | `dev[:100]` (`N=100`) | **55.0%** (`55/100`) | `100.0%` fmt / `97.0%` AST / `83.0%` exec |
| **2. QLoRA SFT Baseline** (`02_kaggle_sft_baseline.ipynb`) | `dev[:100]` (`N=100`) | **61.0%** (`61/100`, `+6.0 pp`) | `100.0%` fmt / `99.0%` AST / `80.0%` exec |
| **3a. RLVR + GRPO Greedy** (`03_kaggle_grpo_training.ipynb`) | `dev[:100]` (`N=100`) | **60.0%** (`60/100`, `+5.0 pp` vs ZS) | `100.0%` fmt / `99.0%` AST / `78.0%` exec |
| **3b. RLVR + GRPO Greedy Pass@1** (`04_kaggle_evaluation_majority8.ipynb`) | **Full Dev (`N=1,034`, 20 DBs)** | **57.16%** (`591/1,034`) | `82.21%` valid (`850/1,034`) |
| **4. Majority@8 Consensus Voting** (`04_kaggle_evaluation_majority8.ipynb`) | **Full Dev (`N=1,034`, 20 DBs)** | **63.64%** (`658/1,034`, **`+6.48 pp`**) | **`96.62%` valid** (`999/1,034`) |

- **Consensus Calibration (`N = 1,034`):** `CONSENSUS_ELECTED` triggers on **`828 / 1,034` (`80.08%`)** queries with **`73.31%` (`607/828`)** execution accuracy, while `LOW_CONFIDENCE` (`34.38%`), `NO_CONSENSUS_TIE` (`24.00%`), and `ALL_FAILED` (`0.00%`) trigger abstention in production serving.
- **Self-Corrections vs. Regressions (`N = 1,034`):** `93` self-corrections (`8.99%`) minus `26` regressions (`2.51%`) = **`+67` net solved queries** (`3.74 hours` wall-clock on Kaggle Tesla T4).

### 4-Notebook Kaggle Execution Runbook
Because GPU training and full-dev evaluation require CUDA acceleration, the heavy training/benchmark pipeline runs across four sequential Kaggle notebooks:

| Notebook | Purpose | Input Archives | Output Archive |
| :--- | :--- | :--- | :--- |
| [01_kaggle_data_engineering.ipynb](notebooks/01_kaggle_data_engineering.ipynb) | Spider 1.0 download, gold execution cache, M-Schema prompts | Internet ON | `sql_grpo_data.zip` |
| [02_kaggle_sft_baseline.ipynb](notebooks/02_kaggle_sft_baseline.ipynb) | Zero-shot eval (`dev[:100]`), 3-epoch QLoRA SFT (`7,000` Spider pairs), SFT eval | `sql_grpo_data.zip` | `sql_grpo_sft_artifacts.zip` |
| [03_kaggle_grpo_training.ipynb](notebooks/03_kaggle_grpo_training.ipynb) | Mandatory SFT resume, `100`-step GRPO (`G=8`, 4 active NB3 rewards), held-out eval | `sql_grpo_data.zip` + `sql_grpo_sft_artifacts.zip` | `sql_grpo_rlvr_artifacts.zip` |
| [04_kaggle_evaluation_majority8.ipynb](notebooks/04_kaggle_evaluation_majority8.ipynb) | Full `1,034`-example GRPO Greedy Pass@1 vs Majority@8 benchmark (`EVAL_MODE = "full"`) | `sql_grpo_data.zip` + NB2 + NB3 zips | `sql_grpo_evaluation_results.zip` |

See [docs/phase-status.md](docs/phase-status.md) and [docs/known-limitations.md](docs/known-limitations.md) for the Phase 0–6 implementation ledger and documented empirical constraints.

---

## 3. Complete Folder & File Structure

```text
queryalign-rlvr-grpo/
├── .github/
│   └── workflows/
│       └── ci.yml                          # GitHub Actions CI: Ruff lint, fixture DB build, notebook syntax check, pytest, React tsc & Vite build
├── app/
│   └── dashboard.py                        # Optional Streamlit UI (single-model inference + 3-model side-by-side comparison via API_URL)
├── configs/
│   ├── data.yaml                           # Dataset URLs, Spider SHA-256, leakage-free split & M-Schema preprocessing settings
│   ├── evaluation.yaml                     # Greedy/sampling decoding params, benchmark manifest paths, Majority@8 config
│   ├── grpo.yaml                           # Full GRPO training hyperparameters (G=8, max_steps=300, beta=0.04, lr=5e-6)
│   ├── grpo_pilot.yaml                     # Pilot GRPO smoke-test config (G=4, max_steps=20)
│   ├── serving.yaml                        # FastAPI serving defaults (model ID, adapter paths, CPU dtype, sandbox & generation caps)
│   └── sft.yaml                            # QLoRA SFT baseline hyperparameters (r=16, alpha=16, 3 epochs, lr=2e-4)
├── data/
│   ├── README.md                           # Dataset registry, manifest SHA-256 checksums, and train/dev QA & leakage audit
│   ├── fixtures/
│   │   ├── create_fixtures.py              # CLI wrapper creating deterministic data/fixtures/test_company.sqlite
│   │   └── test_company.sqlite*            # (gitignored) Generated fixture DB (department + employee tables)
│   ├── processed/*                         # (gitignored) Generated train_manifest.jsonl (7,000) & dev_manifest.jsonl (1,034)
│   └── raw/*                               # (gitignored) Downloaded spider.zip & extracted spider/database/ (166 SQLite DBs)
├── docs/
│   ├── known-limitations.md                # Empirical scope notes, 1.5B capacity bottlenecks, NB3 clipping, wta_1 & local latency notes
│   └── phase-status.md                     # Blueprint V2.0 Phase 0–6 verification ledger
├── frontend/
│   ├── index.html                          # SPA HTML shell loading Inter & JetBrains Mono fonts
│   ├── package.json                        # React 18 / TypeScript 5 / Vite 6 manifest and npm scripts
│   ├── package-lock.json                   # Exact npm dependency lockfile
│   ├── tsconfig.json                       # Strict TypeScript compiler configuration
│   ├── vite.config.ts                      # Vite dev server (127.0.0.1:5173) with API proxy to http://127.0.0.1:8000
│   ├── dist/*                              # (gitignored) Built production SPA assets served optionally by FastAPI
│   └── src/
│       ├── App.tsx                         # Root state, health poller, DB/schema fetching, query execution, page router
│       ├── main.tsx                        # ReactDOM entry point importing design tokens & global CSS
│       ├── vite-env.d.ts                   # Vite client TypeScript ambient declarations
│       ├── components/
│       │   ├── editor/SqlEditor.tsx        # Interactive SQL editor with keyword formatting, copy, and .sql download
│       │   ├── layout/Header.tsx           # Sticky top bar showing active page, DB, sandbox badge, backend health & theme toggle
│       │   ├── layout/Sidebar.tsx          # Collapsible 6-page navigation sidebar with query history badge
│       │   ├── query/QueryComposer.tsx     # Target DB selector, Greedy vs Majority@8 toggle, sample chips & question input
│       │   ├── results/ResultsWorkspace.tsx# Tabbed SQL/Results/Pipeline/Consensus inspector, table search/sort & CSV export
│       │   └── schema/
│       │       ├── SchemaDiagram.tsx       # Visual entity & foreign-key relationship cards
│       │       └── SchemaTree.tsx          # Searchable collapsible table/column/PK tree with term insertion
│       ├── data/
│       │   ├── benchmarkData.ts            # Verified Spider 1.0 stage progression, 20-DB breakdown, latency & reward metadata
│       │   └── sampleQuestions.ts          # Curated example prompts for test_company, concert_singer, and car_1
│       ├── pages/
│       │   ├── WorkspacePage.tsx           # Primary Text-to-SQL workspace with pipeline stage tracker & schema explorer
│       │   ├── HistoryPage.tsx             # localStorage query history viewer with favorites, filters, replay & CSV export
│       │   ├── EvaluationPage.tsx          # Full N=1,034 Spider 1.0 benchmark dashboard & consensus calibration breakdown
│       │   ├── ModelInfoPage.tsx           # Base model, QLoRA, GRPO policy, and 6-layer sandbox specifications
│       │   ├── SchemaExplorerPage.tsx      # Full-page table inspector, FK diagram, M-Schema viewer & launch-to-workspace
│       │   └── SettingsPage.tsx            # Theme, default decoding mode, backend health probe & history reset
│       ├── services/
│       │   ├── api.ts                      # Typed fetch client for /health, /databases, /databases/{id}/schema, /generate
│       │   └── storage.ts                  # localStorage persistence for query history, theme, and default inference mode
│       ├── styles/
│       │   ├── global.css                  # Shared utility classes, typography, inputs, buttons, and layout rules
│       │   └── tokens.css                  # Dark & light theme CSS custom properties
│       └── types/
│           └── index.ts                    # TypeScript interfaces matching FastAPI request/response and UI models
├── notebooks/
│   ├── 01_kaggle_data_engineering.ipynb    # Kaggle NB1: Spider download, gold cache, M-Schema prompts -> sql_grpo_data.zip
│   ├── 02_kaggle_sft_baseline.ipynb        # Kaggle NB2: Zero-shot eval + 3-epoch QLoRA SFT -> sql_grpo_sft_artifacts.zip
│   ├── 03_kaggle_grpo_training.ipynb       # Kaggle NB3: SFT resume + 100-step GRPO -> sql_grpo_rlvr_artifacts.zip
│   └── 04_kaggle_evaluation_majority8.ipynb# Kaggle NB4: Full 1,034-example Greedy vs Majority@8 benchmark
├── scripts/
│   ├── prepare_data.py                     # CLI entrypoint for sql_grpo.data.preprocess (defaults to --validate-only)
│   ├── run_zero_shot.py                    # CLI entrypoint evaluating untuned base model via evaluation.run_benchmark
│   ├── run_sft.py                          # CLI entrypoint running QLoRA SFT (supports --dry-run)
│   ├── run_grpo.py                         # CLI entrypoint running full GRPO with configs/grpo.yaml (supports --dry-run)
│   ├── run_grpo_pilot.py                   # CLI entrypoint running GRPO pilot with configs/grpo_pilot.yaml (supports --dry-run)
│   ├── evaluate_all.py                     # CLI entrypoint comparing saved prediction files via evaluation.compare_runs
│   ├── build_perfect_nb3.py                # Python helper that generated/patched Notebook 3 cells
│   ├── fix_cell7_oom.py                    # Python helper that patched Notebook 2 Cell 6/7 OOM handling
│   └── *.ps1                               # PowerShell helpers used during Kaggle notebook authoring, log inspection & zip packaging
├── src/
│   └── sql_grpo/
│       ├── __init__.py                     # Package metadata (__version__ = "0.2.0")
│       ├── cli.py                          # `sql-grpo` CLI entrypoint (`doctor` environment diagnostics command)
│       ├── data/
│       │   ├── __init__.py
│       │   ├── download.py                 # Checksum-verified dataset downloader & Zip-Slip safe extractor
│       │   ├── preprocess.py               # Gold query classification & prompt/manifest builder
│       │   ├── schema_serializer.py        # Deterministic M-Schema serializer, privacy redactor & Qwen chat prompt builder
│       │   ├── split_manifest.py           # DB-disjoint splitter, leakage verifier & immutable JSONL manifest writer
│       │   ├── validate_dataset.py         # Manifest schema, DB readability, gold AST & cross-split overlap auditor
│       │   └── fixtures/
│       │       ├── __init__.py             # Exports create_test_db
│       │       └── create_fixtures.py      # Builds deterministic test_company.sqlite (3 departments, 5 employees)
│       ├── env/
│       │   ├── __init__.py
│       │   ├── authorizer.py               # C-level sqlite3 authorizer callback, SAFE_SQL_FUNCTIONS & FORBIDDEN_TABLES
│       │   ├── db_registry.py              # Allowlisted database path resolver with regex & root containment guards
│       │   ├── result_normalizer.py        # Canonical cell/row encoding, SHA-256 multiset digest & compare_results()
│       │   ├── sqlite_sandbox.py           # Hardened read-only SQLite executor with opcode deadline, row & 1 MiB caps
│       │   └── worker.py                   # Spawned child process supervisor with hard timeout kill & POSIX rlimits
│       ├── evaluation/
│       │   ├── __init__.py
│       │   ├── compare_runs.py             # Multi-run comparator verifying matched example ID slices
│       │   ├── error_analysis.py           # Failure bucket classifier & Greedy -> Majority@8 flip analyzer
│       │   ├── metrics.py                  # EX, format/AST/exec validity, consensus precision & linear p50/p95 latencies
│       │   └── run_benchmark.py            # End-to-end benchmark harness for base, sft, and grpo variants
│       ├── rewards/
│       │   ├── __init__.py                 # Exports all compute_* and *_reward_func callables
│       │   ├── accuracy_reward.py          # R_result (+1.00 / 0.00) with empty_gold_verified anti-hacking guard
│       │   ├── common.py                   # TRL completion normalization, schema arg resolution & batch AST caching
│       │   ├── composite.py                # Single-pass 5-reward aggregator enforcing [-0.70, +2.00] bounds
│       │   ├── efficiency_reward.py        # R_eff ([0.00, +0.30]) gated on exact correctness
│       │   ├── execution_reward.py         # R_exec_valid (+0.30 / -0.20)
│       │   ├── format_reward.py            # R_fmt (+0.20 / -0.50)
│       │   └── schema_reward.py            # R_ast (+0.20 / 0.00)
│       ├── safety/
│       │   ├── __init__.py
│       │   ├── ast_policy.py               # Default-deny SQLGlot SQLite AST validator (SELECT-family, table/col/func allowlists)
│       │   └── sql_parser.py               # Strict <sql>...</sql> & <abstain>...</abstain> completion parser
│       ├── serving/
│       │   ├── __init__.py
│       │   ├── api.py                      # FastAPI service, auth middleware, CORS, semaphore, endpoints & SPA static serving
│       │   ├── bootstrap.py                # Runtime initializer ensuring fixtures, optional adapter archives & Spider DBs
│       │   ├── client.py                   # ServingAPIClient & UI status classifier used by app/dashboard.py
│       │   ├── generator.py                # SQLGenerator orchestrating prompt build, local inference, AST check & voting
│       │   ├── inference.py                # Thread-safe LocalSQLInferenceBackend (Qwen2.5-Coder-1.5B + PEFT adapters)
│       │   ├── schemas.py                  # Pydantic v2 request/response schemas (TextToSQLRequest, TextToSQLResponse, etc.)
│       │   └── voting.py                   # MajorityVotingEngine (SHA-256 multiset clustering + abstention logic)
│       └── training/
│           ├── __init__.py
│           ├── callbacks.py                # RLVRMetricsCallback (training_log.jsonl, resource_usage.csv) & VRAM helpers
│           ├── checkpointing.py            # run_metadata.json writer, latest checkpoint finder & PEFT reload verifier
│           ├── train_grpo.py               # Config-driven TRL GRPOTrainer pipeline resuming from SFT adapter
│           └── train_sft.py                # Config-driven TRL SFTTrainer QLoRA baseline pipeline
├── tests/
│   ├── api/test_api.py                     # 6 FastAPI validation, auth/safety, readiness, execute=false & Majority@8 tests
│   ├── data/test_data_pipeline.py          # 5 downloader, Zip-Slip, M-Schema privacy, DB-disjoint split & QA tests
│   ├── evaluation/test_evaluation_pipeline.py # 2 benchmark harness, denominator, error analysis & run comparison tests
│   ├── fixtures/                           # Empty placeholder directory (actual DB fixtures live under data/fixtures/)
│   ├── rewards/test_rewards.py             # 5 verifiable reward & composite bound tests
│   ├── security/test_sandbox.py            # 16 defense-in-depth AST, authorizer, registry, timeout & worker kill tests
│   ├── serving/
│   │   ├── test_dashboard_client.py        # 3 Streamlit API client & display state classification tests
│   │   ├── test_deployment.py              # 10 Render/Docker, bootstrap, auth middleware, SPA & wheel packaging tests
│   │   ├── test_generator.py               # 6 SQLGenerator, Majority@8 & Spider registry tests (2 marked local_artifacts)
│   │   └── test_inference.py               # 6 config, adapter resolution, SHA-256 & PEFT roundtrip tests (2 local_artifacts)
│   ├── training/test_training_pipeline.py  # 3 SFT/GRPO dry-run, batch divisibility & tiny Qwen2 PEFT reload smoke tests
│   └── unit/test_result_normalizer.py      # 5 canonical normalizer, type distinction, float tolerance & digest tests
├── artifacts/*                             # (partially gitignored) Saved phase backups, eval zips & checkpoint metadata
├── outputs/*                               # (gitignored) Local trained LoRA adapters (outputs/grpo/final_adapter, outputs/sft/best_adapter)
├── reports/*                               # (gitignored) benchmark_summary.json, final_benchmark_results.json, final_benchmark_report.md
├── .dockerignore                           # Excludes .git, .venv, raw/processed data, outputs, artifacts, zips & PDFs from Docker build
├── .env.example                            # Documented template for local & Render serving/training environment variables
├── .gitattributes                          # Enforces LF line endings on *.sh scripts
├── .gitignore                              # Ignores venvs, node_modules, frontend/dist, raw/processed data, outputs, reports, weights
├── .python-version                         # Pins Python 3.11.11 for uv / pyenv
├── 2.15.0                                  # Empty 0-byte placeholder file tracked at repository root
├── Dockerfile                              # 3-stage Docker build (Node 20 SPA build -> Python 3.11 wheel -> CPU runner w/ gosu)
├── docker-compose.yml                      # Orchestrates FastAPI (`api:8000`) + Streamlit (`dashboard:8501`) services
├── entrypoint.sh                           # Fixes Render persistent disk ownership and drops privileges via gosu appuser
├── LICENSE                                 # MIT License (Copyright (c) 2026 Suraj Deep Kumar Mehta)
├── pyproject.toml                          # Package metadata (`sql-grpo` 0.2.0), optional extras, pytest markers & ruff rules
├── README.md                               # This project documentation file
├── render.yaml                             # Render Blueprint (pro_plus Docker web service + 15 GB /var/data disk)
├── requirements-lock.txt                   # Universal SHA-256 hash-pinned lockfile generated via uv pip compile (Python 3.11)
├── requirements-training.txt               # Optional GPU training, notebook & dev/test pins extending requirements.txt
├── requirements.txt                        # CPU-optimized serving & core inference pins for local serving, Docker & Render
├── run_python.bat                          # Windows batch Python wrapper skipping WindowsApps stubs & configuring PYTHONPATH
├── start_backend.bat                       # Windows CMD launcher for FastAPI backend on HOST:PORT (default 127.0.0.1:8000)
├── start_backend.ps1                       # Windows PowerShell launcher resolving .venv/uv Python 3.11 & starting uvicorn
├── start_frontend.bat                      # Windows CMD launcher installing frontend deps if missing & starting Vite dev server
├── start_frontend.ps1                      # Windows PowerShell launcher starting frontend Vite dev server
└── uv.lock                                 # uv lockfile covering all extras across platforms
```

---

## 4. Required Dependencies & Versions

### System & Runtime Prerequisites

| Requirement | Version / Specification | Notes |
| :--- | :--- | :--- |
| **Python** | `>=3.10` (`3.11.11` in `.python-version`) | CI (`ci.yml`), Docker (`python:3.11-slim-bookworm`), and lockfiles target Python `3.11`. |
| **Node.js & npm** | `Node >=20` | CI and `Dockerfile` build with `node:20`; verified locally with Node `24.21.0` / npm `11.19.0`. |
| **SQLite** | `3.x` (via Python `sqlite3`) | Verified locally with SQLite `3.53.1`; `sqlite3` CLI installed inside Docker runner. |
| **uv** *(Optional)* | `0.13.7` | Used to maintain `uv.lock` and `requirements-lock.txt`. |
| **Hardware / RAM** | `>=4.5 GB` RAM (CPU serving) / CUDA GPU (training) | `render.yaml` notes `Qwen2.5-Coder-1.5B-Instruct` in `bfloat16` requires ~`4.0–4.5 GB` RAM on CPU (`pro_plus` 8 GB plan). Training/eval notebooks use Kaggle Tesla T4 / P100 (`16 GB` VRAM). |

### Python Dependencies (`pyproject.toml`, `requirements.txt`, `requirements-training.txt`, `requirements-lock.txt`)

| Group | Package | `pyproject.toml` Spec | Pinned Version (`requirements*.txt` / `requirements-lock.txt`) | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| **Core** | `torch` | `>=2.2.0` | `>=2.15.0,<2.16.0` (`2.15.0` in lock; CPU wheel index in `requirements.txt`) | Tensor runtime & local model execution |
| **Core** | `transformers` | `>=4.48.0` | `5.24.1` | Hugging Face model & tokenizer loading/generation |
| **Core** | `accelerate` | `>=0.30.0` | `1.16.0` (`1.15.0` in `uv.lock`) | `low_cpu_mem_usage` & device placement |
| **Core** | `peft` | `>=0.18.1` | `0.22.0` | LoRA adapter loading, switching (`grpo` / `sft` / disabled) & saving |
| **Core** | `safetensors` | `>=0.4.0` | `0.8.0` | Safe tensor serialization for base & LoRA weights |
| **Core** | `huggingface-hub` | `>=0.23.0` | `2.5.0` | Model/adapter download & offline cache resolution |
| **Core** | `tokenizers` | *(via transformers)* | `0.23.3` | Fast BPE tokenization |
| **Core** | `sqlglot` | `>=26.0.0` | `30.35.0` | SQLite SQL AST parsing & default-deny policy enforcement |
| **Core** | `pydantic` | `>=2.8.0` | `2.14.4` | FastAPI request/response schema validation |
| **Core** | `pyyaml` | `>=6.0` | `6.0.4` | YAML config file loading (`configs/*.yaml`) |
| **Core** | `numpy` | `>=1.26.0` | `2.4.6` (`py < 3.12`) / `2.5.5` (`py >= 3.12`) | Linear percentile latency & numerical metrics |
| **Serving** | `fastapi` | `>=0.115.0` | `0.165.0` | REST API server & static SPA hosting |
| **Serving** | `uvicorn` | `>=0.34.0` | `0.55.0` | ASGI server running `sql_grpo.serving.api:app` |
| **Serving** | `starlette` | *(via fastapi)* | `1.10.0` | ASGI foundation & static/response primitives |
| **Serving** | `streamlit` | `>=1.41.0` | `1.67.0` | Optional interactive Python explorer (`app/dashboard.py`) |
| **Serving** | `pandas` | `>=2.0.0` | `3.1.1` | Tabular result preview rendering in Streamlit |
| **Serving** | `psutil` | `>=6.0.0` | `7.2.2` | System resource inspection |
| **Serving** | `requests` | *(pinned in reqs)* | `2.34.2` | HTTP utility dependency |
| **Serving** | `python-dotenv` | `>=1.0.0` | `1.2.4` | Automatic `.env` loading in `load_local_env()` |
| **Training** | `datasets` | `>=3.0.0` | `5.2.0` | Hugging Face dataset wrappers for SFT/GRPO trainers |
| **Training** | `trl` | `>=0.15.0` | `1.19.0` | `SFTTrainer` / `SFTConfig` & `GRPOTrainer` / `GRPOConfig` |
| **Training** | `bitsandbytes` | `>=0.45.0` | `0.50.2` | 4-bit NF4 quantization (CUDA GPU) |
| **Training** | `wandb` | `>=0.19.0` | `0.31.2` | Optional Weights & Biases experiment tracking |
| **Dev/Test** | `pytest` | `>=8.0.0` | `9.2.0` | Automated unit, security, API, and integration tests |
| **Dev/Test** | `pytest-cov` | `>=5.0.0` | `7.1.0` | Coverage reporting |
| **Dev/Test** | `ruff` | `>=0.5.0` | `0.17.6` | Static linting (`E4`, `E7`, `E9`, `F`) |
| **Dev/Test** | `httpx` | `>=0.27.0` | `0.29.0` | HTTP client / FastAPI test transport |

> **Kaggle Tesla T4 Compatibility Note:** As documented in [requirements-training.txt](requirements-training.txt), Kaggle Notebooks `02`–`04` pin `transformers==4.57.3`, `trl==0.25.0`, `peft==0.18.1`, `datasets>=3.0.0,<5.0.0`, and `bitsandbytes>=0.45.2,<0.50.0` specifically for Tesla T4 CUDA compatibility.

### Frontend Dependencies (`frontend/package.json` & `frontend/package-lock.json`)

| Kind | Package | `package.json` Range | `package-lock.json` Exact | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| **Runtime** | `react` | `^18.3.1` | `18.3.1` | UI component framework |
| **Runtime** | `react-dom` | `^18.3.1` | `18.3.1` | Browser DOM renderer |
| **Runtime** | `clsx` | `^2.1.1` | `2.1.1` | Conditional CSS class helper |
| **Runtime** | `lucide-react` | `^0.475.0` | `0.475.0` | Vector icon library |
| **Dev** | `typescript` | `^5.7.3` | `5.9.3` | Static type checking (`tsc`) |
| **Dev** | `vite` | `^6.1.0` | `6.4.6` | Dev server, API proxy & production bundler |
| **Dev** | `@vitejs/plugin-react` | `^4.3.4` | `4.7.0` | React Fast Refresh & JSX transform |
| **Dev** | `@types/react` | `^18.3.18` | `18.3.31` | TypeScript definitions for React |
| **Dev** | `@types/react-dom` | `^18.3.5` | `18.3.7` | TypeScript definitions for ReactDOM |

---

## 5. Step-by-Step Local Setup & Installation

### Step 1: Clone the Repository
```bash
git clone https://github.com/sdkrmehta/queryalign-rlvr-grpo.git
cd queryalign-rlvr-grpo
```

### Step 2: Create & Activate a Python 3.11 Virtual Environment

- **Windows (PowerShell):**
  ```powershell
  # Option A: Using uv (recommended if installed)
  uv venv --python 3.11 .venv
  .\.venv\Scripts\Activate.ps1

  # Option B: Using standard Python 3.11
  py -3.11 -m venv .venv
  .\.venv\Scripts\Activate.ps1
  ```
  > **Windows Note (`WindowsApps` & App Control):** On Windows machines where the bare `python` command points to the Microsoft Store `WindowsApps` stub or Windows Application Control blocks `.venv\Scripts\*.exe` entrypoints (like `sql-grpo.exe`), use the repo's `.\run_python.bat` wrapper or invoke `.\.venv\Scripts\python.exe -m <module>` directly.

- **Linux / macOS (bash/zsh):**
  ```bash
  python3.11 -m venv .venv
  source .venv/bin/activate
  ```

### Step 3: Install Python Dependencies & `sql-grpo` Package

Choose the installation profile matching your hardware and workflow:

- **Option A — Local CPU Serving & Testing (mirrors `Dockerfile` & `.venv`):**
  ```bash
  # On Linux CPU hosts, install CPU-only torch first to avoid downloading ~4+ GB CUDA wheels:
  pip install --index-url https://download.pytorch.org/whl/cpu "torch>=2.15.0,<2.16.0"

  # Install exact serving pins + editable package + pytest
  pip install -r requirements.txt
  pip install -e ".[dev]" --no-deps
  pip install pytest==9.2.0 httpx==0.29.0 ruff==0.17.6 pytest-cov==7.1.0
  ```
  Or install directly from `pyproject.toml` constraints (the approach used in `.github/workflows/ci.yml`):
  ```bash
  pip install --extra-index-url https://download.pytorch.org/whl/cpu -e ".[dev,serving]"
  ```

- **Option B — Full Environment (Serving + Training + Dev/Linting):**
  ```bash
  # Using pinned versions
  pip install -r requirements-training.txt
  pip install -e . --no-deps

  # Or using pyproject.toml ranges (CPU PyTorch wheel index on Linux/Windows CPU)
  pip install --extra-index-url https://download.pytorch.org/whl/cpu -e ".[dev,serving,training]"
  ```

- **Option C — Hash-Pinned Reproducible Install:**
  ```bash
  pip install --require-hashes -r requirements-lock.txt
  pip install -e . --no-deps
  ```

### Step 4: Configure Local Environment Variables
Copy `.env.example` to `.env` at the repository root (`load_local_env()` reads `.env` automatically with `override=False`):
```bash
# Linux / macOS
cp .env.example .env

# Windows PowerShell
Copy-Item .env.example .env
```
> Leave `API_AUTH_TOKEN=` blank for local interactive React/Streamlit usage (see [Section 6](#6-environment-variables--configuration)).

### Step 5: Initialize SQLite Databases
1. **Create the deterministic test fixture database (`data/fixtures/test_company.sqlite`):**
   ```bash
   python data/fixtures/create_fixtures.py
   ```
   *(The FastAPI lifespan hook and `start_backend.ps1`/`start_backend.bat` also auto-create `test_company.sqlite` if missing.)*

2. **Optional — Download & validate Spider 1.0 (166 SQLite databases) for full multi-DB queries, training, or local artifact tests:**
   ```bash
   python -m sql_grpo.data.download --config configs/data.yaml
   python -m sql_grpo.data.validate_dataset --config configs/data.yaml
   ```

### Step 6: Provision or Verify Trained LoRA Adapters
Live `/generate` inference loads `Qwen/Qwen2.5-Coder-1.5B-Instruct` from Hugging Face (cached locally under `HF_HOME` / `~/.cache/huggingface`) together with trained PEFT LoRA adapters:
- **Local paths checked automatically by `LocalSQLInferenceBackend`:**
  - GRPO adapter: `./outputs/grpo/final_adapter/adapter_model.safetensors` (or fallbacks `./outputs/grpo/run_001/final_adapter`, `./artifacts/...`)
  - SFT baseline adapter *(optional, needed for `QLoRA SFT Baseline` mode)*: `./outputs/sft/best_adapter/adapter_model.safetensors`
- **Or download from Hugging Face Hub / `.zip` archive:** Set `GRPO_ADAPTER_REPO_ID` / `SFT_ADAPTER_REPO_ID` or `GRPO_ADAPTER_ARCHIVE_URL` (+ optional `GRPO_ADAPTER_ARCHIVE_SHA256`) in `.env` and run:
  ```bash
  python -m sql_grpo.serving.bootstrap
  ```

### Step 7: Install React Frontend Dependencies
```bash
cd frontend
npm ci
cd ..
```

### Step 8: Verify Installation
```bash
# Windows (via wrapper) or any platform with active .venv
python -m sql_grpo.cli doctor
```
Expected output reports Python (`3.11.x`), SQLite version, PyTorch (`2.15.0`), SQLGlot (`30.35.0`), Transformers (`5.24.1`), and TRL (if `[training]` was installed).

---

## 6. Environment Variables & Configuration

The backend loads `.env` from the repository root (or current working directory) via `load_local_env()` in [src/sql_grpo/serving/inference.py](src/sql_grpo/serving/inference.py) without overriding shell variables already set in your environment.

### Storage, Cache & Static Asset Variables

| Variable | Default (Code / `.env.example`) | Required? | Description |
| :--- | :--- | :---: | :--- |
| `DATA_ROOT` | `./data` | No | Root directory for `fixtures/`, `raw/spider/`, and `processed/` SQLite DBs and manifests. |
| `OUTPUT_ROOT` | `./outputs` | No | Base directory used to resolve `grpo/final_adapter` and `sft/best_adapter` when explicit adapter paths are unset. |
| `HF_HOME` | Unset locally (`~/.cache/huggingface`) | No | Hugging Face cache directory. Set explicitly in `.env` or Docker/Render (`/var/data/hf_cache`). |
| `FRONTEND_DIST_DIR` | `./frontend/dist` (auto-detected) | No | Directory containing built React `index.html` and `assets/` served directly by FastAPI when present. |

### Base Model & LoRA Adapter Variables

| Variable | Default (Code / `.env.example`) | Required? | Description |
| :--- | :--- | :---: | :--- |
| `MODEL_ID` | `Qwen/Qwen2.5-Coder-1.5B-Instruct` | No | Hugging Face model ID or local directory path for the base causal LM. |
| `MODEL_REVISION` | `main` | No | Hugging Face Hub branch/tag/commit revision for `MODEL_ID`. |
| `GRPO_ADAPTER_PATH` | `./outputs/grpo/final_adapter` | For `/generate` | Local directory containing GRPO `adapter_model.safetensors` (required unless `GRPO_ADAPTER_REPO_ID` or `GRPO_ADAPTER_ARCHIVE_URL` is provided). |
| `SFT_ADAPTER_PATH` | `./outputs/sft/best_adapter` | No | Optional local directory for the SFT LoRA adapter (enables `QLoRA SFT Baseline` mode). |
| `GRPO_ADAPTER_REPO_ID` | `""` | No | Optional Hugging Face Hub repo ID to download GRPO adapter weights if not present locally. |
| `SFT_ADAPTER_REPO_ID` | `""` | No | Optional Hugging Face Hub repo ID for the SFT baseline adapter. |
| `GRPO_ADAPTER_ARCHIVE_URL` | `""` | No | Optional `.zip` URL hydrated by `python -m sql_grpo.serving.bootstrap` into `GRPO_ADAPTER_PATH`. |
| `GRPO_ADAPTER_ARCHIVE_SHA256` | `""` | No | Optional uppercase SHA-256 digest checked before extracting `GRPO_ADAPTER_ARCHIVE_URL`. |
| `SFT_ADAPTER_ARCHIVE_URL` | `""` | No | Optional `.zip` URL hydrated by `bootstrap.py` into `SFT_ADAPTER_PATH`. |
| `SFT_ADAPTER_ARCHIVE_SHA256` | `""` | No | Optional SHA-256 digest checked before extracting `SFT_ADAPTER_ARCHIVE_URL`. |
| `HF_TOKEN` | `""` | No | Optional Hugging Face access token for gated/private repos or higher Hub rate limits. |

### Serving, Inference & Generation Tuning Variables

| Variable | Default (`serving.yaml` / `.env.example`) | Description |
| :--- | :--- | :--- |
| `SERVING_DEVICE` | `auto` (`cpu` in Docker/Render) | Inference device selection: `auto`, `cuda`, or `cpu`. |
| `SERVING_CPU_DTYPE` | `bfloat16` (`.env.example` / `serving.yaml`; code fallback `float32`) | CPU weight precision (`bfloat16`, `float16`, or `float32`). `bfloat16` cuts CPU RAM to ~`4.0–4.5 GB`. |
| `SERVING_LOAD_IN_4BIT` | `false` (`.env.example`; `true` in `serving.yaml`) | Enables BitsAndBytes 4-bit NF4 loading when running on CUDA (`ignored` on CPU). |
| `SERVING_LAZY_LOAD` | `true` | If `true`, defers loading the 1.5B model into RAM until the first `/generate` request (or background preload). |
| `SERVING_PRELOAD_IN_BACKGROUND` | `false` (`true` in `render.yaml`) | If `true`, starts a daemon thread on FastAPI startup to warm the model in the background. |
| `MAX_CONCURRENT_INFERENCE` | `1` (`.env.example`; code fallback `2`) | Semaphore capacity guarding concurrent `/generate` inference calls (returns HTTP `503` if full). |
| `TORCH_NUM_THREADS` | `8` (`.env.example`; `4` in `render.yaml`) | Configures `torch.set_num_threads(...)` before loading the model on CPU. |
| `DOWNLOAD_SPIDER_ON_BOOT` | `false` | When `true`, `bootstrap.py` downloads & extracts Spider 1.0 databases on startup if absent. |
| `MAX_PROMPT_TOKENS` | `1536` | Token budget override for prompt truncation in `inference.py`. |
| `MAX_NEW_TOKENS` | `256` | Maximum generated SQL completion tokens per candidate. |
| `NUM_CANDIDATES` | `8` | Default candidate count when `SQLGenerator` runs in `Majority@8` mode without explicit `num_candidates`. |
| `MIN_PLURALITY_THRESHOLD` | `3` | Minimum matching candidates ($`K \ge 3`$) required by `MajorityVotingEngine` before abstaining. |

### Sandbox Security & Server Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `HOST` | `127.0.0.1` (`start_backend.*`) | Bind host used by `start_backend.bat` and `start_backend.ps1`. |
| `PORT` | `8000` | Bind port used by `start_backend.*`, `Dockerfile`, and `render.yaml`. |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated allowed CORS origins for FastAPI (`GET`, `POST`, `OPTIONS`). Add your Render `https://*.onrender.com` URL when using split hosting. |
| `API_AUTH_TOKEN` | `""` | Optional shared secret enabling `Bearer <token>` / `X-API-Key` auth on `/generate*` and `/databases*` (keeps `/health`, `/ready`, `/`, and `OPTIONS` preflights open). Enter the matching token in the React **Settings** page when exposing a local backend through a tunnel (leave unset when using `app/dashboard.py`, which does not send auth headers). |
| `LOG_LEVEL` | `INFO` | Python logging level (`DEBUG`, `INFO`, `WARNING`, `ERROR`). |
| `SANDBOX_ROW_LIMIT` | `5000` | Max rows fetched per SQLite query before returning `RESULT_TRUNCATED`. |
| `SANDBOX_BYTE_LIMIT` | `1048576` (`1 MiB`) | Max serialized result byte budget per query. |
| `SANDBOX_TIMEOUT_SECONDS` | `2.5` (in `api.py`; `2.0` default in `SQLiteSandbox`) | In-process SQLite VM `set_progress_handler` deadline in seconds. |
| `SANDBOX_ISOLATE_PROCESS` | `true` (in `api.py`) | Runs sandboxed queries inside a spawned disposable child process (`worker.py`). |
| `SANDBOX_HARD_TIMEOUT_SECONDS` | `4.0` (in `api.py`) | Hard wall-clock kill timeout enforced by `SandboxedWorkerSupervisor`. |

### Frontend, Streamlit & Optional Training Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `VITE_API_URL` | `""` (same-origin / Vite proxy) | Build/dev-time API base URL for the React SPA ([frontend/src/services/api.ts](frontend/src/services/api.ts)). Leave empty locally so Vite proxies `/health`, `/ready`, `/databases`, `/generate` to `127.0.0.1:8000`. |
| `API_URL` | `http://127.0.0.1:8000` (`http://api:8000` in Compose) | FastAPI URL used by the Streamlit explorer ([app/dashboard.py](app/dashboard.py)). |
| `WANDB_API_KEY` | `""` | Optional Weights & Biases API key (training only, when `report_to: "wandb"`). |
| `WANDB_PROJECT` | `sql-grpo-rlvr` | Optional W&B project name. |
| `WANDB_ENTITY` | `""` | Optional W&B team/entity slug. |

### YAML Configuration Files (`configs/`)
- [configs/serving.yaml](configs/serving.yaml): Server, security limits (`max_question_length=500`, `max_execution_timeout_ms=2500`, `max_result_rows=5000`, `max_payload_bytes=1048576`), model/adapter defaults, and generation parameters (overridden by environment variables).
- [configs/data.yaml](configs/data.yaml): Spider 1.0 primary/fallback URLs, SHA-256 (`5DDFF97BB1D421282C593E8D30CE0CE107270F4DD4A21D60EBA4BF287D5956B1`), and preprocessing settings (`gold_timeout_seconds=1.0`, `max_prompt_tokens=1536`, `split_seed=3407`).
- [configs/sft.yaml](configs/sft.yaml): 3-epoch QLoRA SFT configuration (`r=16, alpha=16, lr=2.0e-4, max_seq_length=2048`).
- [configs/grpo.yaml](configs/grpo.yaml) & [configs/grpo_pilot.yaml](configs/grpo_pilot.yaml): Full (`G=8`, `max_steps=300`) and smoke-test (`G=4`, `max_steps=20`) GRPO configurations.
- [configs/evaluation.yaml](configs/evaluation.yaml): Greedy (`temperature=0.0`) & sampling (`temperature=0.7, top_p=0.95`) benchmark settings and `reports_dir: "./reports"`.

---

## 7. Commands to Run Frontend, Backend & Pipelines Locally

### A. Run the FastAPI Backend

**Windows One-Click Launchers** *(automatically generate `test_company.sqlite` if missing, set `CORS_ORIGINS`, resolve `.venv` / `uv` Python 3.11, and start Uvicorn on `http://127.0.0.1:8000`)*:
```powershell
# PowerShell
.\start_backend.ps1

# Command Prompt (CMD)
start_backend.bat
```

**Manual Cross-Platform Command** *(with your virtual environment activated)*:
```bash
# Optional: pre-hydrate fixtures / adapter archives / Spider DBs
python -m sql_grpo.serving.bootstrap

# Start FastAPI server
uvicorn sql_grpo.serving.api:app --host 127.0.0.1 --port 8000
```
*(Or use `python -m uvicorn sql_grpo.serving.api:app --host 127.0.0.1 --port 8000` if wrapper `.exe` launchers are blocked on Windows.)*

**Available Backend Endpoints:**
- `GET /health` — Liveness probe (`{"status": "ok", "service": "sql-grpo-serving"}`)
- `GET /ready` — Model & database readiness probe (`503` until model weights are loaded or `SERVING_LAZY_LOAD=false` / `SERVING_PRELOAD_IN_BACKGROUND=true`)
- `GET /databases` — Lists approved SQLite databases registered under `DATA_ROOT`
- `GET /databases/{db_id}/schema` — Returns M-Schema prompt text and structured table/column/FK metadata
- `POST /generate` — Runs local open-weight generation (`Greedy` when `num_candidates=1`, `Majority@8` when `num_candidates=8`), AST policy validation, and sandboxed SQLite execution
- `POST /generate/jobs` & `GET /generate/jobs/{job_id}` — Asynchronous job submission (`202 Accepted`) and polling endpoints used by the React SPA to avoid tunnel/reverse-proxy timeouts during long inference runs
- `GET /docs` — Interactive Swagger UI (plus unified React SPA at `/` when `frontend/dist/index.html` exists)

### B. Run the React Frontend Workbench

Open a second terminal while the FastAPI backend is running on port `8000`:

**Windows One-Click Launchers:**
```powershell
# PowerShell
.\start_frontend.ps1

# Command Prompt (CMD)
start_frontend.bat
```

**Manual Cross-Platform Commands:**
```bash
cd frontend
npm run dev
```
- Dev server runs at **`http://127.0.0.1:5173`** and automatically proxies `/health`, `/ready`, `/databases`, and `/generate` to `http://127.0.0.1:8000` ([frontend/vite.config.ts](frontend/vite.config.ts)).
- **Production SPA build & preview (or unified FastAPI serving):**
  ```bash
  cd frontend
  npm run build        # outputs to frontend/dist/ (automatically served by FastAPI on port 8000)
  npm run preview      # optional standalone Vite static preview
  ```

### C. Run the Optional Streamlit Explorer

With the FastAPI backend running on `http://127.0.0.1:8000`:
```bash
streamlit run app/dashboard.py --server.port 8501
# Or on Windows via python module / wrapper:
.\run_python.bat -m streamlit run app/dashboard.py --server.port 8501
```
Open **`http://localhost:8501`** to run single-model inference or side-by-side 3-model comparison (`SFT + GRPO (RLVR)` vs `QLoRA SFT Baseline` vs `Qwen2.5-Coder-1.5B (Zero-Shot)`).

### D. Run Containerized Stack via Docker Compose

```bash
docker compose up --build
```
- FastAPI + built React SPA: `http://localhost:8000` (`http://localhost:8000/docs`)
- Streamlit Dashboard: `http://localhost:8501`

### E. Data, Training & Evaluation CLI Scripts

```bash
# Environment diagnostics
python -m sql_grpo.cli doctor

# Data validation (audit-only check on existing manifests)
python scripts/prepare_data.py
python -m sql_grpo.data.validate_dataset --config configs/data.yaml

# Training dry-runs (verify manifests, prompts & reward stack without GPU)
python scripts/run_sft.py --dry-run
python scripts/run_grpo_pilot.py --dry-run --sample-size 20

# Full GPU training & evaluation scripts (requires CUDA GPU + [training] extras)
python scripts/run_sft.py --config configs/sft.yaml
python scripts/run_grpo.py --config configs/grpo.yaml
python scripts/run_zero_shot.py --manifest data/processed/dev_manifest.jsonl --limit 100
python -m sql_grpo.evaluation.run_benchmark --model grpo --manifest data/processed/dev_manifest.jsonl --majority-k 8
python scripts/evaluate_all.py --runs sft=reports/sft_eval_predictions.jsonl grpo=reports/grpo_eval_predictions.jsonl
```

---

## 8. Testing, Linting & CI Verification

All checks below match [.github/workflows/ci.yml](.github/workflows/ci.yml) and local verification:

```bash
# 1. Full local test suite (67 tests: API, data, evaluation, rewards, 16 security tests, serving, training, normalizer)
pytest tests/ -v
# Windows wrapper alternative: .\run_python.bat -m pytest tests/ -v

# 2. Portable CI-safe subset (63 tests; excludes 4 @pytest.mark.local_artifacts tests)
pytest tests/ -m "not local_artifacts" -v

# 3. Ruff lint checks (requires ruff from [dev] extras)
ruff check src/ tests/ \
  scripts/prepare_data.py \
  scripts/run_zero_shot.py \
  scripts/run_sft.py \
  scripts/run_grpo.py \
  scripts/run_grpo_pilot.py \
  scripts/evaluate_all.py

# 4. Frontend TypeScript type-check & production Vite bundle
cd frontend && npx tsc --noEmit && npm run build
```

---

## 9. License & Author

- **Author:** **SURAJ DEEP KUMAR MEHTA**
- **License:** **MIT License** 

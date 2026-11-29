# QueryAlign RLVR-GRPO — Blueprint V2.0 Phase Status Ledger

This ledger tracks the verified engineering status of each phase defined in `queryalign-rlvr-grpo_plan.pdf` against code, tests, and Kaggle T4 artifact runs currently present in the workspace.

| Phase | Scope | Verification Status | Evidence & Verified Artifacts |
| :--- | :--- | :--- | :--- |
| **Phase 0–1** | Repository scaffold, configuration system, environment doctor, synthetic SQLite fixtures | **Complete** | `pyproject.toml`, `configs/*.yaml`, `uv.lock`, `requirements-lock.txt`, `src/sql_grpo/cli.py`, `data/fixtures/create_fixtures.py` |
| **Phase 2** | Deterministic dataset engineering, checksum/Zip-Slip downloader, M-Schema serializer, leakage-free splitting & validator | **Complete** | `src/sql_grpo/data/{download,schema_serializer,preprocess,split_manifest,validate_dataset}.py`, `scripts/prepare_data.py`, `data/README.md`, `notebooks/01_kaggle_data_engineering.ipynb`; validated `7,000` train + `1,034` dev with `db_overlap = []` |
| **Phase 2–3** | Defense-in-depth SQLite read-only sandbox, SQLGlot default-deny AST policy, canonical result normalizer, verifiable reward stack | **Complete** | `src/sql_grpo/safety/{sql_parser,ast_policy}.py`, `src/sql_grpo/env/{authorizer,db_registry,sqlite_sandbox,worker,result_normalizer}.py`, `src/sql_grpo/rewards/{common,format_reward,schema_reward,execution_reward,accuracy_reward,efficiency_reward,composite}.py` (`16` security tests + `5` reward tests + `5` normalizer tests) |
| **Phase 3** | Zero-shot & QLoRA SFT training/eval modules + Kaggle NB2 run | **Complete** | `src/sql_grpo/training/{train_sft,callbacks,checkpointing}.py`, `scripts/run_{zero_shot,sft}.py`, `notebooks/02_kaggle_sft_baseline.ipynb`; `outputs/sft/best_adapter` (`CCBD8321...`), `dev[:100]` EX: `55.0%` Zero-Shot → `61.0%` SFT |
| **Phase 4** | RLVR GRPO training (`G=8`) module + Kaggle NB3 run | **Complete** | `src/sql_grpo/training/train_grpo.py`, `scripts/run_grpo*.py`, `notebooks/03_kaggle_grpo_training.ipynb`; `outputs/grpo/final_adapter` (`D7842C85...`), `dev[:100]` GRPO Greedy EX: `60.0%` (`100` steps) |
| **Phase 5** | Majority@8 plurality voting, full `1,034`-example benchmark evaluation, error analysis, reconciled reports & UI | **Complete** | `src/sql_grpo/evaluation/{metrics,run_benchmark,error_analysis,compare_runs}.py`, `scripts/evaluate_all.py`, `notebooks/04_kaggle_evaluation_majority8.ipynb`; `reports/benchmark_summary.json` (`1,034` examples: `57.16%` Greedy → `63.64%` Majority@8, `96.62%` SQL validity, `73.31%` consensus accuracy), `reports/final_benchmark_report.md` |
| **Phase 6** | Local PEFT FastAPI service, Streamlit explorer, React dashboard, Docker Compose, CI & lockfiles | **Complete** | `src/sql_grpo/serving/{inference,generator,voting,schemas,api,client}.py`, `app/dashboard.py`, `frontend/`, `Dockerfile`, `docker-compose.yml`, `.github/workflows/ci.yml`, `uv.lock`, `requirements-lock.txt` |

## Latest Local Verification Gate (`Priority 4 — Issue 2`)
- `pytest tests/ -v` (**full local suite including trained adapters & Spider manifests**): **57 passed**
- `pytest tests/ -m "not local_artifacts" -v` (**portable CI subset**): **53 passed**
- `ruff check src/ tests/ scripts/<cli scripts>`: **0 errors**
- `cd frontend && npx tsc --noEmit && npm run build`: **exit 0**

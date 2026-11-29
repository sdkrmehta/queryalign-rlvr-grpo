# QueryAlign RLVR-GRPO — Known Limitations & Scope Notes

This document records verified engineering constraints, empirical limitations, and operational caveats observed during training, evaluation, and local testing.

1. **Base Model Capacity on Complex Multi-Join Schemas (`1.54B` Parameters):**
   Across all `1,034` Spider 1.0 dev queries, overall Majority@8 execution accuracy reaches `63.64%`, but schema-heavy / multi-join domains remain bottlenecks under a `1.5B` model: `world_1` (`34.2%` on `120` queries) and `car_1` (`35.9%` on `92` queries), compared against `100.0%` on `poker_player` (`40` queries) and `90.0%` on `flight_2` (`80` queries).

2. **100-Step GRPO Pilot Clipping & Flat Greedy Delta vs. SFT:**
   In Notebook 3 (`100` optimizer steps / `0.2` epochs of `500` prompts at `max_completion_length = 256`, `temperature = 0.8`), `completions/clipped_ratio` reached `0.40`–`0.80` (penalizing clipped rollouts with `R_fmt = -0.50` and `R_exec_valid = -0.20`) and `frac_reward_zero_std` ranged from `0.40` to `1.00`. Furthermore, `254 / 7,000` training examples have `gold_is_empty = True`, and the prebuilt `train_manifest.jsonl` did not populate `empty_gold_verified`, so those prompts received zero accuracy signal under the anti-hacking guard. Consequently, GRPO Greedy Pass@1 ended at `60.0%` (`dev[:100]`) vs. `61.0%` for QLoRA SFT, while Majority@8 stochastic search (`k=8`) recovered `+6.48 pp` across all `1,034` dev queries (`57.16% -> 63.64%`).

3. **Zero-Shot & SFT Evaluations Scoped to `dev[:100]`:**
   Standalone Zero-Shot (`55.0%` EX) and QLoRA SFT (`61.0%` EX) metrics in Notebook 2 ran on the `first_100` dev slice rather than all `1,034` dev examples to stay comfortably within Kaggle Free Tier weekly GPU quotas. Only the final GRPO Greedy (`57.16%`) and Majority@8 (`63.64%`) evaluations cover all `1,034` dev queries. No BIRD Mini-Dev evaluation or Variant D difficulty-curriculum ablation was run.

4. **Large-Result / Non-UTF8 Reference Queries (`wta_1`):**
   Two Spider dev reference queries (`dev_000455` and `dev_000456` on `wta_1`) return all `20,662` rows of `players` (exceeding the sandbox `5,000`-row cap and storing `gold_status = "error"` with `[]`). NB4 v2.1 disables positive match credit via `gold_verified=False` for those 2 examples, and uses a UTF-8 replacement `text_factory` inside the read-only SQLite connection so Latin-1 names in `wta_1` do not crash `SELECT` queries.

5. **Notebook Helper Self-Containment:**
   Kaggle notebooks (`02`, `03`, `04`) inline simplified standalone copies of `parse_sql`, `is_ast_safe`, `create_authorizer`, `compare_multiset_rows`, and `execute_sandbox_query` so each notebook runs standalone in `/kaggle/working` without packaging `src/sql_grpo/`. Note that the Python package (`ASTPolicyChecker` + `SQLiteSandbox` + `MajorityVotingEngine`) additionally supports column-level allowlists (`valid_columns`), spawned hard-kill subprocess timeouts (`worker.py`), `<abstain>` tags, and confidence-gated abstention (`status="abstained"` when `K < 3`).

6. **Local CPU vs. GPU Latency & Windows App Control:**
   All GPU training and full `1,034`-example benchmarking were executed on Kaggle Tesla T4 (`4.24s` Greedy p50, `7.65s` Majority@8 p50). Running `Qwen/Qwen2.5-Coder-1.5B-Instruct` locally without a CUDA GPU (`load_in_4bit=False` CPU fallback) is substantially slower and intended primarily for lightweight smoke testing or containerized GPU deployment. Legacy one-off `.ps1` maintenance helpers under `scripts/` and prior backup archives in `artifacts/` / root `.zip` files remain untouched locally to avoid unintended data removal.

// ============================================================================
// Genuine Benchmark Results from reports/benchmark_summary.json & artifact JSONs
// ============================================================================

export interface StageBenchmark {
  stageId: number;
  name: string;
  tag: string;
  model: string;
  sampleScope: string;
  executionAccuracy: number | null;
  sqlValidity: number | null;
  executionSuccess: number | null;
  description: string;
  keyMilestone: string;
}

export const PIPELINE_STAGES: StageBenchmark[] = [
  {
    stageId: 1,
    name: 'Zero-Shot Baseline',
    tag: 'Stage 1',
    model: 'Qwen2.5-Coder-1.5B-Instruct (Untuned)',
    sampleScope: 'Spider dev[:100] (N=100)',
    executionAccuracy: 55.0,
    sqlValidity: 100.0,
    executionSuccess: 83.0,
    description: 'Greedy decoding from base model on Spider dev[:100] (N=100); 97.0% AST safe, 83.0% exec valid',
    keyMilestone: 'Untuned baseline recorded on Spider dev[:100] (55/100 EX)',
  },
  {
    stageId: 2,
    name: 'QLoRA SFT Baseline',
    tag: 'Stage 2',
    model: 'QLoRA Rank 16, Alpha 16 (3 Epochs, 1,314 Steps)',
    sampleScope: 'Spider dev[:100] (N=100)',
    executionAccuracy: 61.0,
    sqlValidity: 100.0,
    executionSuccess: 80.0,
    description: 'Supervised fine-tuning on 7,000 Spider pairs; evaluated on identical dev[:100] slice (99.0% AST safe)',
    keyMilestone: '+6.0 pp vs Zero-Shot on dev[:100] (61/100 EX)',
  },
  {
    stageId: 3,
    name: 'RLVR Policy (Greedy Pass@1)',
    tag: 'Stage 3',
    model: 'GRPO Policy (100 Steps, G=8, 4 NB3 Rewards)',
    sampleScope: 'Full Spider Dev (N=1,034, 20 DBs); 60.0% on dev[:100]',
    executionAccuracy: 57.16,
    sqlValidity: 82.21,
    executionSuccess: 82.21,
    description: '57.16% EX (591/1,034) across all 20 Spider dev DBs; 60.0% EX (+5.0 pp vs Zero-Shot) on dev[:100]',
    keyMilestone: 'Full 1,034-example Greedy Pass@1 benchmarked across 20 DBs (591/1,034)',
  },
  {
    stageId: 4,
    name: 'Majority@8 Consensus Voting',
    tag: 'Stage 4',
    model: 'Test-Time Search (T=0.8, 8 Samples, Multiset Hash)',
    sampleScope: 'Full Spider Dev (N=1,034, 20 DBs)',
    executionAccuracy: 63.64,
    sqlValidity: 96.62,
    executionSuccess: 96.62,
    description: 'Plurality voting over 8 stochastic candidates with SHA-256 multiset clustering on full Spider dev (N=1,034)',
    keyMilestone: '+6.48 pp over Greedy (658/1,034 EX); 96.62% valid SQL; 73.31% consensus precision',
  },
];

export const BENCHMARK_SUMMARY = {
  benchmarkName: 'Spider 1.0 (Full Held-Out Dev Set: 1,034 Examples)',
  evalMode: 'full',
  nExamples: 1034,
  totalWallTimeSec: 13460.61,
  evalDatabasesNote: 'all 20 Spider dev databases (3.74 hrs on T4)',
  adapterSha256: 'D7842C8538A3EF268371369B745EF2792C039BEE4897321D3E956198F5AAB79C',
  percentileMethod: 'linear (NumPy default, Hyndman & Fan Type 7)',
  matched100Slice: {
    nExamples: 100,
    zeroShotExPct: 55.0,
    sftExPct: 61.0,
    grpoGreedyExPct: 60.0,
    majority8ExPct: 66.0,
    deltaPts: 5.0,
  },
  greedy: {
    executionAccuracyPct: 57.1567,
    sqlValidityPct: 82.205,
    execSuccessPct: 82.205,
    p50LatencyMs: 4236.247,
    p95LatencyMs: 8637.75,
  },
  majority8: {
    executionAccuracyPct: 63.6364,
    deltaVsGreedyPts: 6.4797,
    sqlValidityPct: 96.6151,
    execSuccessPct: 96.6151,
    p50LatencyMs: 7647.984,
    p95LatencyMs: 17714.637,
    selfCorrectionRatePct: 8.9942,
    regressionRatePct: 2.5145,
    decisionStatus: {
      CONSENSUS_ELECTED: {
        count: 828,
        correctCount: 607,
        pct: 80.08,
        accuracy: 73.31,
        meaning: 'Plurality consensus (K >= 3 identical multiset hashes). Safe for autonomous execution (607/828 correct).',
      },
      LOW_CONFIDENCE: {
        count: 96,
        correctCount: 33,
        pct: 9.28,
        accuracy: 34.38,
        meaning: 'Winning cluster has K < 3 support (NB4 scored winning SQL 33/96; Serving API abstains for review).',
      },
      NO_CONSENSUS_TIE: {
        count: 75,
        correctCount: 18,
        pct: 7.25,
        accuracy: 24.0,
        meaning: 'Tie between competing candidate clusters (NB4 scored first-seen 18/75; Serving API abstains).',
      },
      ALL_FAILED: {
        count: 35,
        correctCount: 0,
        pct: 3.38,
        accuracy: 0.0,
        meaning: 'All 8 sampled candidates encountered AST rejection or runtime execution errors (0/35; abstain).',
      },
    },
  },
};

export const REWARD_FUNCTIONS_INFO = [
  {
    name: 'R_fmt (Format Validity)',
    bounds: '[-0.50, +0.20]',
    weight: 'Strict Enclosure',
    description: 'Enforces strict <sql>...</sql> tag structure without trailing text.',
  },
  {
    name: 'R_ast (AST Security Policy)',
    bounds: '[0.00, +0.20]',
    weight: 'Static AST Verification',
    description: 'SQLGlot AST default-deny validation. Strictly enforces read-only SELECT-family statements and approved tables.',
  },
  {
    name: 'R_exec (Execution Validity)',
    bounds: '[-0.20, +0.30]',
    weight: 'Sandbox Runtime',
    description: 'Ensures SQL executes cleanly in the deterministic SQLite sandbox (2.0s deadline, 5,000-row & 1 MiB limits).',
  },
  {
    name: 'R_result (Multiset Accuracy)',
    bounds: '[0.00, +1.00]',
    weight: 'Ground Truth Verification',
    description: 'Order-independent normalized multiset equivalence match against verified ground truth results.',
  },
  {
    name: 'R_eff (Latency Efficiency)',
    bounds: '[0.00, +0.30]',
    weight: 'Gated (Package Only)',
    description: 'Correctness-gated latency bonus in package composite reward (inactive in NB3 4-reward training).',
  },
];

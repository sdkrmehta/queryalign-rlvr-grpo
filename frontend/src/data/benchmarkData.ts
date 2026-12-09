// ============================================================================
// Genuine Benchmark Results from reports/benchmark_summary.json & artifact JSONs
// ============================================================================

export interface StageBenchmark {
  stageId: number;
  name: string;
  tag: string;
  model: string;
  sampleScope: string;
  executionAccuracy: number;
  sqlValidity: number;
  keyMilestone: string;
}

export const PIPELINE_STAGES: StageBenchmark[] = [
  {
    stageId: 1,
    name: 'Zero-Shot Baseline',
    tag: 'Stage 1',
    model: 'Qwen2.5-Coder-1.5B-Instruct',
    sampleScope: 'dev[:100] (N=100)',
    executionAccuracy: 55.0,
    sqlValidity: 100.0,
    keyMilestone: '55/100 EX (97.0% AST safe, 83.0% exec)',
  },
  {
    stageId: 2,
    name: 'QLoRA SFT Baseline',
    tag: 'Stage 2',
    model: 'QLoRA Rank 16, Alpha 16 (3 Epochs)',
    sampleScope: 'dev[:100] (N=100)',
    executionAccuracy: 61.0,
    sqlValidity: 100.0,
    keyMilestone: '+6.0 pp vs Zero-Shot (61/100 EX)',
  },
  {
    stageId: 3,
    name: 'RLVR Policy (Greedy Pass@1)',
    tag: 'Stage 3',
    model: 'GRPO Policy (100 Steps, G=8)',
    sampleScope: 'Full Dev (N=1,034, 20 DBs)',
    executionAccuracy: 57.16,
    sqlValidity: 82.21,
    keyMilestone: '591/1,034 EX (60.0% on dev[:100])',
  },
  {
    stageId: 4,
    name: 'Majority@8 Consensus',
    tag: 'Stage 4',
    model: 'Test-Time Search (T=0.8, 8 Samples)',
    sampleScope: 'Full Dev (N=1,034, 20 DBs)',
    executionAccuracy: 63.64,
    sqlValidity: 96.62,
    keyMilestone: '+6.48 pp vs Greedy (658/1,034 EX)',
  },
];

export const BENCHMARK_SUMMARY = {
  evalMode: 'full',
  nExamples: 1034,
  evalDatabasesNote: 'all 20 Spider dev databases',
  adapterSha256: 'D7842C8538A3EF268371369B745EF2792C039BEE4897321D3E956198F5AAB79C',
  matched100Slice: {
    nExamples: 100,
    zeroShotExPct: 55.0,
    grpoGreedyExPct: 60.0,
    deltaPts: 5.0,
  },
  greedy: {
    executionAccuracyPct: 57.1567,
    sqlValidityPct: 82.205,
    p50LatencyMs: 4236.247,
  },
  majority8: {
    executionAccuracyPct: 63.6364,
    deltaVsGreedyPts: 6.4797,
    sqlValidityPct: 96.6151,
    p50LatencyMs: 7647.984,
    decisionStatus: {
      CONSENSUS_ELECTED: {
        count: 828,
        correctCount: 607,
        pct: 80.08,
        accuracy: 73.31,
        meaning: 'K >= 3 identical multiset hashes; safe for execution.',
      },
      LOW_CONFIDENCE: {
        count: 96,
        correctCount: 33,
        pct: 9.28,
        accuracy: 34.38,
        meaning: 'Winning cluster has K < 3 support; serving API abstains.',
      },
      NO_CONSENSUS_TIE: {
        count: 75,
        correctCount: 18,
        pct: 7.25,
        accuracy: 24.0,
        meaning: 'Tie between candidate clusters; serving API abstains.',
      },
      ALL_FAILED: {
        count: 35,
        correctCount: 0,
        pct: 3.38,
        accuracy: 0.0,
        meaning: 'All 8 candidates failed AST or runtime execution.',
      },
    },
  },
};

export const MODEL_SPECS = [
  { label: 'Base Model', value: 'Qwen/Qwen2.5-Coder-1.5B-Instruct (1.54B)' },
  { label: 'Fine-Tuning', value: '4-bit QLoRA (r = 16, α = 16, all linear layers)' },
  { label: 'RL Policy', value: 'GRPO (G = 8, T = 0.8, top_p = 0.95, 100 steps)' },
  { label: 'Verifiable Rewards', value: 'Format + SQLGlot AST + Sandbox Exec + Multiset Match' },
  { label: 'Sandbox Guardrails', value: 'RO URI, query_only, C authorizer, 2.0s / 5,000-row cap' },
  { label: 'Adapter SHA-256', value: `${BENCHMARK_SUMMARY.adapterSha256.substring(0, 20)}...` },
];

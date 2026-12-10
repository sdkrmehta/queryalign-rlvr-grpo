// ============================================================================
// QueryAlign Backend API & Domain Type Definitions
// ============================================================================

export type InferenceMode = 'greedy' | 'majority8';

export type ModelChoice =
  | 'SFT + GRPO (RLVR)'
  | 'QLoRA SFT Baseline'
  | 'Qwen2.5-Coder-1.5B (Zero-Shot)';

export interface ValidationStatus {
  format_valid: boolean;
  ast_safe: boolean;
  error_code?: string | null;
  error_message?: string | null;
}

export interface ExecutionStatus {
  success: boolean;
  complete: boolean;
  row_count: number;
  truncated: boolean;
  error_code?: string | null;
  error_message?: string | null;
}

export interface ConsensusStatus {
  enabled: boolean;
  cluster_size: number;
  total_candidates: number;
  confidence_score: number;
  abstention_reason?: string | null;
  num_safe?: number | null;
  num_executed?: number | null;
}

export interface TextToSQLRequest {
  database_id: string;
  question: string;
  num_candidates?: number;
  execute?: boolean;
  model_choice?: ModelChoice;
}

export interface TextToSQLResponse {
  request_id: string;
  status: 'success' | 'format_error' | 'ast_rejected' | 'abstained' | 'truncated' | 'execution_error' | 'not_execution_verified' | string;
  sql?: string | null;
  execution_verified?: boolean;
  verification_label?: string | null;
  validation: ValidationStatus;
  execution?: ExecutionStatus | null;
  result_preview?: Array<Array<string | number | boolean | null>> | null;
  columns?: string[] | null;
  consensus?: ConsensusStatus | null;
  candidate_count?: number | null;
  safe_candidate_count?: number | null;
  executed_candidate_count?: number | null;
  adapter_sha256?: string | null;
  latency_ms: {
    total?: number;
    generation?: number;
    validation?: number;
    execution?: number;
    sandbox?: number;
    [key: string]: number | undefined;
  };
}

export interface HealthResponse {
  status: string;
  service: string;
}

export interface ReadyResponse {
  status: string;
  model_ready: boolean;
  databases_count: number;
}

export interface GenerationJobCreateResponse {
  job_id: string;
  status: string;
  created_at: number;
}

export interface GenerationJobStatusResponse {
  job_id: string;
  status: 'queued' | 'running' | 'completed' | 'failed' | string;
  created_at: number;
  completed_at?: number | null;
  result?: TextToSQLResponse | null;
  error?: string | null;
  status_code?: number | null;
}

export interface DatabasesResponse {
  databases: string[];
}

export interface ColumnInfo {
  name: string;
  type: string;
  is_pk: boolean;
  samples?: string[];
}

export interface TableInfo {
  columns: ColumnInfo[];
  primary_keys: string[];
}

export interface ForeignKeyInfo {
  from_table: string;
  from_column: string;
  to_table: string;
  to_column: string;
}

export interface DatabaseMetadata {
  tables: Record<string, TableInfo>;
  foreign_keys: ForeignKeyInfo[];
}

export interface SchemaResponse {
  database_id: string;
  schema_text: string;
  metadata: DatabaseMetadata;
}

// Local UI & History Models
export interface QueryHistoryItem {
  id: string;
  timestamp: number;
  databaseId: string;
  question: string;
  sql?: string;
  status: string;
  mode: InferenceMode;
  rowCount?: number;
  latencyMs?: number;
  isFavorite?: boolean;
}

export type ActivePage =
  | 'workspace'
  | 'history'
  | 'schema-explorer'
  | 'benchmarks'
  | 'settings';

export type BackendConnectionStatus = 'connected' | 'auth_required' | 'offline';

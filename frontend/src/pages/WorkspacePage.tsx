import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Cpu,
  PanelRightClose,
  PanelRightOpen,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  BackendConnectionStatus,
  DatabaseMetadata,
  InferenceMode,
  ModelChoice,
  TextToSQLResponse,
} from '../types';
import { QueryComposer } from '../components/query/QueryComposer';
import { ResultsWorkspace } from '../components/results/ResultsWorkspace';
import { SchemaTree } from '../components/schema/SchemaTree';

interface WorkspacePageProps {
  question: string;
  setQuestion: (q: string) => void;
  selectedDatabase: string;
  setSelectedDatabase: (db: string) => void;
  databases: string[];
  mode: InferenceMode;
  setMode: (m: InferenceMode) => void;
  modelChoice: ModelChoice;
  setModelChoice: (c: ModelChoice) => void;
  onGenerate: () => void;
  isLoading: boolean;
  onClear: () => void;
  schemaMetadata: DatabaseMetadata | null;
  schemaPromptText: string;
  lastResponse: TextToSQLResponse | null;
  editedSql: string;
  setEditedSql: (sql: string) => void;
  error: string | null;
  connectionStatus: BackendConnectionStatus;
  onOpenSettings?: () => void;
  onOpenSchemaExplorer?: () => void;
}

export const WorkspacePage: React.FC<WorkspacePageProps> = ({
  question,
  setQuestion,
  selectedDatabase,
  setSelectedDatabase,
  databases,
  mode,
  setMode,
  modelChoice,
  setModelChoice,
  onGenerate,
  isLoading,
  onClear,
  schemaMetadata,
  lastResponse,
  editedSql,
  setEditedSql,
  error,
  connectionStatus,
  onOpenSettings,
  onOpenSchemaExplorer,
}) => {
  const [schemaPanelOpen, setSchemaPanelOpen] = useState(true);

  const handleInsertTerm = (term: string) => {
    if (question.trim()) {
      setQuestion(`${question.trim()} ${term}`);
    } else {
      setQuestion(`List all ${term}`);
    }
  };

  const tableCount = schemaMetadata ? Object.keys(schemaMetadata.tables || {}).length : 0;
  const fkCount = schemaMetadata?.foreign_keys?.length ?? 0;

  return (
    <div className="qa-page-container" style={{ maxWidth: '1440px' }}>
      {/* Clean Page Hero Header */}
      <div className="qa-page-hero">
        <div style={{ minWidth: 0 }}>
          <h1 className="qa-page-title">Text-to-SQL Workbench</h1>
          <p className="qa-page-subtitle">
            Synthesize, AST-verify, and execute read-only SQL via GRPO reinforcement learning.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setSchemaPanelOpen(prev => !prev)}
          className="qa-btn-secondary"
          aria-expanded={schemaPanelOpen}
          title={schemaPanelOpen ? 'Hide schema reference panel' : 'Show schema reference panel'}
        >
          {schemaPanelOpen ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
          <span>{schemaPanelOpen ? 'Hide Schema' : 'Show Schema'}</span>
        </button>
      </div>

      {/* Main Responsive Workspace Grid */}
      <div className={`qa-workspace-grid ${!schemaPanelOpen ? 'is-schema-hidden' : ''}`}>
        {/* Primary Column: Composer + Telemetry/SQL/Results */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', minWidth: 0 }}>
          <QueryComposer
            question={question}
            setQuestion={setQuestion}
            selectedDatabase={selectedDatabase}
            setSelectedDatabase={setSelectedDatabase}
            databases={databases}
            mode={mode}
            setMode={setMode}
            modelChoice={modelChoice}
            setModelChoice={setModelChoice}
            onGenerate={onGenerate}
            isLoading={isLoading}
            onClear={onClear}
          />

          {/* Error Notice */}
          {error && (
            <div
              role="alert"
              className="qa-fade-up"
              style={{
                backgroundColor: 'var(--qa-error-bg)',
                border: '1px solid var(--qa-error-border)',
                borderRadius: 'var(--qa-radius-lg)',
                padding: '14px 16px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '12px',
                color: 'var(--qa-error)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', minWidth: 0, flex: '1 1 240px' }}>
                <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: '13.5px', marginBottom: '2px' }}>
                    {error.includes('HTTP 401') ? 'Authentication Required' : 'Generation Request Failed'}
                  </div>
                  <div
                    className="qa-wrap-anywhere"
                    style={{ fontSize: '12.5px', lineHeight: 1.5, color: 'var(--qa-text-secondary)' }}
                  >
                    {error}
                  </div>
                </div>
              </div>
              {onOpenSettings && (error.includes('HTTP 401') || connectionStatus !== 'connected') && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="qa-btn-secondary"
                  style={{ fontSize: '12px', padding: '6px 12px', flexShrink: 0 }}
                >
                  <span>Open Settings</span>
                  <ArrowUpRight size={13} />
                </button>
              )}
            </div>
          )}

          {/* Live Inference Pipeline Progress */}
          {isLoading && (
            <section
              aria-live="polite"
              aria-label="Query inference progress"
              className="qa-surface qa-fade-up"
              style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '14px' }}
            >
              <div className="qa-flex-between-wrap">
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <Sparkles size={16} color="var(--qa-accent-ink)" />
                  <span style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--qa-text-primary)' }}>
                    Running {mode === 'majority8' ? 'Majority@8 Consensus Pipeline' : 'Greedy Pass@1 Inference'}
                  </span>
                </div>
                <span
                  className="qa-badge qa-badge-primary"
                  style={{ fontFamily: 'var(--qa-font-mono)' }}
                >
                  {modelChoice}
                </span>
              </div>

              <div className="qa-progress-track">
                <div className="qa-progress-bar-indeterminate" />
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                  gap: '10px',
                  fontSize: '12px',
                  color: 'var(--qa-text-secondary)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                  <CheckCircle2 size={13.5} color="var(--qa-success)" />
                  <span>M-Schema serialized ({selectedDatabase})</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                  <Cpu size={13.5} color="var(--qa-accent-ink)" />
                  <span>
                    {mode === 'majority8' ? 'Sampling 8 candidate queries' : 'Decoding optimal SQL'}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                  <ShieldCheck size={13.5} color="var(--qa-text-muted)" />
                  <span>AST policy &amp; RO SQLite sandbox</span>
                </div>
              </div>
            </section>
          )}

          {/* Verified SQL, Execution Metrics & Results Table */}
          {lastResponse && !isLoading && (
            <ResultsWorkspace
              response={lastResponse}
              editedSql={editedSql}
              setEditedSql={setEditedSql}
            />
          )}
        </div>

        {/* Right Column: Compact Click-to-Insert Schema Reference */}
        {schemaPanelOpen && (
          <aside
            aria-label="Database schema reference"
            className="qa-surface"
            style={{
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              minWidth: 0,
              position: 'sticky',
              top: 'calc(var(--qa-header-height) + 1.25rem)',
            }}
          >
            <div
              className="qa-flex-between-wrap"
              style={{
                padding: '12px 14px',
                borderBottom: '1px solid var(--qa-border)',
                backgroundColor: 'var(--qa-bg-elevated)',
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--qa-text-primary)' }}>
                  Schema Reference
                </div>
                <div
                  className="qa-tabular"
                  style={{
                    fontSize: '11px',
                    color: 'var(--qa-text-muted)',
                    fontFamily: 'var(--qa-font-mono)',
                    marginTop: '1px',
                  }}
                >
                  {selectedDatabase} · {tableCount} {tableCount === 1 ? 'table' : 'tables'} · {fkCount} FK
                </div>
              </div>

              {onOpenSchemaExplorer && (
                <button
                  type="button"
                  onClick={onOpenSchemaExplorer}
                  className="qa-btn-ghost"
                  style={{ fontSize: '11.5px', padding: '5px 8px', gap: '4px' }}
                >
                  <span>Explore</span>
                  <ArrowUpRight size={12.5} />
                </button>
              )}
            </div>

            <div style={{ maxHeight: 'calc(100vh - 170px)', overflowY: 'auto', padding: '12px' }}>
              <SchemaTree
                metadata={schemaMetadata}
                databaseId={selectedDatabase}
                connectionStatus={connectionStatus}
                onOpenSettings={onOpenSettings}
                onInsertTerm={handleInsertTerm}
              />
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};

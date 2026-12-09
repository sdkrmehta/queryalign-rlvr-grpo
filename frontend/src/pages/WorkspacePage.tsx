import React from 'react';
import { AlertCircle, ArrowUpRight } from 'lucide-react';
import { DatabaseMetadata, InferenceMode, ModelChoice, TextToSQLResponse } from '../types';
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
  onOpenSchemaExplorer,
}) => {
  const handleInsertTerm = (term: string) => {
    if (question.trim()) {
      setQuestion(`${question} ${term}`);
    } else {
      setQuestion(`List all ${term}`);
    }
  };

  const tableCount = schemaMetadata ? Object.keys(schemaMetadata.tables || {}).length : 0;

  return (
    <div className="qa-page-container" style={{ maxWidth: '1440px' }}>
      <div className="qa-workspace-grid">
        {/* Left Column: Query Composer & Execution Results */}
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

          {error && (
            <div
              style={{
                backgroundColor: 'var(--qa-danger-bg)',
                border: '1px solid var(--qa-danger-border)',
                borderRadius: 'var(--qa-radius-md)',
                padding: '0.875rem 1rem',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px',
                color: 'var(--qa-danger)',
              }}
            >
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: '13px', marginBottom: '2px' }}>
                  Query Error
                </div>
                <div className="qa-wrap-anywhere" style={{ fontSize: '13px', lineHeight: 1.4 }}>
                  {error}
                </div>
              </div>
            </div>
          )}

          {lastResponse && (
            <ResultsWorkspace
              response={lastResponse}
              editedSql={editedSql}
              setEditedSql={setEditedSql}
            />
          )}
        </div>

        {/* Right Column: Compact Click-to-Insert Schema Reference */}
        <div
          style={{
            backgroundColor: 'var(--qa-bg-card)',
            border: '1px solid var(--qa-border)',
            borderRadius: 'var(--qa-radius-md)',
            boxShadow: 'var(--qa-shadow-sm)',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            minWidth: 0,
          }}
        >
          <div
            className="qa-flex-between-wrap"
            style={{
              padding: '0.75rem 1rem',
              borderBottom: '1px solid var(--qa-border)',
              backgroundColor: 'var(--qa-bg-elevated)',
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--qa-text-primary)' }}>
                Schema Reference
              </div>
              <div style={{ fontSize: '11px', color: 'var(--qa-text-muted)', fontFamily: 'var(--qa-font-mono)' }}>
                {selectedDatabase}.sqlite ({tableCount} {tableCount === 1 ? 'table' : 'tables'})
              </div>
            </div>

            {onOpenSchemaExplorer && (
              <button
                type="button"
                onClick={onOpenSchemaExplorer}
                className="qa-btn-ghost qa-touch-target"
                style={{ fontSize: '11px', padding: '4px 8px', gap: '4px' }}
              >
                <span>Full Explorer</span>
                <ArrowUpRight size={13} />
              </button>
            )}
          </div>

          <div style={{ maxHeight: '640px', overflowY: 'auto', padding: '0.75rem' }}>
            <SchemaTree
              metadata={schemaMetadata}
              databaseId={selectedDatabase}
              onInsertTerm={handleInsertTerm}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

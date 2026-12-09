import React from 'react';
import { Sparkles, Trash2, Cpu, Database, RefreshCw, Layers } from 'lucide-react';
import { InferenceMode, ModelChoice } from '../../types';
import { SAMPLE_QUESTIONS } from '../../data/sampleQuestions';

const MODEL_VARIANTS: ModelChoice[] = [
  'SFT + GRPO (RLVR)',
  'QLoRA SFT Baseline',
  'Qwen2.5-Coder-1.5B (Zero-Shot)',
];

interface QueryComposerProps {
  question: string;
  setQuestion: (val: string) => void;
  selectedDatabase: string;
  setSelectedDatabase: (db: string) => void;
  databases: string[];
  mode: InferenceMode;
  setMode: (mode: InferenceMode) => void;
  modelChoice: ModelChoice;
  setModelChoice: (choice: ModelChoice) => void;
  onGenerate: () => void;
  isLoading: boolean;
  onClear: () => void;
  onDatabaseChange?: (db: string) => void;
}

export const QueryComposer: React.FC<QueryComposerProps> = ({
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
  onDatabaseChange,
}) => {
  const sampleList = SAMPLE_QUESTIONS[selectedDatabase] || [];

  return (
    <div
      className="qa-section-card"
      style={{
        padding: '1.25rem',
        boxShadow: 'var(--qa-shadow-sm)',
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
      }}
    >
      {/* Controls Bar: Database & Mode Selection */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          paddingBottom: '12px',
          borderBottom: '1px solid var(--qa-border-subtle)',
        }}
      >
        <div className="qa-composer-control" style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
          <Database size={15} color="var(--qa-accent)" style={{ flexShrink: 0 }} />
          <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--qa-text-primary)', whiteSpace: 'nowrap' }}>
            Target Database:
          </span>
          <select
            value={selectedDatabase}
            onChange={e => {
              const val = e.target.value;
              setSelectedDatabase(val);
              onDatabaseChange?.(val);
            }}
            className="qa-control-select"
            style={{
              padding: '5px 10px',
              fontSize: '12px',
              fontWeight: 500,
              cursor: 'pointer',
              flex: '1 1 auto',
              minWidth: 0,
              maxWidth: '100%',
            }}
          >
            {databases.map(db => (
              <option key={db} value={db}>
                {db}
              </option>
            ))}
          </select>
        </div>

        {/* Model Variant Selector */}
        <div className="qa-composer-control" style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
          <Layers size={15} color="var(--qa-accent)" style={{ flexShrink: 0 }} />
          <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--qa-text-primary)', whiteSpace: 'nowrap' }}>
            Model:
          </span>
          <select
            value={modelChoice}
            onChange={e => setModelChoice(e.target.value as ModelChoice)}
            className="qa-control-select"
            style={{
              padding: '5px 10px',
              fontSize: '12px',
              fontWeight: 500,
              cursor: 'pointer',
              flex: '1 1 auto',
              minWidth: 0,
              maxWidth: '100%',
            }}
          >
            {MODEL_VARIANTS.map(variant => (
              <option key={variant} value={variant}>
                {variant}
              </option>
            ))}
          </select>
        </div>

        {/* Inference Mode Toggle: Greedy vs Majority@8 */}
        <div className="qa-composer-control" style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, flexWrap: 'wrap' }}>
          <Cpu size={15} color="var(--qa-accent)" style={{ flexShrink: 0 }} />
          <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--qa-text-primary)', marginRight: '4px', whiteSpace: 'nowrap' }}>
            Mode:
          </span>

          <div
            className="qa-mode-group"
            style={{
              display: 'inline-flex',
              backgroundColor: 'var(--qa-bg-elevated)',
              border: '1px solid var(--qa-border)',
              borderRadius: 'var(--qa-radius-sm)',
              padding: '2px',
              maxWidth: '100%',
            }}
          >
            <button
              type="button"
              onClick={() => setMode('greedy')}
              className="qa-mode-btn"
              style={{
                padding: '4px 10px',
                fontSize: '11px',
                fontWeight: 600,
                borderRadius: '4px',
                backgroundColor: mode === 'greedy' ? 'var(--qa-accent)' : 'transparent',
                color: mode === 'greedy' ? '#FFFFFF' : 'var(--qa-text-secondary)',
              }}
              title="Deterministic Pass@1 Greedy Decoding (57.16% EX on full Spider dev N=1,034)"
            >
              Greedy Pass@1
            </button>
            <button
              type="button"
              onClick={() => setMode('majority8')}
              className="qa-mode-btn"
              style={{
                padding: '4px 10px',
                fontSize: '11px',
                fontWeight: 600,
                borderRadius: '4px',
                backgroundColor: mode === 'majority8' ? 'var(--qa-accent)' : 'transparent',
                color: mode === 'majority8' ? '#FFFFFF' : 'var(--qa-text-secondary)',
              }}
              title="Majority@8 Plurality Voting Consensus (63.64% EX, +6.48 pp over Greedy on full Spider dev N=1,034)"
            >
              Majority@8 (Consensus)
            </button>
          </div>
        </div>
      </div>

      {/* Suggested Quick Question Chips */}
      {sampleList.length > 0 && (
        <div>
          <div
            style={{
              fontSize: '11px',
              fontWeight: 700,
              color: 'var(--qa-text-muted)',
              marginBottom: '6px',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
            }}
          >
            Suggested Benchmark Queries:
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
            {sampleList.slice(0, 4).map((q, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setQuestion(q)}
                className="qa-btn-ghost qa-touch-target qa-wrap-anywhere"
                style={{
                  fontSize: '12px',
                  padding: '6px 10px',
                  backgroundColor: 'var(--qa-bg-elevated)',
                  border: '1px solid var(--qa-border)',
                  borderRadius: 'var(--qa-radius-sm)',
                  color: 'var(--qa-text-secondary)',
                  textAlign: 'left',
                  maxWidth: '100%',
                }}
              >
                {q}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Natural Language Query Textarea */}
      <div style={{ position: 'relative' }}>
        <textarea
          value={question}
          onChange={e => setQuestion(e.target.value)}
          placeholder={`e.g. List all employee names with a salary greater than 80000 in ${selectedDatabase}...`}
          rows={3}
          style={{
            width: '100%',
            padding: '12px',
            fontSize: '14px',
            lineHeight: '1.5',
            resize: 'vertical',
          }}
        />
      </div>

      {/* Bottom Actions Bar */}
      <div className="qa-composer-actions" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <button
          type="button"
          onClick={onClear}
          className="qa-btn-ghost qa-touch-target"
          disabled={!question && !isLoading}
          style={{ fontSize: '12px', color: 'var(--qa-text-muted)' }}
        >
          <Trash2 size={14} />
          Clear Input
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={onGenerate}
            disabled={!question.trim() || isLoading}
            className="qa-btn-primary qa-touch-target"
            style={{ padding: '8px 20px', fontSize: '13px' }}
          >
            {isLoading ? (
              <>
                <RefreshCw size={15} className="qa-spin" />
                Generating &amp; Executing...
              </>
            ) : (
              <>
                <Sparkles size={15} />
                Generate &amp; Execute SQL
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

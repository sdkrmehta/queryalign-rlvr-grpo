import React from 'react';
import { Database, Layers, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { InferenceMode, ModelChoice } from '../../types';
import { SAMPLE_QUESTIONS } from '../../data/sampleQuestions';

const MODEL_VARIANTS: { value: ModelChoice; shortLabel: string }[] = [
  { value: 'SFT + GRPO (RLVR)', shortLabel: 'SFT + GRPO (RLVR)' },
  { value: 'QLoRA SFT Baseline', shortLabel: 'QLoRA SFT Baseline' },
  { value: 'Qwen2.5-Coder-1.5B (Zero-Shot)', shortLabel: 'Qwen2.5-Coder-1.5B (Zero-Shot)' },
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
    <section
      aria-label="Natural language query composer"
      className="qa-surface"
      style={{
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Top Configuration Rail */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px 14px',
          padding: '11px 16px',
          backgroundColor: 'var(--qa-bg-elevated)',
          borderBottom: '1px solid var(--qa-border)',
        }}
      >
        {/* Left: Target DB + Model Variant */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '10px',
            minWidth: 0,
            flex: '1 1 280px',
          }}
        >
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              backgroundColor: 'var(--qa-bg-card)',
              border: '1px solid var(--qa-border)',
              borderRadius: 'var(--qa-radius-sm)',
              padding: '4px 8px',
              minWidth: 0,
            }}
          >
            <Database size={13.5} color="var(--qa-accent-ink)" style={{ flexShrink: 0 }} />
            <span
              style={{
                fontSize: '11px',
                fontWeight: 600,
                color: 'var(--qa-text-muted)',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              DB
            </span>
            <select
              aria-label="Target SQLite database"
              value={selectedDatabase}
              onChange={e => {
                const val = e.target.value;
                setSelectedDatabase(val);
                onDatabaseChange?.(val);
              }}
              style={{
                border: 'none',
                background: 'transparent',
                boxShadow: 'none',
                padding: '1px 4px',
                fontSize: '12.5px',
                fontWeight: 600,
                fontFamily: 'var(--qa-font-mono)',
                color: 'var(--qa-text-primary)',
                cursor: 'pointer',
              }}
            >
              {databases.map(db => (
                <option key={db} value={db} style={{ backgroundColor: 'var(--qa-bg-card)' }}>
                  {db}
                </option>
              ))}
            </select>
          </label>

          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              backgroundColor: 'var(--qa-bg-card)',
              border: '1px solid var(--qa-border)',
              borderRadius: 'var(--qa-radius-sm)',
              padding: '4px 8px',
              minWidth: 0,
              maxWidth: '100%',
            }}
          >
            <Layers size={13.5} color="var(--qa-accent-ink)" style={{ flexShrink: 0 }} />
            <span
              style={{
                fontSize: '11px',
                fontWeight: 600,
                color: 'var(--qa-text-muted)',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              Model
            </span>
            <select
              aria-label="SQL generation model variant"
              value={modelChoice}
              onChange={e => setModelChoice(e.target.value as ModelChoice)}
              style={{
                border: 'none',
                background: 'transparent',
                boxShadow: 'none',
                padding: '1px 4px',
                fontSize: '12.5px',
                fontWeight: 500,
                color: 'var(--qa-text-primary)',
                cursor: 'pointer',
                maxWidth: '220px',
              }}
            >
              {MODEL_VARIANTS.map(variant => (
                <option
                  key={variant.value}
                  value={variant.value}
                  style={{ backgroundColor: 'var(--qa-bg-card)' }}
                >
                  {variant.shortLabel}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Right: Segmented Inference Mode */}
        <div
          className="qa-segmented"
          role="group"
          aria-label="Decoding strategy"
        >
          <button
            type="button"
            onClick={() => setMode('greedy')}
            aria-pressed={mode === 'greedy'}
            className={`qa-segmented-btn ${mode === 'greedy' ? 'is-active' : ''}`}
            title="Fast single-shot greedy decoding"
          >
            Greedy Pass@1
          </button>
          <button
            type="button"
            onClick={() => setMode('majority8')}
            aria-pressed={mode === 'majority8'}
            className={`qa-segmented-btn ${mode === 'majority8' ? 'is-active' : ''}`}
            title="8-sample consensus voting with abstention calibration"
          >
            Majority@8
          </button>
        </div>
      </div>

      {/* Prompt Input Area */}
      <div style={{ padding: '16px 16px 12px' }}>
        <textarea
          aria-label="Natural language question"
          value={question}
          onChange={e => setQuestion(e.target.value)}
          maxLength={500}
          onKeyDown={e => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && question.trim() && !isLoading) {
              e.preventDefault();
              onGenerate();
            }
          }}
          placeholder={`Ask a natural-language question about ${selectedDatabase}...`}
          rows={3}
          style={{
            width: '100%',
            padding: '12px 14px',
            fontSize: '14.5px',
            lineHeight: 1.55,
            resize: 'vertical',
            borderRadius: 'var(--qa-radius-md)',
            backgroundColor: 'var(--qa-bg-input)',
          }}
        />

        {/* Sample Prompts */}
        {sampleList.length > 0 && (
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: '6px',
              marginTop: '10px',
            }}
          >
            <span
              style={{
                fontSize: '11px',
                fontWeight: 600,
                color: 'var(--qa-text-muted)',
                marginRight: '2px',
              }}
            >
              Try:
            </span>
            {sampleList.slice(0, 3).map((q, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setQuestion(q)}
                className="qa-btn-ghost qa-wrap-anywhere"
                style={{
                  fontSize: '11.5px',
                  padding: '4px 10px',
                  backgroundColor: 'var(--qa-bg-elevated)',
                  border: '1px solid var(--qa-border)',
                  borderRadius: 'var(--qa-radius-full)',
                  color: 'var(--qa-text-secondary)',
                  textAlign: 'left',
                  maxWidth: '100%',
                }}
              >
                {q}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Action Footer */}
      <div
        className="qa-composer-actions"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '10px',
          padding: '10px 16px 12px',
          borderTop: '1px solid var(--qa-border-subtle)',
          backgroundColor: 'var(--qa-bg-subtle)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <button
            type="button"
            onClick={onClear}
            className="qa-btn-ghost qa-touch-target"
            disabled={!question && !isLoading}
            style={{ fontSize: '12px', color: 'var(--qa-text-muted)', padding: '5px 8px' }}
          >
            <Trash2 size={13.5} />
            <span>Clear</span>
          </button>

          <span
            className="qa-tabular"
            style={{
              fontSize: '11px',
              fontFamily: 'var(--qa-font-mono)',
              color: question.length > 450 ? 'var(--qa-warning)' : 'var(--qa-text-muted)',
            }}
          >
            {question.length}/500
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', flex: '0 1 auto' }}>
          <span
            className="qa-desktop-kbd-hint"
            style={{
              fontSize: '11.5px',
              color: 'var(--qa-text-muted)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            <span className="qa-kbd">Ctrl</span>
            <span>+</span>
            <span className="qa-kbd">↵</span>
          </span>

          <button
            type="button"
            onClick={onGenerate}
            disabled={!question.trim() || isLoading}
            className="qa-btn-primary qa-touch-target"
            style={{ padding: '8px 18px', fontSize: '13px' }}
          >
            {isLoading ? (
              <>
                <RefreshCw size={14.5} className="qa-spin" />
                <span>Synthesizing...</span>
              </>
            ) : (
              <>
                <Sparkles size={14.5} />
                <span>Generate &amp; Run SQL</span>
              </>
            )}
          </button>
        </div>
      </div>
    </section>
  );
};

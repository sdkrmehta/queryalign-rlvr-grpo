import React, { useState, useEffect, useRef } from 'react';
import { Check, Copy, Download, RotateCcw, Terminal, Wand2 } from 'lucide-react';
import { SqlCodeTokens } from '../common/SqlCodeTokens';
import { formatSqlText } from '../../utils/sqlSyntax';

interface SqlEditorProps {
  value: string;
  originalSql?: string | null;
  onChange?: (val: string) => void;
  readOnly?: boolean;
  statusBadge?: React.ReactNode;
  adapterSha256?: string | null;
}

export const SqlEditor: React.FC<SqlEditorProps> = ({
  value,
  originalSql,
  onChange,
  readOnly = false,
  statusBadge,
  adapterSha256,
}) => {
  const [copied, setCopied] = useState(false);
  const [internalValue, setInternalValue] = useState(value);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setInternalValue(value);
  }, [value]);

  const isModified =
    Boolean(originalSql) && internalValue.trim() !== (originalSql || '').trim();

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(internalValue);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = internalValue;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([internalValue], { type: 'text/sql' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `queryalign_${Date.now()}.sql`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFormat = () => {
    const formatted = formatSqlText(internalValue);
    setInternalValue(formatted);
    onChange?.(formatted);
  };

  const handleReset = () => {
    if (!originalSql) return;
    setInternalValue(originalSql);
    onChange?.(originalSql);
  };

  const lines = internalValue.split('\n');

  return (
    <section
      aria-label="Generated SQL Editor"
      className="qa-surface"
      style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column' }}
    >
      {/* Editor Toolbar */}
      <div
        className="qa-flex-between-wrap"
        style={{
          padding: '10px 14px',
          backgroundColor: 'var(--qa-bg-elevated)',
          borderBottom: '1px solid var(--qa-border)',
          gap: '8px',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '8px',
            minWidth: 0,
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              fontSize: '13px',
              fontWeight: 600,
              color: 'var(--qa-text-primary)',
            }}
          >
            <Terminal size={14} color="var(--qa-accent-ink)" style={{ flexShrink: 0 }} />
            <span>Generated SQL</span>
          </div>

          <span
            className="qa-badge qa-badge-neutral"
            style={{ fontFamily: 'var(--qa-font-mono)', fontSize: '10.5px' }}
          >
            SQLite
          </span>

          {statusBadge}

          {isModified && (
            <span className="qa-badge qa-badge-warning" style={{ fontSize: '10.5px' }}>
              Edited locally
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '4px' }}>
          {!readOnly && isModified && (
            <button
              type="button"
              onClick={handleReset}
              className="qa-btn-ghost qa-touch-target"
              title="Reset to model output"
              style={{ fontSize: '11.5px', padding: '5px 8px' }}
            >
              <RotateCcw size={12.5} />
              <span>Reset</span>
            </button>
          )}

          {!readOnly && (
            <button
              type="button"
              onClick={handleFormat}
              className="qa-btn-ghost qa-touch-target"
              title="Format SQL keywords and clauses"
              style={{ fontSize: '11.5px', padding: '5px 8px' }}
            >
              <Wand2 size={12.5} />
              <span>Format</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleCopy}
            className="qa-btn-ghost qa-touch-target"
            title="Copy SQL to Clipboard"
            style={{ fontSize: '11.5px', padding: '5px 8px' }}
          >
            {copied ? (
              <>
                <Check size={12.5} color="var(--qa-success)" />
                <span style={{ color: 'var(--qa-success)' }}>Copied</span>
              </>
            ) : (
              <>
                <Copy size={12.5} />
                <span>Copy</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownload}
            className="qa-btn-ghost qa-touch-target"
            title="Export .sql file"
            style={{ fontSize: '11.5px', padding: '5px 8px' }}
          >
            <Download size={12.5} />
            <span>Export</span>
          </button>
        </div>
      </div>

      {/* Synchronized Syntax-Highlighted Code Stage */}
      <div className="qa-sql-editor-surface">
        <div className="qa-sql-gutter" aria-hidden="true">
          {lines.map((_, i) => (
            <div key={i}>{i + 1}</div>
          ))}
        </div>

        <div className="qa-sql-code-stage">
          <pre className="qa-sql-highlight-layer" aria-hidden="true">
            <SqlCodeTokens sql={internalValue} trailingSpaceForCaret />
          </pre>

          <textarea
            ref={textareaRef}
            value={internalValue}
            readOnly={readOnly}
            aria-label="Generated SQL Query"
            onChange={e => {
              setInternalValue(e.target.value);
              onChange?.(e.target.value);
            }}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            className="qa-sql-textarea"
          />
        </div>
      </div>

      {/* Subtle Telemetry Footer */}
      <div
        className="qa-flex-between-wrap"
        style={{
          padding: '7px 14px',
          backgroundColor: 'var(--qa-bg-elevated)',
          borderTop: '1px solid var(--qa-border-subtle)',
          fontSize: '11px',
          fontFamily: 'var(--qa-font-mono)',
          color: 'var(--qa-text-muted)',
        }}
      >
        <span className="qa-tabular">
          {lines.length} {lines.length === 1 ? 'line' : 'lines'} · {internalValue.length} chars
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '10px' }}>
          {adapterSha256 && (
            <span title={`Adapter SHA-256: ${adapterSha256}`}>
              Adapter {adapterSha256.slice(0, 8)}
            </span>
          )}
          <span>SELECT-only AST Guard</span>
        </span>
      </div>
    </section>
  );
};

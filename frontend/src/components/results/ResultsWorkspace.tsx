import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Info,
  Rows3,
  Search,
  ShieldAlert,
  ShieldCheck,
  Vote,
  X,
  XCircle,
} from 'lucide-react';
import { TextToSQLResponse } from '../../types';
import { SqlEditor } from '../editor/SqlEditor';

interface ResultsWorkspaceProps {
  response: TextToSQLResponse | null;
  editedSql: string;
  setEditedSql: (sql: string) => void;
}

const PAGE_SIZE = 50;

function formatLatency(ms?: number): string {
  if (typeof ms !== 'number' || Number.isNaN(ms)) return '—';
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)} s`;
  return `${ms.toFixed(0)} ms`;
}

function escapeCsvCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  const str = typeof val === 'object' ? JSON.stringify(val) : String(val);
  return `"${str.replace(/"/g, '""')}"`;
}

export const ResultsWorkspace: React.FC<ResultsWorkspaceProps> = ({
  response,
  editedSql,
  setEditedSql,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [sortCol, setSortCol] = useState<number | null>(null);
  const [sortAsc, setSortAsc] = useState(true);
  const [currentPage, setCurrentPage] = useState(0);

  // Reset filter, sort, and pagination whenever a new query response arrives
  useEffect(() => {
    setSearchTerm('');
    setSortCol(null);
    setSortAsc(true);
    setCurrentPage(0);
  }, [response]);

  const rawRows = useMemo(
    () => (Array.isArray(response?.result_preview) ? response.result_preview : []),
    [response?.result_preview]
  );

  const columns = useMemo(() => {
    if (Array.isArray(response?.columns) && response.columns.length > 0) {
      return response.columns.map((col, idx) =>
        col !== null && col !== undefined && String(col) !== '' ? String(col) : `col_${idx + 1}`
      );
    }
    if (rawRows.length > 0 && Array.isArray(rawRows[0])) {
      return rawRows[0].map((_, idx) => `col_${idx + 1}`);
    }
    return [];
  }, [response?.columns, rawRows]);

  const normalizedRows = useMemo(() => {
    const colCount = columns.length;
    if (colCount === 0) return rawRows;
    return rawRows.map(row => {
      if (!Array.isArray(row)) return new Array(colCount).fill(null);
      if (row.length === colCount) return row;
      if (row.length > colCount) return row.slice(0, colCount);
      return [...row, ...new Array(colCount - row.length).fill(null)];
    });
  }, [rawRows, columns.length]);

  const processedRows = useMemo(() => {
    let rows = [...normalizedRows];
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      rows = rows.filter(r =>
        r.some(cell => {
          if (cell === null || cell === undefined) return 'null'.includes(q);
          const text = typeof cell === 'object' ? JSON.stringify(cell) : String(cell);
          return text.toLowerCase().includes(q);
        })
      );
    }
    if (sortCol !== null && sortCol < columns.length) {
      rows.sort((a, b) => {
        const valA = a[sortCol];
        const valB = b[sortCol];
        const aMissing = valA === null || valA === undefined;
        const bMissing = valB === null || valB === undefined;
        if (aMissing && bMissing) return 0;
        if (aMissing) return 1;
        if (bMissing) return -1;
        if (valA === valB) return 0;
        if (typeof valA === 'number' && typeof valB === 'number') {
          return sortAsc ? valA - valB : valB - valA;
        }
        if (typeof valA === 'boolean' && typeof valB === 'boolean') {
          const diff = Number(valA) - Number(valB);
          return sortAsc ? diff : -diff;
        }
        const strA = typeof valA === 'object' ? JSON.stringify(valA) : String(valA);
        const strB = typeof valB === 'object' ? JSON.stringify(valB) : String(valB);
        return sortAsc ? strA.localeCompare(strB) : strB.localeCompare(strA);
      });
    }
    return rows;
  }, [normalizedRows, searchTerm, sortCol, sortAsc, columns.length]);

  const totalPages = Math.max(1, Math.ceil(processedRows.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages - 1);
  const pageOffset = safePage * PAGE_SIZE;
  const visibleRows = processedRows.slice(pageOffset, pageOffset + PAGE_SIZE);

  useEffect(() => {
    setCurrentPage(0);
  }, [searchTerm, sortCol, sortAsc]);

  if (!response) return null;

  const { validation, execution, consensus, latency_ms } = response;

  const handleExportCsv = () => {
    if (!columns.length || !processedRows.length) return;
    const header = columns.map(escapeCsvCell).join(',');
    const rows = processedRows.map(r => r.map(escapeCsvCell).join(','));
    const csvContent = [header, ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `queryalign_result_${Date.now()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleSort = (colIndex: number) => {
    if (sortCol === colIndex) {
      setSortAsc(!sortAsc);
    } else {
      setSortCol(colIndex);
      setSortAsc(true);
    }
  };

  const astCode = validation.error_code || 'REJECTED';
  const genMs = latency_ms?.generation ?? 0;
  const valMs = latency_ms?.validation ?? 0;
  const execMs = latency_ms?.execution ?? latency_ms?.sandbox ?? 0;
  const totalMs = latency_ms?.total;
  const latencyDenominator = Math.max(genMs + valMs + execMs, 1);

  const isFormatError = !validation.format_valid || response.status === 'format_error';
  const isAstRejected = !isFormatError && (!validation.ast_safe || response.status === 'ast_rejected');
  const isAbstained = response.status === 'abstained' || Boolean(consensus?.abstention_reason);
  const isExecutionError =
    response.status === 'execution_error' || (Boolean(execution) && execution?.success === false);
  const isTruncated =
    !isExecutionError && (response.status === 'truncated' || Boolean(execution?.truncated));
  const isNotExecuted =
    !isFormatError &&
    !isAstRejected &&
    !isAbstained &&
    !isExecutionError &&
    !isTruncated &&
    (response.status === 'not_execution_verified' || !execution);
  const isVerified =
    !isFormatError &&
    !isAstRejected &&
    !isAbstained &&
    !isExecutionError &&
    !isTruncated &&
    !isNotExecuted &&
    Boolean(execution?.success);

  const statusTone = isFormatError
    ? {
        label: 'Format Error',
        badgeClass: 'qa-badge-error',
        icon: <XCircle size={13} />,
      }
    : isAstRejected
    ? {
        label: 'AST Blocked',
        badgeClass: 'qa-badge-error',
        icon: <XCircle size={13} />,
      }
    : isAbstained
    ? {
        label: 'Abstained',
        badgeClass: 'qa-badge-warning',
        icon: <AlertTriangle size={13} />,
      }
    : isExecutionError
    ? {
        label: 'Execution Failed',
        badgeClass: 'qa-badge-error',
        icon: <XCircle size={13} />,
      }
    : isTruncated
    ? {
        label: 'Truncated',
        badgeClass: 'qa-badge-warning',
        icon: <AlertTriangle size={13} />,
      }
    : isNotExecuted
    ? {
        label: 'Not Executed',
        badgeClass: 'qa-badge-neutral',
        icon: <Info size={13} />,
      }
    : {
        label: 'Execution Verified',
        badgeClass: 'qa-badge-success',
        icon: <CheckCircle2 size={13} />,
      };

  const editorBadge = isFormatError ? (
    <span className="qa-badge qa-badge-error">
      <ShieldAlert size={11} />
      <span>Format Error</span>
    </span>
  ) : isAstRejected ? (
    <span className="qa-badge qa-badge-error">
      <ShieldAlert size={11} />
      <span>AST Blocked</span>
    </span>
  ) : isAbstained ? (
    <span className="qa-badge qa-badge-warning">
      <AlertTriangle size={11} />
      <span>Abstained</span>
    </span>
  ) : isNotExecuted ? (
    <span className="qa-badge qa-badge-neutral">
      <ShieldCheck size={11} />
      <span>AST Safe · Unexecuted</span>
    </span>
  ) : (
    <span className="qa-badge qa-badge-success">
      <ShieldCheck size={11} />
      <span>AST Verified</span>
    </span>
  );

  const safeCandidates = response.safe_candidate_count ?? consensus?.num_safe;
  const execCandidates = response.executed_candidate_count ?? consensus?.num_executed;
  const totalCandidates = response.candidate_count ?? consensus?.total_candidates ?? 1;
  const hasSql = Boolean(response.sql && response.sql.trim());
  const dbRowCount = execution?.row_count ?? rawRows.length;

  const rowBadgeText = (() => {
    if (!execution || !execution.success || isTruncated) return null;
    if (searchTerm.trim()) {
      return `${processedRows.length} of ${rawRows.length} rows`;
    }
    if (rawRows.length < dbRowCount) {
      return `Showing ${rawRows.length.toLocaleString()} of ${dbRowCount.toLocaleString()} rows`;
    }
    return `${rawRows.length.toLocaleString()} ${rawRows.length === 1 ? 'row' : 'rows'}`;
  })();

  const renderCell = (cell: unknown) => {
    if (cell === null || cell === undefined) {
      return (
        <span
          style={{
            display: 'inline-block',
            fontFamily: 'var(--qa-font-code)',
            fontSize: '11.5px',
            padding: '1px 6px',
            borderRadius: '4px',
            backgroundColor: 'var(--qa-bg-elevated)',
            border: '1px solid var(--qa-border)',
            color: 'var(--qa-text-muted)',
          }}
        >
          NULL
        </span>
      );
    }
    if (cell === '') {
      return (
        <span
          title="Empty string ('')"
          style={{
            fontFamily: 'var(--qa-font-code)',
            fontSize: '11.5px',
            fontStyle: 'italic',
            color: 'var(--qa-text-muted)',
          }}
        >
          &ldquo;&rdquo;
        </span>
      );
    }
    if (typeof cell === 'object') {
      return JSON.stringify(cell);
    }
    return String(cell);
  };

  return (
    <div
      className="qa-fade-up"
      style={{ display: 'flex', flexDirection: 'column', gap: '14px', minWidth: 0 }}
    >
      {/* Prominent 4-Card Execution Metrics Grid */}
      <div className="qa-metrics-grid" role="region" aria-label="Execution telemetry metrics">
        {/* Metric 1: Verification Gate */}
        <div className="qa-card" style={{ padding: '12px 14px' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '11px',
              fontWeight: 600,
              color: 'var(--qa-text-muted)',
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
            }}
          >
            <span>Verification</span>
            {validation.ast_safe ? (
              <ShieldCheck size={14} color="var(--qa-success)" />
            ) : (
              <ShieldAlert size={14} color="var(--qa-error)" />
            )}
          </div>
          <div style={{ marginTop: '8px', display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
            <span
              className={`qa-badge ${statusTone.badgeClass}`}
              title={
                isFormatError
                  ? `${statusTone.label} (${validation.error_code || 'INVALID'})`
                  : isAstRejected
                  ? `${statusTone.label} (${astCode})`
                  : statusTone.label
              }
            >
              {statusTone.icon}
              <span>{statusTone.label}</span>
            </span>
          </div>
          <div
            className="qa-wrap-anywhere"
            style={{
              marginTop: '8px',
              fontSize: '11px',
              fontFamily: 'var(--qa-font-mono)',
              color: 'var(--qa-text-muted)',
              lineHeight: 1.4,
            }}
          >
            {!validation.format_valid
              ? `Format: ${validation.error_code || 'INVALID'}`
              : !validation.ast_safe
              ? `AST: ${astCode}`
              : 'Format OK · AST Safe'}
          </div>
        </div>

        {/* Metric 2: Latency Breakdown */}
        <div className="qa-card" style={{ padding: '12px 14px' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '11px',
              fontWeight: 600,
              color: 'var(--qa-text-muted)',
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
            }}
          >
            <span>Total Latency</span>
            <Clock size={14} color="var(--qa-accent-ink)" />
          </div>
          <div
            className="qa-tabular"
            style={{
              marginTop: '6px',
              fontSize: '20px',
              fontWeight: 700,
              letterSpacing: '-0.02em',
              color: 'var(--qa-text-primary)',
              fontFamily: 'var(--qa-font-mono)',
            }}
          >
            {formatLatency(totalMs)}
          </div>
          <div
            style={{
              display: 'flex',
              height: '4px',
              borderRadius: '999px',
              overflow: 'hidden',
              backgroundColor: 'var(--qa-bg-elevated)',
              marginTop: '8px',
              gap: '1px',
            }}
            title={`Gen: ${genMs.toFixed(0)}ms · AST: ${valMs.toFixed(0)}ms · Exec: ${execMs.toFixed(0)}ms`}
          >
            <div
              style={{
                width: `${(genMs / latencyDenominator) * 100}%`,
                backgroundColor: 'var(--qa-accent-strong)',
              }}
            />
            <div
              style={{
                width: `${Math.max((valMs / latencyDenominator) * 100, valMs > 0 ? 4 : 0)}%`,
                backgroundColor: 'var(--qa-warning)',
              }}
            />
            <div
              style={{
                width: `${Math.max((execMs / latencyDenominator) * 100, execMs > 0 ? 4 : 0)}%`,
                backgroundColor: 'var(--qa-success)',
              }}
            />
          </div>
          <div
            className="qa-tabular"
            style={{
              marginTop: '6px',
              fontSize: '10.5px',
              fontFamily: 'var(--qa-font-mono)',
              color: 'var(--qa-text-muted)',
              display: 'flex',
              flexWrap: 'wrap',
              gap: '4px 8px',
            }}
          >
            <span>Gen {genMs.toFixed(0)}ms</span>
            <span>AST {valMs.toFixed(0)}ms</span>
            <span>Run {execMs.toFixed(0)}ms</span>
          </div>
        </div>

        {/* Metric 3: Output Rows */}
        <div className="qa-card" style={{ padding: '12px 14px' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '11px',
              fontWeight: 600,
              color: 'var(--qa-text-muted)',
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
            }}
          >
            <span>Result Rows</span>
            <Rows3 size={14} color="var(--qa-text-muted)" />
          </div>
          <div
            className="qa-tabular"
            style={{
              marginTop: '6px',
              fontSize: '20px',
              fontWeight: 700,
              letterSpacing: '-0.02em',
              color: 'var(--qa-text-primary)',
              fontFamily: 'var(--qa-font-mono)',
            }}
          >
            {execution ? execution.row_count.toLocaleString() : '0'}
          </div>
          <div
            style={{
              marginTop: '8px',
              fontSize: '11px',
              fontFamily: 'var(--qa-font-mono)',
              color: 'var(--qa-text-muted)',
            }}
          >
            {columns.length > 0
              ? `${columns.length} ${columns.length === 1 ? 'col' : 'cols'} · ${
                  rawRows.length < dbRowCount
                    ? `showing ${rawRows.length}`
                    : execution?.complete
                    ? 'complete'
                    : 'preview'
                }`
              : execution?.truncated
              ? 'exceeded cap'
              : 'no tabular rows'}
          </div>
        </div>

        {/* Metric 4: Consensus / Candidate Telemetry */}
        <div className="qa-card" style={{ padding: '12px 14px' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '11px',
              fontWeight: 600,
              color: 'var(--qa-text-muted)',
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
            }}
          >
            <span>{consensus?.enabled ? 'Consensus' : 'Candidates'}</span>
            <Vote size={14} color="var(--qa-accent-ink)" />
          </div>
          {consensus && consensus.enabled ? (
            <>
              <div
                className="qa-tabular"
                style={{
                  marginTop: '6px',
                  fontSize: '20px',
                  fontWeight: 700,
                  letterSpacing: '-0.02em',
                  color: consensus.abstention_reason
                    ? 'var(--qa-warning)'
                    : 'var(--qa-text-primary)',
                  fontFamily: 'var(--qa-font-mono)',
                }}
              >
                {consensus.cluster_size}/{consensus.total_candidates}{' '}
                <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--qa-text-muted)' }}>
                  ({(consensus.confidence_score * 100).toFixed(0)}%)
                </span>
              </div>
              <div
                style={{
                  marginTop: '8px',
                  fontSize: '11px',
                  fontFamily: 'var(--qa-font-mono)',
                  color: 'var(--qa-text-muted)',
                }}
              >
                {safeCandidates ?? 0} safe · {execCandidates ?? 0} executed
              </div>
            </>
          ) : (
            <>
              <div
                className="qa-tabular"
                style={{
                  marginTop: '6px',
                  fontSize: '20px',
                  fontWeight: 700,
                  letterSpacing: '-0.02em',
                  color: 'var(--qa-text-primary)',
                  fontFamily: 'var(--qa-font-mono)',
                }}
              >
                {safeCandidates ?? (validation.ast_safe ? 1 : 0)}/{totalCandidates}
              </div>
              <div
                style={{
                  marginTop: '8px',
                  fontSize: '11px',
                  fontFamily: 'var(--qa-font-mono)',
                  color: 'var(--qa-text-muted)',
                }}
              >
                Greedy Pass@1 · {response.request_id}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Prominent Syntax-Highlighted SQL Editor */}
      <SqlEditor
        value={
          hasSql
            ? editedSql || response.sql || ''
            : '-- No executable SQL query was emitted for this request'
        }
        originalSql={response.sql || ''}
        onChange={hasSql ? setEditedSql : undefined}
        readOnly={!hasSql}
        adapterSha256={response.adapter_sha256}
        statusBadge={editorBadge}
      />

      {/* Query Execution Results Panel */}
      <section aria-label="Query execution results" className="qa-surface" style={{ overflow: 'hidden' }}>
        <div
          className="qa-flex-between-wrap"
          style={{
            padding: '12px 16px',
            backgroundColor: 'var(--qa-bg-elevated)',
            borderBottom: '1px solid var(--qa-border)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <Rows3 size={15} color="var(--qa-accent-ink)" style={{ flexShrink: 0 }} />
            <span style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--qa-text-primary)' }}>
              Execution Results
            </span>
            {rowBadgeText && (
              <span className="qa-badge qa-badge-neutral qa-tabular">{rowBadgeText}</span>
            )}
          </div>

          {isVerified && rawRows.length > 0 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '8px',
                flex: '1 1 220px',
                justifyContent: 'flex-end',
                minWidth: 0,
              }}
            >
              <div
                style={{
                  position: 'relative',
                  flex: '1 1 160px',
                  maxWidth: '240px',
                  minWidth: 0,
                }}
              >
                <Search
                  size={13}
                  style={{
                    position: 'absolute',
                    left: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--qa-text-muted)',
                    pointerEvents: 'none',
                  }}
                />
                <input
                  type="text"
                  aria-label="Filter result rows"
                  placeholder="Filter rows..."
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  className="qa-input"
                  style={{
                    padding: '5px 28px 5px 30px',
                    fontSize: '12px',
                    height: '32px',
                  }}
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    aria-label="Clear row filter"
                    style={{
                      position: 'absolute',
                      right: '6px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: 'var(--qa-text-muted)',
                      padding: '2px',
                    }}
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={handleExportCsv}
                disabled={processedRows.length === 0}
                className="qa-btn-secondary qa-touch-target"
                style={{ fontSize: '12px', padding: '5px 11px', height: '32px' }}
              >
                <Download size={13} />
                <span>Export CSV</span>
              </button>
            </div>
          )}
        </div>

        <div style={{ padding: '14px 16px' }}>
          {isFormatError ? (
            <div
              role="alert"
              style={{
                padding: '14px 16px',
                backgroundColor: 'var(--qa-error-bg)',
                border: '1px solid var(--qa-error-border)',
                borderRadius: 'var(--qa-radius-md)',
                color: 'var(--qa-error)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontWeight: 600,
                  fontSize: '13.5px',
                  marginBottom: '6px',
                }}
              >
                <XCircle size={15} />
                <span>Invalid Model Output Format ({validation.error_code || 'TAG_SYNTAX_ERROR'})</span>
              </div>
              <div
                className="qa-wrap-anywhere"
                style={{ fontSize: '13px', fontFamily: 'var(--qa-font-code)', lineHeight: 1.6 }}
              >
                {validation.error_message ||
                  'Model output did not contain a valid single <sql>...</sql> block; execution was skipped.'}
              </div>
            </div>
          ) : isAstRejected ? (
            <div
              role="alert"
              style={{
                padding: '14px 16px',
                backgroundColor: 'var(--qa-error-bg)',
                border: '1px solid var(--qa-error-border)',
                borderRadius: 'var(--qa-radius-md)',
                color: 'var(--qa-error)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontWeight: 600,
                  fontSize: '13.5px',
                  marginBottom: '6px',
                }}
              >
                <ShieldAlert size={15} />
                <span>Blocked by Read-Only AST Policy ({astCode})</span>
              </div>
              <div
                className="qa-wrap-anywhere"
                style={{ fontSize: '13px', fontFamily: 'var(--qa-font-code)', lineHeight: 1.6 }}
              >
                {validation.error_message ||
                  'The generated SQL failed AST security allowlist checks and was not executed.'}
              </div>
            </div>
          ) : isAbstained ? (
            <div
              style={{
                padding: '14px 16px',
                backgroundColor: 'var(--qa-warning-bg)',
                border: '1px solid var(--qa-warning-border)',
                borderRadius: 'var(--qa-radius-md)',
                color: 'var(--qa-warning)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontWeight: 600,
                  fontSize: '13.5px',
                  marginBottom: '4px',
                }}
              >
                <AlertTriangle size={15} />
                <span>
                  Consensus Abstained ({consensus?.abstention_reason || response.status})
                </span>
              </div>
              <p style={{ color: 'var(--qa-text-secondary)', fontSize: '12.5px', margin: 0 }}>
                Agreement threshold (K &ge; 3 identical multiset outputs) was not satisfied across the
                8 stochastic candidates. Serving API abstained rather than returning an uncalibrated query.
              </p>
            </div>
          ) : isExecutionError ? (
            <div
              role="alert"
              style={{
                padding: '14px 16px',
                backgroundColor: 'var(--qa-error-bg)',
                border: '1px solid var(--qa-error-border)',
                borderRadius: 'var(--qa-radius-md)',
                color: 'var(--qa-error)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontWeight: 600,
                  fontSize: '13.5px',
                  marginBottom: '6px',
                }}
              >
                <XCircle size={15} />
                <span>
                  SQL Execution Error{execution?.error_code ? ` (${execution.error_code})` : ''}
                </span>
              </div>
              <div
                className="qa-wrap-anywhere"
                style={{ fontSize: '13px', fontFamily: 'var(--qa-font-code)', lineHeight: 1.6 }}
              >
                {execution?.error_message ||
                  execution?.error_code ||
                  'Execution error encountered in SQLite sandbox.'}
              </div>
            </div>
          ) : isTruncated ? (
            <div
              style={{
                padding: '14px 16px',
                backgroundColor: 'var(--qa-warning-bg)',
                border: '1px solid var(--qa-warning-border)',
                borderRadius: 'var(--qa-radius-md)',
                color: 'var(--qa-warning)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontWeight: 600,
                  fontSize: '13.5px',
                  marginBottom: '4px',
                }}
              >
                <AlertTriangle size={15} />
                <span>Result Truncated by Sandbox Policy</span>
              </div>
              <p style={{ color: 'var(--qa-text-secondary)', fontSize: '12.5px', margin: 0 }}>
                Output exceeded the 5,000-row or 1 MiB safety cap (
                {execution?.row_count?.toLocaleString() ?? '5,001'} rows observed). Partial results
                are withheld to preserve completeness.
              </p>
            </div>
          ) : isNotExecuted ? (
            <div
              style={{
                padding: '14px 16px',
                backgroundColor: 'var(--qa-bg-elevated)',
                border: '1px solid var(--qa-border)',
                borderRadius: 'var(--qa-radius-md)',
                fontFamily: 'var(--qa-font-code)',
                fontSize: '13px',
                lineHeight: 1.6,
                color: 'var(--qa-text-secondary)',
              }}
            >
              Preview-only response (not execution-verified): SQL passed AST validation and was not
              executed against the database.
            </div>
          ) : rawRows.length > 0 ? (
            processedRows.length === 0 ? (
              <div
                style={{
                  padding: '2rem 1rem',
                  textAlign: 'center',
                  color: 'var(--qa-text-muted)',
                  fontSize: '13px',
                }}
              >
                No returned rows match &ldquo;{searchTerm}&rdquo;.
              </div>
            ) : (
              <>
                <div
                  className="qa-table-wrap"
                  style={{
                    border: '1px solid var(--qa-border)',
                    borderRadius: 'var(--qa-radius-md)',
                    maxHeight: '440px',
                  }}
                >
                  <table className="qa-table qa-sql-output-table">
                    <thead>
                      <tr>
                        <th style={{ width: '52px' }}>#</th>
                        {columns.map((col, idx) => {
                          const isSorted = sortCol === idx;
                          return (
                            <th
                              key={idx}
                              onClick={() => handleSort(idx)}
                              aria-sort={
                                isSorted ? (sortAsc ? 'ascending' : 'descending') : 'none'
                              }
                              style={{
                                cursor: 'pointer',
                                userSelect: 'none',
                                color: isSorted
                                  ? 'var(--qa-text-primary)'
                                  : 'var(--qa-text-secondary)',
                              }}
                            >
                              <div
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                              >
                                <span>{col}</span>
                                {isSorted ? (
                                  sortAsc ? (
                                    <ArrowUp size={12} color="var(--qa-accent-ink)" />
                                  ) : (
                                    <ArrowDown size={12} color="var(--qa-accent-ink)" />
                                  )
                                ) : (
                                  <ArrowUpDown size={11.5} color="var(--qa-text-muted)" />
                                )}
                              </div>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {visibleRows.map((row, rIdx) => (
                        <tr key={pageOffset + rIdx}>
                          <td
                            className="qa-tabular"
                            style={{
                              color: 'var(--qa-text-muted)',
                              fontSize: '12px',
                            }}
                          >
                            {pageOffset + rIdx + 1}
                          </td>
                          {row.map((cell, cIdx) => (
                            <td
                              key={cIdx}
                              className={typeof cell === 'number' ? 'qa-tabular' : undefined}
                              style={{
                                color: 'var(--qa-text-primary)',
                              }}
                            >
                              {renderCell(cell)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {totalPages > 1 && (
                  <div
                    className="qa-flex-between-wrap"
                    style={{
                      marginTop: '10px',
                      fontSize: '12px',
                      color: 'var(--qa-text-muted)',
                    }}
                  >
                    <span className="qa-tabular" style={{ fontFamily: 'var(--qa-font-mono)' }}>
                      Showing {pageOffset + 1}–{Math.min(pageOffset + PAGE_SIZE, processedRows.length)} of{' '}
                      {processedRows.length.toLocaleString()}
                    </span>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      <button
                        type="button"
                        onClick={() => setCurrentPage(p => Math.max(0, p - 1))}
                        disabled={safePage === 0}
                        className="qa-btn-secondary"
                        style={{ padding: '4px 9px', fontSize: '12px' }}
                      >
                        <ChevronLeft size={13} />
                        <span>Prev</span>
                      </button>
                      <span className="qa-tabular" style={{ fontFamily: 'var(--qa-font-mono)', padding: '0 4px' }}>
                        {safePage + 1} / {totalPages}
                      </span>
                      <button
                        type="button"
                        onClick={() => setCurrentPage(p => Math.min(totalPages - 1, p + 1))}
                        disabled={safePage >= totalPages - 1}
                        className="qa-btn-secondary"
                        style={{ padding: '4px 9px', fontSize: '12px' }}
                      >
                        <span>Next</span>
                        <ChevronRight size={13} />
                      </button>
                    </div>
                  </div>
                )}
              </>
            )
          ) : columns.length > 0 ? (
            <div
              className="qa-table-wrap"
              style={{
                border: '1px solid var(--qa-border)',
                borderRadius: 'var(--qa-radius-md)',
              }}
            >
              <table className="qa-table qa-sql-output-table">
                <thead>
                  <tr>
                    <th style={{ width: '52px' }}>#</th>
                    {columns.map((col, idx) => (
                      <th key={idx}>{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td
                      colSpan={columns.length + 1}
                      style={{
                        textAlign: 'center',
                        padding: '1.5rem 1rem',
                        color: 'var(--qa-text-secondary)',
                      }}
                    >
                      Query executed successfully and returned <strong>0 rows</strong>.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          ) : (
            <div
              style={{
                padding: '1.5rem 1rem',
                textAlign: 'center',
                backgroundColor: 'var(--qa-bg-elevated)',
                borderRadius: 'var(--qa-radius-md)',
                border: '1px solid var(--qa-border)',
                fontFamily: 'var(--qa-font-code)',
                fontSize: '13px',
                lineHeight: 1.6,
                color: 'var(--qa-text-secondary)',
              }}
            >
              Query executed successfully and returned <strong>0 rows</strong>.
            </div>
          )}
        </div>
      </section>
    </div>
  );
};

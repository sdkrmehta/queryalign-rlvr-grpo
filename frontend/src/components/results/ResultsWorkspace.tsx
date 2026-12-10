import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  Clock,
  Download,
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

function formatLatency(ms?: number): string {
  if (typeof ms !== 'number' || Number.isNaN(ms)) return '—';
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)} s`;
  return `${ms.toFixed(0)} ms`;
}

export const ResultsWorkspace: React.FC<ResultsWorkspaceProps> = ({
  response,
  editedSql,
  setEditedSql,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [sortCol, setSortCol] = useState<number | null>(null);
  const [sortAsc, setSortAsc] = useState(true);

  const columns = useMemo(() => response?.columns || [], [response?.columns]);
  const rawRows = useMemo(() => response?.result_preview || [], [response?.result_preview]);

  const processedRows = useMemo(() => {
    let rows = [...rawRows];
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      rows = rows.filter(r =>
        r.some(cell =>
          cell !== null && cell !== undefined ? String(cell).toLowerCase().includes(q) : false
        )
      );
    }
    if (sortCol !== null) {
      rows.sort((a, b) => {
        const valA = a[sortCol];
        const valB = b[sortCol];
        if (valA === valB) return 0;
        if (valA === null || valA === undefined) return 1;
        if (valB === null || valB === undefined) return -1;
        if (typeof valA === 'number' && typeof valB === 'number') {
          return sortAsc ? valA - valB : valB - valA;
        }
        return sortAsc
          ? String(valA).localeCompare(String(valB))
          : String(valB).localeCompare(String(valA));
      });
    }
    return rows;
  }, [rawRows, searchTerm, sortCol, sortAsc]);

  if (!response) return null;

  const { validation, execution, consensus, latency_ms } = response;

  const handleExportCsv = () => {
    if (!columns.length || !rawRows.length) return;
    const header = columns.join(',');
    const rows = rawRows.map(r =>
      r
        .map(v => (v === null || v === undefined ? '' : `"${String(v).replace(/"/g, '""')}"`))
        .join(',')
    );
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

  const isAbstained = response.status === 'abstained' || Boolean(consensus?.abstention_reason);
  const isTruncated = response.status === 'truncated' || Boolean(execution?.truncated);
  const isVerified =
    !isAbstained && !isTruncated && validation.ast_safe && Boolean(execution?.success);

  const statusTone = isAbstained || isTruncated
    ? {
        label: isAbstained ? 'Abstained' : 'Truncated',
        color: 'var(--qa-warning)',
        badgeClass: 'qa-badge-warning',
        icon: <AlertTriangle size={13} />,
      }
    : isVerified
    ? {
        label: 'Execution Verified',
        color: 'var(--qa-success)',
        badgeClass: 'qa-badge-success',
        icon: <CheckCircle2 size={13} />,
      }
    : {
        label: validation.ast_safe ? 'Execution Failed' : `Blocked (${astCode})`,
        color: 'var(--qa-error)',
        badgeClass: 'qa-badge-error',
        icon: <XCircle size={13} />,
      };

  const safeCandidates = response.safe_candidate_count ?? consensus?.num_safe;
  const execCandidates = response.executed_candidate_count ?? consensus?.num_executed;
  const totalCandidates = response.candidate_count ?? consensus?.total_candidates ?? 1;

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
          <div style={{ marginTop: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span className={`qa-badge ${statusTone.badgeClass}`}>
              {statusTone.icon}
              <span>{statusTone.label}</span>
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
            Format {validation.format_valid ? 'OK' : 'Err'} · AST{' '}
            {validation.ast_safe ? 'Safe' : astCode}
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
          {/* Proportional Stage Bar */}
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
                  rawRows.length < (execution?.row_count ?? 0)
                    ? `top ${rawRows.length} shown`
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
        value={editedSql || response.sql || '-- No SQL query was emitted for this request'}
        originalSql={response.sql || ''}
        onChange={setEditedSql}
        readOnly={false}
        adapterSha256={response.adapter_sha256}
        statusBadge={
          validation.ast_safe ? (
            <span className="qa-badge qa-badge-success">
              <ShieldCheck size={11} />
              <span>AST Verified</span>
            </span>
          ) : (
            <span className="qa-badge qa-badge-error">
              <ShieldAlert size={11} />
              <span>Blocked</span>
            </span>
          )
        }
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
            {rawRows.length > 0 && (
              <span className="qa-badge qa-badge-neutral qa-tabular">
                {searchTerm.trim()
                  ? `${processedRows.length} of ${rawRows.length} rows`
                  : `${rawRows.length} ${rawRows.length === 1 ? 'row' : 'rows'}`}
              </span>
            )}
          </div>

          {execution && execution.success && rawRows.length > 0 && (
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
          {isAbstained ? (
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
                {execution?.row_count?.toLocaleString() ?? '5,001'} rows observed).
              </p>
            </div>
          ) : execution && execution.success && rawRows.length > 0 ? (
            processedRows.length === 0 ? (
              <div
                style={{
                  padding: '2rem 1rem',
                  textAlign: 'center',
                  color: 'var(--qa-text-muted)',
                  fontSize: '13px',
                }}
              >
                No preview rows match &ldquo;{searchTerm}&rdquo;.
              </div>
            ) : (
              <div
                className="qa-table-wrap"
                style={{
                  border: '1px solid var(--qa-border)',
                  borderRadius: 'var(--qa-radius-md)',
                  maxHeight: '420px',
                }}
              >
                <table className="qa-table qa-sql-output-table">
                  <thead>
                    <tr>
                      <th style={{ width: '48px' }}>#</th>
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
                              color: isSorted ? 'var(--qa-text-primary)' : 'var(--qa-text-muted)',
                            }}
                          >
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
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
                    {processedRows.map((row, rIdx) => (
                      <tr key={rIdx}>
                        <td
                          className="qa-tabular"
                          style={{
                            color: 'var(--qa-text-muted)',
                            fontSize: '12px',
                          }}
                        >
                          {rIdx + 1}
                        </td>
                        {row.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className={typeof cell === 'number' ? 'qa-tabular' : undefined}
                            style={{
                              color: 'var(--qa-text-primary)',
                            }}
                          >
                            {cell === null || cell === undefined ? (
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
                            ) : (
                              String(cell)
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : execution && execution.success ? (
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
              Query verified and executed cleanly with <strong>0 rows</strong> returned.
            </div>
          ) : execution && !execution.success ? (
            <div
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
                <span>Sandbox Execution Error</span>
              </div>
              <div
                className="qa-wrap-anywhere"
                style={{ fontSize: '13px', fontFamily: 'var(--qa-font-code)', lineHeight: 1.6 }}
              >
                {execution.error_message ||
                  execution.error_code ||
                  'Execution error encountered in SQLite sandbox.'}
              </div>
            </div>
          ) : (
            <div
              style={{
                padding: '14px 16px',
                backgroundColor: 'var(--qa-error-bg)',
                border: '1px solid var(--qa-error-border)',
                borderRadius: 'var(--qa-radius-md)',
                fontFamily: 'var(--qa-font-code)',
                fontSize: '13px',
                lineHeight: 1.6,
                color: 'var(--qa-error)',
              }}
            >
              {validation.error_message ||
                'Execution skipped because the generated query did not pass validation policy.'}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};

import React, { useState, useMemo } from 'react';
import {
  CheckCircle,
  XCircle,
  Clock,
  ShieldCheck,
  Table,
  Download,
  Search,
  ArrowUpDown,
  Vote,
  AlertTriangle,
} from 'lucide-react';
import { TextToSQLResponse } from '../../types';
import { SqlEditor } from '../editor/SqlEditor';

interface ResultsWorkspaceProps {
  response: TextToSQLResponse | null;
  editedSql: string;
  setEditedSql: (sql: string) => void;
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
        r.some(cell => (cell !== null && cell !== undefined ? String(cell).toLowerCase().includes(q) : false))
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
      r.map(v => (v === null || v === undefined ? '' : `"${String(v).replace(/"/g, '""')}"`)).join(',')
    );
    const csvContent = [header, ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `query_result_${Date.now()}.csv`;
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
  const totalMs = latency_ms?.total;
  const isAbstained = response.status === 'abstained' || Boolean(consensus?.abstention_reason);
  const isTruncated = response.status === 'truncated' || Boolean(execution?.truncated);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', minWidth: 0 }}>
      {/* Compact Execution Telemetry Strip */}
      <div
        className="qa-flex-between-wrap"
        style={{
          backgroundColor: 'var(--qa-bg-card)',
          border: '1px solid var(--qa-border)',
          borderRadius: 'var(--qa-radius-md)',
          padding: '10px 14px',
          gap: '8px 14px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px', minWidth: 0 }}>
          {isAbstained ? (
            <span className="qa-badge qa-badge-warning">
              <AlertTriangle size={12} />
              Abstained
            </span>
          ) : validation.ast_safe && execution?.success ? (
            <span className="qa-badge qa-badge-success">
              <CheckCircle size={12} />
              Verified
            </span>
          ) : (
            <span className="qa-badge qa-badge-error">
              <XCircle size={12} />
              {validation.ast_safe ? 'Execution Failed' : astCode}
            </span>
          )}

          {consensus && consensus.enabled && (
            <span
              className={`qa-badge ${consensus.abstention_reason ? 'qa-badge-warning' : 'qa-badge-primary'}`}
            >
              <Vote size={12} />
              {consensus.cluster_size}/{consensus.total_candidates} agreed ({(consensus.confidence_score * 100).toFixed(0)}%)
            </span>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
            fontSize: '12px',
            color: 'var(--qa-text-muted)',
            fontFamily: 'var(--qa-font-mono)',
          }}
        >
          {execution && (
            <span>
              {execution.row_count} {execution.row_count === 1 ? 'row' : 'rows'}
            </span>
          )}
          {typeof totalMs === 'number' && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <Clock size={12} />
              {totalMs.toFixed(0)} ms
            </span>
          )}
        </div>
      </div>

      {/* Generated SQL */}
      <SqlEditor
        value={editedSql || response.sql || '-- No SQL produced'}
        onChange={setEditedSql}
        readOnly={false}
        statusBadge={
          validation.ast_safe ? (
            <span className="qa-badge qa-badge-success">
              <ShieldCheck size={11} />
              Read-Only
            </span>
          ) : (
            <span className="qa-badge qa-badge-error">Blocked</span>
          )
        }
      />

      {/* Query Results */}
      <div
        style={{
          border: '1px solid var(--qa-border)',
          borderRadius: 'var(--qa-radius-md)',
          backgroundColor: 'var(--qa-bg-card)',
          padding: '14px',
          minWidth: 0,
        }}
      >
        <div className="qa-flex-between-wrap" style={{ marginBottom: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Table size={15} color="var(--qa-accent)" style={{ flexShrink: 0 }} />
            <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--qa-text-primary)' }}>
              Results {rawRows.length > 0 ? `(${rawRows.length})` : ''}
            </span>
          </div>

          {execution && execution.success && rawRows.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px', flex: '1 1 220px', justifyContent: 'flex-end', minWidth: 0 }}>
              <div style={{ position: 'relative', flex: '1 1 160px', maxWidth: '240px', minWidth: 0 }}>
                <Search
                  size={13}
                  style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--qa-text-muted)' }}
                />
                <input
                  type="text"
                  placeholder="Filter rows..."
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  className="qa-input"
                  style={{ padding: '5px 10px 5px 30px', fontSize: '12px', height: '32px' }}
                />
              </div>

              <button
                type="button"
                onClick={handleExportCsv}
                className="qa-btn-secondary qa-touch-target"
                style={{ fontSize: '12px', padding: '5px 10px' }}
              >
                <Download size={13} />
                Export CSV
              </button>
            </div>
          )}
        </div>

        {isAbstained ? (
          <div
            style={{
              padding: '1rem',
              backgroundColor: 'var(--qa-warning-bg)',
              border: '1px solid var(--qa-warning-border)',
              borderRadius: 'var(--qa-radius-sm)',
              color: 'var(--qa-warning)',
              fontSize: '13px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, marginBottom: '4px' }}>
              <AlertTriangle size={15} />
              Consensus Abstained ({consensus?.abstention_reason || response.status})
            </div>
            <div style={{ color: 'var(--qa-text-secondary)', fontSize: '12px' }}>
              Agreement threshold (K &ge; 3) was not met across the 8 candidate queries.
            </div>
          </div>
        ) : isTruncated ? (
          <div
            style={{
              padding: '1rem',
              backgroundColor: 'var(--qa-warning-bg)',
              border: '1px solid var(--qa-warning-border)',
              borderRadius: 'var(--qa-radius-sm)',
              color: 'var(--qa-warning)',
              fontSize: '13px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, marginBottom: '4px' }}>
              <AlertTriangle size={15} />
              Result Truncated
            </div>
            <div style={{ color: 'var(--qa-text-secondary)', fontSize: '12px' }}>
              Output exceeded the 5,000-row or 1 MiB safety cap ({execution?.row_count ?? 5001} rows seen).
            </div>
          </div>
        ) : execution && execution.success && rawRows.length > 0 ? (
          <div
            className="qa-table-wrap"
            style={{
              border: '1px solid var(--qa-border)',
              borderRadius: 'var(--qa-radius-sm)',
              maxHeight: '380px',
            }}
          >
            <table className="qa-table" style={{ fontSize: '13px' }}>
              <thead>
                <tr>
                  <th style={{ width: '44px' }}>#</th>
                  {columns.map((col, idx) => (
                    <th
                      key={idx}
                      onClick={() => handleSort(idx)}
                      style={{ cursor: 'pointer', userSelect: 'none', color: 'var(--qa-text-primary)' }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span>{col}</span>
                        <ArrowUpDown size={12} color="var(--qa-text-muted)" />
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {processedRows.map((row, rIdx) => (
                  <tr
                    key={rIdx}
                    style={{
                      backgroundColor: rIdx % 2 === 0 ? 'transparent' : 'var(--qa-bg-elevated)',
                    }}
                  >
                    <td style={{ color: 'var(--qa-text-muted)', fontFamily: 'var(--qa-font-mono)' }}>
                      {rIdx + 1}
                    </td>
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        style={{
                          fontFamily: typeof cell === 'number' ? 'var(--qa-font-mono)' : 'inherit',
                          color: 'var(--qa-text-primary)',
                        }}
                      >
                        {cell === null || cell === undefined ? (
                          <span style={{ color: 'var(--qa-text-muted)', fontStyle: 'italic' }}>NULL</span>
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
        ) : execution && execution.success ? (
          <div
            style={{
              padding: '1.25rem',
              textAlign: 'center',
              backgroundColor: 'var(--qa-bg-elevated)',
              borderRadius: 'var(--qa-radius-sm)',
              border: '1px solid var(--qa-border)',
              fontSize: '13px',
              color: 'var(--qa-text-secondary)',
            }}
          >
            Query executed with <strong>0 rows</strong> returned.
          </div>
        ) : execution && !execution.success ? (
          <div
            style={{
              padding: '1rem',
              backgroundColor: 'var(--qa-error-bg)',
              border: '1px solid var(--qa-error-border)',
              borderRadius: 'var(--qa-radius-sm)',
              color: 'var(--qa-error)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, fontSize: '13px', marginBottom: '4px' }}>
              <XCircle size={15} />
              Execution Failed
            </div>
            <div className="qa-wrap-anywhere" style={{ fontSize: '12px', fontFamily: 'var(--qa-font-mono)' }}>
              {execution.error_message || execution.error_code || 'Execution error encountered in SQLite sandbox.'}
            </div>
          </div>
        ) : (
          <div style={{ padding: '1.25rem', textAlign: 'center', fontSize: '13px', color: 'var(--qa-text-muted)' }}>
            {validation.error_message || 'Execution skipped due to validation policy.'}
          </div>
        )}
      </div>
    </div>
  );
};

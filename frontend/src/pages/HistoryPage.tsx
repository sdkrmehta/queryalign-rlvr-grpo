import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Database,
  Download,
  History,
  Play,
  Search,
  Star,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { InferenceMode, QueryHistoryItem } from '../types';
import {
  clearHistory,
  deleteHistoryItem,
  getStoredHistory,
  toggleFavoriteHistoryItem,
} from '../services/storage';
import { SqlCodeTokens } from '../components/common/SqlCodeTokens';

interface HistoryPageProps {
  onLoadQueryIntoWorkspace: (question: string, databaseId: string, mode: InferenceMode) => void;
  onRefreshHistoryBadge: () => void;
}

export const HistoryPage: React.FC<HistoryPageProps> = ({
  onLoadQueryIntoWorkspace,
  onRefreshHistoryBadge,
}) => {
  const [historyItems, setHistoryItems] = useState<QueryHistoryItem[]>(() => getStoredHistory());
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDb, setSelectedDb] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const uniqueDatabases = useMemo(() => {
    const set = new Set<string>();
    historyItems.forEach(i => set.add(i.databaseId));
    return Array.from(set);
  }, [historyItems]);

  const filteredItems = useMemo(() => {
    return historyItems.filter(item => {
      if (onlyFavorites && !item.isFavorite) return false;
      if (selectedDb !== 'all' && item.databaseId !== selectedDb) return false;
      if (selectedStatus !== 'all' && item.status !== selectedStatus) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matchesQ = item.question.toLowerCase().includes(q);
        const matchesSql = item.sql ? item.sql.toLowerCase().includes(q) : false;
        if (!matchesQ && !matchesSql) return false;
      }
      return true;
    });
  }, [historyItems, onlyFavorites, selectedDb, selectedStatus, searchTerm]);

  const handleToggleFavorite = (id: string) => {
    const updated = toggleFavoriteHistoryItem(id);
    setHistoryItems(updated);
  };

  const handleDeleteItem = (id: string) => {
    const updated = deleteHistoryItem(id);
    setHistoryItems(updated);
    onRefreshHistoryBadge();
  };

  const handleConfirmClearAll = () => {
    clearHistory();
    setHistoryItems([]);
    setConfirmClearAll(false);
    onRefreshHistoryBadge();
  };

  const handleCopySql = (id: string, sql?: string) => {
    if (!sql) return;
    navigator.clipboard.writeText(sql);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleExportCsv = () => {
    if (filteredItems.length === 0) return;
    const header = ['Timestamp', 'Database', 'Mode', 'Status', 'Question', 'SQL', 'Rows', 'LatencyMs'];
    const rows = filteredItems.map(item => [
      new Date(item.timestamp).toISOString(),
      item.databaseId,
      item.mode,
      item.status,
      `"${item.question.replace(/"/g, '""')}"`,
      `"${(item.sql || '').replace(/"/g, '""')}"`,
      item.rowCount ?? '',
      item.latencyMs ?? '',
    ]);
    const csvContent = [header.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `queryalign_history_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="qa-page-container" style={{ maxWidth: '1200px' }}>
      {/* Page Hero */}
      <div className="qa-page-hero">
        <div style={{ minWidth: 0 }}>
          <h1 className="qa-page-title">Query History</h1>
          <p className="qa-page-subtitle qa-tabular">
            {historyItems.length} saved {historyItems.length === 1 ? 'execution' : 'executions'} stored locally in your browser.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredItems.length === 0}
            className="qa-btn-secondary"
          >
            <Download size={13.5} />
            <span>Export CSV</span>
          </button>

          {confirmClearAll ? (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <button
                type="button"
                onClick={handleConfirmClearAll}
                className="qa-btn-secondary"
                style={{
                  color: 'var(--qa-error)',
                  borderColor: 'var(--qa-error-border)',
                  backgroundColor: 'var(--qa-error-bg)',
                }}
              >
                <Trash2 size={13.5} />
                <span>Confirm Clear</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearAll(false)}
                className="qa-btn-ghost"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClearAll(true)}
              disabled={historyItems.length === 0}
              className="qa-btn-ghost"
              style={{ color: 'var(--qa-error)' }}
            >
              <Trash2 size={13.5} />
              <span>Clear All</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter Toolbar */}
      <div
        className="qa-surface"
        style={{
          padding: '12px 14px',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ position: 'relative', flex: '1 1 240px', minWidth: 0 }}>
          <Search
            size={14}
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
            aria-label="Search history questions or SQL"
            placeholder="Search questions or generated SQL..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="qa-input"
            style={{ padding: '6px 28px 6px 32px', height: '34px', fontSize: '12.5px' }}
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              aria-label="Clear search"
              style={{
                position: 'absolute',
                right: '7px',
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

        <select
          aria-label="Filter by database"
          value={selectedDb}
          onChange={e => setSelectedDb(e.target.value)}
          className="qa-select"
          style={{ flex: '1 1 135px', maxWidth: '190px', height: '34px', fontSize: '12.5px' }}
        >
          <option value="all">All Databases</option>
          {uniqueDatabases.map(db => (
            <option key={db} value={db}>
              {db}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by status"
          value={selectedStatus}
          onChange={e => setSelectedStatus(e.target.value)}
          className="qa-select"
          style={{ flex: '1 1 135px', maxWidth: '180px', height: '34px', fontSize: '12.5px' }}
        >
          <option value="all">All Statuses</option>
          <option value="success">Success</option>
          <option value="abstained">Abstained</option>
          <option value="format_error">Format Error</option>
          <option value="ast_rejected">AST Rejected</option>
          <option value="execution_error">Execution Error</option>
          <option value="truncated">Truncated</option>
        </select>

        <button
          type="button"
          onClick={() => setOnlyFavorites(!onlyFavorites)}
          aria-pressed={onlyFavorites}
          className="qa-btn-secondary"
          style={{
            height: '34px',
            fontSize: '12.5px',
            backgroundColor: onlyFavorites ? 'var(--qa-warning-bg)' : undefined,
            color: onlyFavorites ? 'var(--qa-warning)' : 'var(--qa-text-secondary)',
            borderColor: onlyFavorites ? 'var(--qa-warning-border)' : undefined,
          }}
        >
          <Star size={13.5} fill={onlyFavorites ? 'currentColor' : 'none'} />
          <span>Favorites</span>
        </button>
      </div>

      {/* History List */}
      {filteredItems.length === 0 ? (
        <div
          className="qa-surface"
          style={{
            padding: '3.25rem 1.5rem',
            textAlign: 'center',
            color: 'var(--qa-text-muted)',
          }}
        >
          <History size={34} style={{ margin: '0 auto 12px', opacity: 0.45 }} />
          <div style={{ fontSize: '15px', fontWeight: 600, color: 'var(--qa-text-primary)' }}>
            No matching query history
          </div>
          <p style={{ fontSize: '13px', marginTop: '4px' }}>
            {historyItems.length === 0
              ? 'Run questions in the Workspace to build a searchable execution log.'
              : 'Adjust or clear your active filters to view previous queries.'}
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {filteredItems.map(item => {
            const isSuccess = item.status === 'success';
            const isWarning = item.status === 'abstained' || item.status === 'truncated';
            const isCopied = copiedId === item.id;

            return (
              <article
                key={item.id}
                className="qa-surface"
                style={{
                  padding: '16px 18px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                }}
              >
                {/* Top Metadata + Actions */}
                <div className="qa-flex-between-wrap">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span
                      className={`qa-badge ${
                        isSuccess
                          ? 'qa-badge-success'
                          : isWarning
                          ? 'qa-badge-warning'
                          : 'qa-badge-error'
                      }`}
                    >
                      {isSuccess ? (
                        <CheckCircle2 size={11.5} />
                      ) : isWarning ? (
                        <AlertTriangle size={11.5} />
                      ) : (
                        <XCircle size={11.5} />
                      )}
                      <span>{item.status.replace(/_/g, ' ')}</span>
                    </span>

                    <span
                      className="qa-badge qa-badge-neutral"
                      style={{ fontFamily: 'var(--qa-font-mono)' }}
                    >
                      <Database size={11} />
                      <span>{item.databaseId}</span>
                    </span>

                    <span
                      className="qa-badge qa-badge-primary"
                      style={{ fontFamily: 'var(--qa-font-mono)' }}
                    >
                      {item.mode === 'majority8' ? 'Majority@8' : 'Greedy'}
                    </span>

                    <span
                      className="qa-tabular"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        fontSize: '11.5px',
                        color: 'var(--qa-text-muted)',
                      }}
                    >
                      <Clock size={11.5} />
                      <span>{new Date(item.timestamp).toLocaleString()}</span>
                    </span>

                    {item.rowCount !== undefined && (
                      <span
                        className="qa-tabular"
                        style={{
                          fontSize: '11.5px',
                          fontFamily: 'var(--qa-font-mono)',
                          color: 'var(--qa-text-muted)',
                        }}
                      >
                        · {item.rowCount} {item.rowCount === 1 ? 'row' : 'rows'}
                      </span>
                    )}

                    {item.latencyMs !== undefined && (
                      <span
                        className="qa-tabular"
                        style={{
                          fontSize: '11.5px',
                          fontFamily: 'var(--qa-font-mono)',
                          color: 'var(--qa-text-muted)',
                        }}
                      >
                        · {item.latencyMs.toFixed(0)} ms
                      </span>
                    )}
                  </div>

                  {/* Card Actions */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => handleToggleFavorite(item.id)}
                      className="qa-btn-ghost qa-touch-icon"
                      aria-label={item.isFavorite ? 'Remove favorite' : 'Mark as favorite'}
                      title={item.isFavorite ? 'Remove Favorite' : 'Mark as Favorite'}
                      style={{
                        padding: '6px',
                        color: item.isFavorite ? 'var(--qa-warning)' : 'var(--qa-text-muted)',
                      }}
                    >
                      <Star size={14.5} fill={item.isFavorite ? 'currentColor' : 'none'} />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopySql(item.id, item.sql)}
                      disabled={!item.sql}
                      className="qa-btn-ghost qa-touch-icon"
                      aria-label="Copy SQL"
                      title="Copy SQL to Clipboard"
                      style={{ padding: '6px' }}
                    >
                      {isCopied ? (
                        <Check size={14.5} color="var(--qa-success)" />
                      ) : (
                        <Copy size={14.5} />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onLoadQueryIntoWorkspace(item.question, item.databaseId, item.mode)
                      }
                      className="qa-btn-primary qa-touch-target"
                      style={{ padding: '5px 11px', fontSize: '11.5px' }}
                    >
                      <Play size={11.5} fill="currentColor" />
                      <span>Load in Workspace</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteItem(item.id)}
                      className="qa-btn-ghost qa-touch-icon"
                      aria-label="Delete history entry"
                      title="Delete from History"
                      style={{ padding: '6px', color: 'var(--qa-error)' }}
                    >
                      <Trash2 size={14.5} />
                    </button>
                  </div>
                </div>

                {/* Natural Language Question */}
                <div
                  className="qa-wrap-anywhere"
                  style={{
                    fontSize: '14.5px',
                    fontWeight: 600,
                    color: 'var(--qa-text-primary)',
                    lineHeight: 1.4,
                  }}
                >
                  {item.question}
                </div>

                {/* Syntax-Highlighted SQL Preview */}
                {item.sql && (
                  <pre className="qa-sql-code-block">
                    <code>
                      <SqlCodeTokens sql={item.sql} />
                    </code>
                  </pre>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};

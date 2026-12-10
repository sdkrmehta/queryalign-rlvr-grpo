import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Database,
  FileText,
  Key,
  Link2,
  Search,
  Table2,
  X,
} from 'lucide-react';
import { DatabaseMetadata } from '../types';

interface SchemaExplorerPageProps {
  databases: string[];
  selectedDatabase: string;
  setSelectedDatabase: (db: string) => void;
  metadata: DatabaseMetadata | null;
  schemaPromptText: string;
  onNavigateToWorkspaceWithQuery: (initialQuestion: string, databaseId: string) => void;
}

export const SchemaExplorerPage: React.FC<SchemaExplorerPageProps> = ({
  databases,
  selectedDatabase,
  setSelectedDatabase,
  metadata,
  schemaPromptText,
  onNavigateToWorkspaceWithQuery,
}) => {
  const [activeTab, setActiveTab] = useState<'tables' | 'prompt'>('tables');
  const [searchTerm, setSearchTerm] = useState('');
  const [expandedTables, setExpandedTables] = useState<Record<string, boolean>>({});
  const [highlightedTable, setHighlightedTable] = useState<string | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const tables = metadata?.tables || {};
  const tableEntries = Object.entries(tables);
  const foreignKeys = metadata?.foreign_keys || [];
  const totalColumns = tableEntries.reduce((acc, [, t]) => acc + (t.columns?.length || 0), 0);

  const toggleTable = (name: string) => {
    setExpandedTables(prev => ({ ...prev, [name]: !(prev[name] ?? true) }));
  };

  const expandAll = () => {
    const all: Record<string, boolean> = {};
    tableEntries.forEach(([name]) => (all[name] = true));
    setExpandedTables(all);
  };

  const collapseAll = () => {
    const collapsed: Record<string, boolean> = {};
    tableEntries.forEach(([name]) => (collapsed[name] = false));
    setExpandedTables(collapsed);
  };

  const focusTable = (tableName: string) => {
    setExpandedTables(prev => ({ ...prev, [tableName]: true }));
    setHighlightedTable(tableName);
    const el = document.getElementById(`qa-schema-table-${tableName}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => setHighlightedTable(prev => (prev === tableName ? null : prev)), 1600);
  };

  const handleCopyPrompt = () => {
    if (!schemaPromptText) return;
    navigator.clipboard.writeText(schemaPromptText);
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 1800);
  };

  const filteredTables = tableEntries.filter(([name, data]) => {
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    if (name.toLowerCase().includes(q)) return true;
    return data.columns.some(
      col => col.name.toLowerCase().includes(q) || col.type.toLowerCase().includes(q)
    );
  });

  return (
    <div className="qa-page-container" style={{ maxWidth: '1280px' }}>
      {/* Page Hero */}
      <div className="qa-page-hero">
        <div style={{ minWidth: 0 }}>
          <h1 className="qa-page-title">Schema Explorer</h1>
          <p className="qa-page-subtitle qa-tabular">
            {tableEntries.length} {tableEntries.length === 1 ? 'table' : 'tables'} ·{' '}
            {totalColumns} columns · {foreignKeys.length} foreign keys
          </p>
        </div>

        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            backgroundColor: 'var(--qa-bg-card)',
            border: '1px solid var(--qa-border)',
            borderRadius: 'var(--qa-radius-sm)',
            padding: '6px 10px',
            boxShadow: 'var(--qa-shadow-xs)',
          }}
        >
          <Database size={14} color="var(--qa-accent-ink)" style={{ flexShrink: 0 }} />
          <select
            aria-label="Select database schema"
            value={selectedDatabase}
            onChange={e => setSelectedDatabase(e.target.value)}
            style={{
              border: 'none',
              background: 'transparent',
              boxShadow: 'none',
              fontFamily: 'var(--qa-font-mono)',
              fontSize: '12.5px',
              fontWeight: 600,
              color: 'var(--qa-text-primary)',
              cursor: 'pointer',
              padding: '0 4px',
            }}
          >
            {databases.map(db => (
              <option key={db} value={db} style={{ backgroundColor: 'var(--qa-bg-card)' }}>
                {db}.sqlite
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Controls Bar: Segmented View + Filter */}
      <div className="qa-flex-between-wrap">
        <div className="qa-segmented" role="tablist" aria-label="Schema inspection mode">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'tables'}
            onClick={() => setActiveTab('tables')}
            className={`qa-segmented-btn ${activeTab === 'tables' ? 'is-active' : ''}`}
          >
            <Code2 size={13.5} />
            <span>Tables ({tableEntries.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'prompt'}
            onClick={() => setActiveTab('prompt')}
            className={`qa-segmented-btn ${activeTab === 'prompt' ? 'is-active' : ''}`}
          >
            <FileText size={13.5} />
            <span>M-Schema Prompt</span>
          </button>
        </div>

        {activeTab === 'tables' && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '8px',
              flex: '1 1 280px',
              justifyContent: 'flex-end',
              minWidth: 0,
            }}
          >
            <div style={{ position: 'relative', flex: '1 1 200px', maxWidth: '300px', minWidth: 0 }}>
              <Search
                size={13.5}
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
                aria-label="Filter tables or columns"
                placeholder="Filter tables or columns..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="qa-input"
                style={{ padding: '6px 28px 6px 30px', height: '34px', fontSize: '12.5px' }}
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  aria-label="Clear filter"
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

            <button
              type="button"
              onClick={expandAll}
              className="qa-btn-secondary"
              style={{ fontSize: '12px', padding: '6px 10px', height: '34px' }}
            >
              Expand All
            </button>
            <button
              type="button"
              onClick={collapseAll}
              className="qa-btn-secondary"
              style={{ fontSize: '12px', padding: '6px 10px', height: '34px' }}
            >
              Collapse All
            </button>
          </div>
        )}
      </div>

      {/* Foreign Key Relations Strip */}
      {activeTab === 'tables' && foreignKeys.length > 0 && (
        <div
          className="qa-surface"
          style={{
            padding: '12px 16px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <span
            style={{
              fontSize: '11px',
              fontWeight: 600,
              color: 'var(--qa-text-muted)',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              marginRight: '4px',
            }}
          >
            Foreign Keys
          </span>
          {foreignKeys.map((fk, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => focusTable(fk.to_table)}
              title={`Jump to ${fk.to_table}`}
              className="qa-btn-secondary qa-wrap-anywhere"
              style={{
                padding: '4px 10px',
                fontSize: '11.5px',
                fontFamily: 'var(--qa-font-mono)',
                borderRadius: 'var(--qa-radius-full)',
              }}
            >
              <Link2 size={11.5} color="var(--qa-accent-ink)" style={{ flexShrink: 0 }} />
              <span style={{ color: 'var(--qa-accent-ink)', fontWeight: 600 }}>
                {fk.from_table}.{fk.from_column}
              </span>
              <span style={{ color: 'var(--qa-text-muted)' }}>&rarr;</span>
              <span>
                {fk.to_table}.{fk.to_column}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Tables List */}
      {activeTab === 'tables' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {filteredTables.length === 0 ? (
            <div
              className="qa-surface"
              style={{
                padding: '2.5rem 1rem',
                textAlign: 'center',
                color: 'var(--qa-text-muted)',
                fontSize: '13px',
              }}
            >
              {tableEntries.length === 0
                ? 'Connect to the FastAPI backend in Settings to load schema metadata.'
                : `No tables or columns match "${searchTerm}".`}
            </div>
          ) : (
            filteredTables.map(([tableName, tableData]) => {
              const isExpanded = expandedTables[tableName] ?? true;
              const isHighlighted = highlightedTable === tableName;

              return (
                <section
                  id={`qa-schema-table-${tableName}`}
                  key={tableName}
                  className="qa-surface"
                  style={{
                    overflow: 'hidden',
                    borderColor: isHighlighted ? 'var(--qa-accent)' : undefined,
                    boxShadow: isHighlighted
                      ? '0 0 0 2px var(--qa-accent-subtle), var(--qa-shadow-md)'
                      : undefined,
                  }}
                >
                  {/* Table Header */}
                  <div
                    className="qa-flex-between-wrap"
                    style={{
                      padding: '10px 16px',
                      backgroundColor: 'var(--qa-bg-elevated)',
                      borderBottom: isExpanded ? '1px solid var(--qa-border)' : 'none',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => toggleTable(tableName)}
                      aria-expanded={isExpanded}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '8px',
                        padding: '2px 0',
                      }}
                    >
                      {isExpanded ? (
                        <ChevronDown size={15} color="var(--qa-text-muted)" />
                      ) : (
                        <ChevronRight size={15} color="var(--qa-text-muted)" />
                      )}
                      <Table2 size={15} color="var(--qa-accent-ink)" />
                      <span
                        style={{
                          fontFamily: 'var(--qa-font-mono)',
                          fontWeight: 700,
                          fontSize: '14px',
                          color: 'var(--qa-text-primary)',
                        }}
                      >
                        {tableName}
                      </span>
                      <span className="qa-badge qa-badge-neutral qa-tabular">
                        {tableData.columns.length}{' '}
                        {tableData.columns.length === 1 ? 'column' : 'columns'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onNavigateToWorkspaceWithQuery(
                          `List all records from ${tableName}`,
                          selectedDatabase
                        )
                      }
                      className="qa-btn-secondary"
                      style={{ fontSize: '11.5px', padding: '5px 10px' }}
                    >
                      <span>Query Table</span>
                      <ArrowRight size={12.5} />
                    </button>
                  </div>

                  {/* Table Columns */}
                  {isExpanded && (
                    <div className="qa-table-wrap">
                      <table className="qa-table" style={{ minWidth: '540px' }}>
                        <thead>
                          <tr>
                            <th style={{ width: '210px' }}>Column</th>
                            <th style={{ width: '120px' }}>Type</th>
                            <th style={{ width: '170px' }}>Constraint</th>
                            <th>Sample Values</th>
                          </tr>
                        </thead>
                        <tbody>
                          {tableData.columns.map(col => {
                            const isPk = col.is_pk;
                            const fk = foreignKeys.find(
                              f => f.from_table === tableName && f.from_column === col.name
                            );

                            return (
                              <tr key={col.name}>
                                <td
                                  style={{
                                    fontWeight: 600,
                                    fontFamily: 'var(--qa-font-mono)',
                                    fontSize: '12.5px',
                                  }}
                                >
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                                    {isPk && <Key size={12} color="var(--qa-warning)" />}
                                    {fk && <Link2 size={12} color="var(--qa-accent-ink)" />}
                                    <span>{col.name}</span>
                                  </div>
                                </td>
                                <td>
                                  <span
                                    style={{
                                      fontSize: '11.5px',
                                      fontFamily: 'var(--qa-font-mono)',
                                      color: 'var(--qa-text-secondary)',
                                      backgroundColor: 'var(--qa-bg-elevated)',
                                      padding: '2px 7px',
                                      borderRadius: '4px',
                                      border: '1px solid var(--qa-border-subtle)',
                                    }}
                                  >
                                    {col.type || 'TEXT'}
                                  </span>
                                </td>
                                <td>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                                    {isPk && <span className="qa-badge qa-badge-warning">PK</span>}
                                    {fk && (
                                      <span
                                        className="qa-badge qa-badge-primary"
                                        style={{ fontFamily: 'var(--qa-font-mono)' }}
                                      >
                                        &rarr; {fk.to_table}.{fk.to_column}
                                      </span>
                                    )}
                                    {!isPk && !fk && (
                                      <span style={{ color: 'var(--qa-text-muted)', fontSize: '12px' }}>
                                        —
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td>
                                  {col.samples && col.samples.length > 0 ? (
                                    <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                                      {col.samples.slice(0, 3).map((s, idx) => (
                                        <span
                                          key={idx}
                                          style={{
                                            fontSize: '11.5px',
                                            fontFamily: 'var(--qa-font-mono)',
                                            color: 'var(--qa-text-secondary)',
                                            backgroundColor: 'var(--qa-bg-code)',
                                            padding: '2px 7px',
                                            borderRadius: '5px',
                                            border: '1px solid var(--qa-border-subtle)',
                                          }}
                                        >
                                          {s}
                                        </span>
                                      ))}
                                    </div>
                                  ) : (
                                    <span style={{ color: 'var(--qa-text-muted)', fontSize: '12px' }}>
                                      —
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              );
            })
          )}
        </div>
      )}

      {/* Raw M-Schema Prompt View */}
      {activeTab === 'prompt' && (
        <section className="qa-surface" style={{ overflow: 'hidden' }}>
          <div
            className="qa-flex-between-wrap"
            style={{
              padding: '12px 16px',
              backgroundColor: 'var(--qa-bg-elevated)',
              borderBottom: '1px solid var(--qa-border)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <FileText size={15} color="var(--qa-accent-ink)" />
              <span style={{ fontSize: '13.5px', fontWeight: 600 }}>
                Serialized M-Schema Prompt ({selectedDatabase})
              </span>
              {schemaPromptText && (
                <span className="qa-badge qa-badge-neutral qa-tabular">
                  {schemaPromptText.length.toLocaleString()} chars
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={handleCopyPrompt}
              disabled={!schemaPromptText}
              className="qa-btn-secondary"
              style={{ fontSize: '12px', padding: '5px 11px' }}
            >
              {copiedPrompt ? (
                <>
                  <Check size={13} color="var(--qa-success)" />
                  <span style={{ color: 'var(--qa-success)' }}>Copied</span>
                </>
              ) : (
                <>
                  <Copy size={13} />
                  <span>Copy M-Schema</span>
                </>
              )}
            </button>
          </div>

          <pre
            className="qa-sql-code-block"
            style={{
              border: 'none',
              borderRadius: 0,
              padding: '16px 18px',
              color: 'var(--qa-text-secondary)',
              maxHeight: '580px',
              overflowY: 'auto',
            }}
          >
            {schemaPromptText ||
              'Connect to the FastAPI backend in Settings to load M-Schema prompt text.'}
          </pre>
        </section>
      )}
    </div>
  );
};

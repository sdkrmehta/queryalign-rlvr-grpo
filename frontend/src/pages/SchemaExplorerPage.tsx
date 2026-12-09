import React, { useState } from 'react';
import {
  Database,
  Search,
  Code2,
  FileText,
  Key,
  Link2,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Copy,
  Check,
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
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const tables = metadata?.tables || {};
  const tableEntries = Object.entries(tables);
  const foreignKeys = metadata?.foreign_keys || [];
  const totalColumns = tableEntries.reduce((acc, [, t]) => acc + (t.columns?.length || 0), 0);

  const toggleTable = (name: string) => {
    setExpandedTables(prev => ({ ...prev, [name]: !prev[name] }));
  };

  const expandAll = () => {
    const all: Record<string, boolean> = {};
    tableEntries.forEach(([name]) => (all[name] = true));
    setExpandedTables(all);
  };

  const collapseAll = () => {
    setExpandedTables({});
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
    return data.columns.some(col => col.name.toLowerCase().includes(q) || col.type.toLowerCase().includes(q));
  });

  return (
    <div className="qa-page-container" style={{ maxWidth: '1280px' }}>
      {/* Compact Header & Database Selector */}
      <div className="qa-section-card" style={{ display: 'flex', flexDirection: 'column', gap: '10px', padding: '1.1rem 1.25rem' }}>
        <div className="qa-flex-between-wrap" style={{ gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: '1 1 240px' }}>
            <Database size={20} color="var(--qa-accent)" style={{ flexShrink: 0 }} />
            <div style={{ minWidth: 0 }}>
              <h1 style={{ fontSize: '18px', fontWeight: 800 }}>Schema Explorer</h1>
              <div style={{ fontSize: '12px', color: 'var(--qa-text-muted)', marginTop: '2px' }}>
                {tableEntries.length} tables · {totalColumns} columns · {foreignKeys.length} foreign keys
              </div>
            </div>
          </div>

          <div className="qa-composer-control" style={{ display: 'flex', alignItems: 'center', gap: '8px', maxWidth: '100%' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--qa-text-muted)', whiteSpace: 'nowrap' }}>Database</span>
            <select
              value={selectedDatabase}
              onChange={e => setSelectedDatabase(e.target.value)}
              className="qa-select"
              style={{ flex: '1 1 180px', minWidth: '150px', maxWidth: '240px', height: '36px' }}
            >
              {databases.map(db => (
                <option key={db} value={db}>
                  {db}.sqlite
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Tabs & Table Filter Toolbar */}
      <div className="qa-flex-between-wrap">
        <div
          className="qa-tabs-scroll"
          style={{
            backgroundColor: 'var(--qa-bg-elevated)',
            padding: '4px',
            borderRadius: 'var(--qa-radius-sm)',
            border: '1px solid var(--qa-border)',
            gap: '4px',
          }}
        >
          <button
            type="button"
            onClick={() => setActiveTab('tables')}
            className="qa-btn-ghost qa-tab-pill qa-touch-target"
            style={{
              padding: '6px 14px',
              fontSize: '12px',
              backgroundColor: activeTab === 'tables' ? 'var(--qa-bg-card)' : 'transparent',
              color: activeTab === 'tables' ? 'var(--qa-accent)' : 'var(--qa-text-muted)',
              boxShadow: activeTab === 'tables' ? 'var(--qa-shadow-sm)' : 'none',
            }}
          >
            <Code2 size={14} />
            <span>Tables ({tableEntries.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('prompt')}
            className="qa-btn-ghost qa-tab-pill qa-touch-target"
            style={{
              padding: '6px 14px',
              fontSize: '12px',
              backgroundColor: activeTab === 'prompt' ? 'var(--qa-bg-card)' : 'transparent',
              color: activeTab === 'prompt' ? 'var(--qa-accent)' : 'var(--qa-text-muted)',
              boxShadow: activeTab === 'prompt' ? 'var(--qa-shadow-sm)' : 'none',
            }}
          >
            <FileText size={14} />
            <span>M-Schema</span>
          </button>
        </div>

        {activeTab === 'tables' && (
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px', flex: '1 1 260px', minWidth: 0, maxWidth: '100%' }}>
            <div style={{ position: 'relative', flex: '1 1 180px', minWidth: 0 }}>
              <Search
                size={13}
                style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--qa-text-muted)' }}
              />
              <input
                type="text"
                placeholder="Filter tables or columns..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="qa-input"
                style={{ paddingLeft: '30px', height: '32px', fontSize: '12px' }}
              />
            </div>
            <button type="button" onClick={expandAll} className="qa-btn-ghost qa-touch-target" style={{ fontSize: '11px', padding: '4px 8px' }}>
              Expand All
            </button>
            <button type="button" onClick={collapseAll} className="qa-btn-ghost qa-touch-target" style={{ fontSize: '11px', padding: '4px 8px' }}>
              Collapse All
            </button>
          </div>
        )}
      </div>

      {/* Foreign Key Overview (when available in Tables view) */}
      {activeTab === 'tables' && foreignKeys.length > 0 && (
        <div
          style={{
            backgroundColor: 'var(--qa-bg-elevated)',
            padding: '10px 12px',
            borderRadius: 'var(--qa-radius-sm)',
            border: '1px solid var(--qa-border)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--qa-text-muted)', textTransform: 'uppercase' }}>
            Relations:
          </span>
          {foreignKeys.map((fk, idx) => (
            <span
              key={idx}
              className="qa-wrap-anywhere"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                backgroundColor: 'var(--qa-bg-card)',
                border: '1px solid var(--qa-border)',
                borderRadius: 'var(--qa-radius-sm)',
                padding: '3px 8px',
                fontSize: '11px',
                fontFamily: 'var(--qa-font-mono)',
                color: 'var(--qa-text-secondary)',
              }}
            >
              <Link2 size={11} color="var(--qa-accent)" style={{ flexShrink: 0 }} />
              <strong style={{ color: 'var(--qa-accent)' }}>
                {fk.from_table}.{fk.from_column}
              </strong>
              &rarr; {fk.to_table}.{fk.to_column}
            </span>
          ))}
        </div>
      )}

      {/* Tables List */}
      {activeTab === 'tables' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {filteredTables.length === 0 ? (
            <div
              style={{
                padding: '2rem',
                textAlign: 'center',
                backgroundColor: 'var(--qa-bg-card)',
                border: '1px solid var(--qa-border)',
                borderRadius: 'var(--qa-radius-md)',
                color: 'var(--qa-text-muted)',
                fontSize: '13px',
              }}
            >
              {tableEntries.length === 0
                ? 'Connect to backend in Settings to load schema metadata.'
                : `No tables or columns match "${searchTerm}".`}
            </div>
          ) : (
            filteredTables.map(([tableName, tableData]) => {
              const isExpanded = expandedTables[tableName] ?? true;

              return (
                <div
                  key={tableName}
                  style={{
                    backgroundColor: 'var(--qa-bg-card)',
                    border: '1px solid var(--qa-border)',
                    borderRadius: 'var(--qa-radius-md)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    onClick={() => toggleTable(tableName)}
                    className="qa-flex-between-wrap"
                    style={{
                      padding: '10px 14px',
                      backgroundColor: 'var(--qa-bg-elevated)',
                      borderBottom: isExpanded ? '1px solid var(--qa-border)' : 'none',
                      cursor: 'pointer',
                      userSelect: 'none',
                      gap: '8px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flexWrap: 'wrap' }}>
                      {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                      <span style={{ fontWeight: 700, fontSize: '14px', color: 'var(--qa-text-primary)' }}>
                        {tableName}
                      </span>
                      <span
                        style={{
                          fontSize: '11px',
                          fontFamily: 'var(--qa-font-mono)',
                          color: 'var(--qa-text-muted)',
                        }}
                      >
                        {tableData.columns.length} cols
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={e => {
                        e.stopPropagation();
                        onNavigateToWorkspaceWithQuery(`List all ${tableName}`, selectedDatabase);
                      }}
                      className="qa-btn-ghost qa-touch-target"
                      style={{ fontSize: '11px', gap: '4px', padding: '3px 8px' }}
                      title="Open query in Workspace"
                    >
                      <span>Query Table</span>
                      <ArrowRight size={12} />
                    </button>
                  </div>

                  {isExpanded && (
                    <div style={{ padding: '12px 16px', minWidth: 0 }}>
                      <div className="qa-table-wrap">
                        <table className="qa-table" style={{ minWidth: '520px' }}>
                          <thead>
                            <tr>
                              <th style={{ width: '200px' }}>Column</th>
                              <th style={{ width: '110px' }}>Type</th>
                              <th style={{ width: '150px' }}>Key</th>
                              <th>Samples</th>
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
                                  <td style={{ fontWeight: 600, fontFamily: 'var(--qa-font-mono)', fontSize: '12px' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                      {isPk && <Key size={12} color="#EAB308" />}
                                      {fk && <Link2 size={12} color="var(--qa-accent)" />}
                                      <span>{col.name}</span>
                                    </div>
                                  </td>
                                  <td style={{ fontSize: '11px', fontFamily: 'var(--qa-font-mono)', color: 'var(--qa-text-muted)' }}>
                                    {col.type || 'TEXT'}
                                  </td>
                                  <td>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                                      {isPk && (
                                        <span
                                          style={{
                                            fontSize: '10px',
                                            fontWeight: 700,
                                            padding: '1px 6px',
                                            borderRadius: '3px',
                                            backgroundColor: 'rgba(234, 179, 8, 0.15)',
                                            color: '#EAB308',
                                            border: '1px solid rgba(234, 179, 8, 0.3)',
                                          }}
                                        >
                                          PK
                                        </span>
                                      )}
                                      {fk && (
                                        <span
                                          style={{
                                            fontSize: '10px',
                                            fontFamily: 'var(--qa-font-mono)',
                                            padding: '1px 6px',
                                            borderRadius: '3px',
                                            backgroundColor: 'var(--qa-accent-subtle)',
                                            color: 'var(--qa-accent)',
                                            border: '1px solid rgba(129, 150, 255, 0.25)',
                                          }}
                                        >
                                          &rarr; {fk.to_table}.{fk.to_column}
                                        </span>
                                      )}
                                      {!isPk && !fk && (
                                        <span style={{ color: 'var(--qa-text-muted)', fontSize: '11px' }}>-</span>
                                      )}
                                    </div>
                                  </td>
                                  <td>
                                    {col.samples && col.samples.length > 0 ? (
                                      <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                                        {col.samples.slice(0, 3).map((s, idx) => (
                                          <span
                                            key={idx}
                                            style={{
                                              fontSize: '11px',
                                              fontFamily: 'var(--qa-font-mono)',
                                              color: 'var(--qa-text-secondary)',
                                              backgroundColor: 'var(--qa-bg-primary)',
                                              padding: '1px 6px',
                                              borderRadius: '3px',
                                              border: '1px solid var(--qa-border)',
                                            }}
                                          >
                                            {s}
                                          </span>
                                        ))}
                                      </div>
                                    ) : (
                                      <span style={{ color: 'var(--qa-text-muted)', fontSize: '11px' }}>-</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Raw Prompt M-Schema View */}
      {activeTab === 'prompt' && (
        <div className="qa-section-card" style={{ padding: '1.25rem' }}>
          <div className="qa-flex-between-wrap" style={{ marginBottom: '10px' }}>
            <h3 style={{ fontSize: '14px', fontWeight: 700 }}>Prompt M-Schema ({selectedDatabase})</h3>
            <button
              type="button"
              onClick={handleCopyPrompt}
              disabled={!schemaPromptText}
              className="qa-btn-ghost qa-touch-target"
              style={{ fontSize: '12px', padding: '4px 10px' }}
            >
              {copiedPrompt ? <Check size={13} color="var(--qa-success)" /> : <Copy size={13} />}
              <span>{copiedPrompt ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          <pre
            style={{
              margin: 0,
              padding: '1rem',
              backgroundColor: 'var(--qa-bg-primary)',
              border: '1px solid var(--qa-border)',
              borderRadius: 'var(--qa-radius-sm)',
              fontSize: '12px',
              fontFamily: 'var(--qa-font-mono)',
              color: 'var(--qa-text-secondary)',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              lineHeight: 1.5,
              maxHeight: '560px',
              overflowY: 'auto',
            }}
          >
            {schemaPromptText || 'Connect to backend in Settings to load M-Schema prompt text.'}
          </pre>
        </div>
      )}
    </div>
  );
};

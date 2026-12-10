import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Key, Link2, Plus, Search, Table2, X } from 'lucide-react';
import { BackendConnectionStatus, DatabaseMetadata } from '../../types';

interface SchemaTreeProps {
  metadata: DatabaseMetadata | null;
  databaseId: string;
  connectionStatus?: BackendConnectionStatus;
  onOpenSettings?: () => void;
  onInsertTerm?: (term: string) => void;
}

export const SchemaTree: React.FC<SchemaTreeProps> = ({
  metadata,
  databaseId,
  connectionStatus,
  onOpenSettings,
  onInsertTerm,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [expandedTables, setExpandedTables] = useState<Record<string, boolean>>({});

  if (!metadata || !metadata.tables) {
    return (
      <div
        style={{
          padding: '1.75rem 1rem',
          textAlign: 'center',
          color: 'var(--qa-text-muted)',
          fontSize: '12.5px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '10px',
        }}
      >
        <div>
          {connectionStatus === 'auth_required'
            ? `API Auth Token required to inspect schema for `
            : `Connect to the backend in Settings to load schema metadata for `}
          <code style={{ color: 'var(--qa-text-secondary)' }}>{databaseId}</code>.
        </div>
        {onOpenSettings && (
          <button
            type="button"
            onClick={onOpenSettings}
            className="qa-btn-secondary"
            style={{ fontSize: '12px', padding: '5px 12px' }}
          >
            {connectionStatus === 'auth_required' ? 'Enter API Token' : 'Open Settings'}
          </button>
        )}
      </div>
    );
  }

  const tableEntries = Object.entries(metadata.tables);
  const foreignKeys = metadata.foreign_keys || [];

  const toggleTable = (tName: string) => {
    setExpandedTables(prev => ({ ...prev, [tName]: !(prev[tName] ?? true) }));
  };

  const filteredTables = tableEntries.filter(([tName, tData]) => {
    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase();
    if (tName.toLowerCase().includes(term)) return true;
    return tData.columns.some(c => c.name.toLowerCase().includes(term));
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', minWidth: 0 }}>
      {/* Instant Search */}
      <div style={{ position: 'relative' }}>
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
          aria-label="Filter tables and columns"
          placeholder="Filter tables or columns..."
          value={searchTerm}
          onChange={e => setSearchTerm(e.target.value)}
          className="qa-input"
          style={{
            padding: '6px 28px 6px 30px',
            fontSize: '12px',
            height: '34px',
          }}
        />
        {searchTerm && (
          <button
            type="button"
            onClick={() => setSearchTerm('')}
            aria-label="Clear schema filter"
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

      {/* Tables */}
      {filteredTables.length === 0 ? (
        <div
          style={{
            padding: '1.5rem 0.75rem',
            textAlign: 'center',
            color: 'var(--qa-text-muted)',
            fontSize: '12px',
          }}
        >
          {tableEntries.length === 0
            ? `No tables found in ${databaseId}.`
            : `No tables match “${searchTerm}”.`}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {filteredTables.map(([tName, tData]) => {
            const isExpanded = expandedTables[tName] ?? true;
            const pks = new Set(tData.primary_keys.map(k => String(k).toLowerCase()));
            const tableFks = foreignKeys.filter(
              fk => fk.from_table.toLowerCase() === tName.toLowerCase()
            );

            return (
              <div
                key={tName}
                style={{
                  border: '1px solid var(--qa-border)',
                  borderRadius: 'var(--qa-radius-md)',
                  backgroundColor: 'var(--qa-bg-subtle)',
                  overflow: 'hidden',
                }}
              >
                <button
                  type="button"
                  onClick={() => toggleTable(tName)}
                  aria-expanded={isExpanded}
                  style={{
                    width: '100%',
                    justifyContent: 'space-between',
                    padding: '8px 11px',
                    backgroundColor: 'var(--qa-bg-elevated)',
                    borderBottom: isExpanded ? '1px solid var(--qa-border-subtle)' : 'none',
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '7px', minWidth: 0 }}>
                    {isExpanded ? (
                      <ChevronDown size={13.5} color="var(--qa-text-muted)" />
                    ) : (
                      <ChevronRight size={13.5} color="var(--qa-text-muted)" />
                    )}
                    <Table2 size={13.5} color="var(--qa-accent-ink)" />
                    <span
                      style={{
                        fontFamily: 'var(--qa-font-mono)',
                        fontWeight: 600,
                        fontSize: '12.5px',
                        color: 'var(--qa-text-primary)',
                      }}
                    >
                      {tName}
                    </span>
                  </span>
                  <span
                    className="qa-tabular"
                    style={{
                      fontSize: '11px',
                      fontFamily: 'var(--qa-font-mono)',
                      color: 'var(--qa-text-muted)',
                    }}
                  >
                    {tData.columns.length}
                  </span>
                </button>

                {isExpanded && (
                  <div style={{ padding: '4px 6px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    {tData.columns.map(c => {
                      const isPk = pks.has(c.name.toLowerCase()) || c.is_pk;
                      const fkObj = tableFks.find(
                        fk => fk.from_column.toLowerCase() === c.name.toLowerCase()
                      );

                      return (
                        <button
                          key={c.name}
                          type="button"
                          onClick={() => onInsertTerm?.(c.name)}
                          title={
                            onInsertTerm ? `Insert "${c.name}" into question` : c.name
                          }
                          className="qa-btn-ghost"
                          style={{
                            width: '100%',
                            justifyContent: 'space-between',
                            padding: '5px 7px',
                            borderRadius: '6px',
                            fontSize: '12px',
                            textAlign: 'left',
                            gap: '8px',
                          }}
                        >
                          <span
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '6px',
                              minWidth: 0,
                              flex: 1,
                            }}
                          >
                            {onInsertTerm && (
                              <Plus
                                size={11}
                                color="var(--qa-text-muted)"
                                style={{ flexShrink: 0, opacity: 0.7 }}
                              />
                            )}
                            <span
                              className="qa-wrap-anywhere"
                              style={{
                                fontFamily: 'var(--qa-font-mono)',
                                fontWeight: 500,
                                color: 'var(--qa-text-primary)',
                              }}
                            >
                              {c.name}
                            </span>
                          </span>

                          <span
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px',
                              flexShrink: 0,
                            }}
                          >
                            {isPk && (
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '2px',
                                  fontSize: '9.5px',
                                  fontWeight: 700,
                                  padding: '1px 5px',
                                  borderRadius: '4px',
                                  backgroundColor: 'var(--qa-warning-bg)',
                                  color: 'var(--qa-warning)',
                                  border: '1px solid var(--qa-warning-border)',
                                }}
                              >
                                <Key size={9} />
                                PK
                              </span>
                            )}
                            {fkObj && (
                              <span
                                title={`Foreign key to ${fkObj.to_table}.${fkObj.to_column}`}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '2px',
                                  fontSize: '9.5px',
                                  fontWeight: 600,
                                  padding: '1px 5px',
                                  borderRadius: '4px',
                                  backgroundColor: 'var(--qa-accent-subtle)',
                                  color: 'var(--qa-accent-ink)',
                                  border: '1px solid var(--qa-accent-border)',
                                }}
                              >
                                <Link2 size={9} />
                                {fkObj.to_table}
                              </span>
                            )}
                            <span
                              style={{
                                fontSize: '10.5px',
                                fontFamily: 'var(--qa-font-mono)',
                                color: 'var(--qa-text-muted)',
                              }}
                            >
                              {c.type || 'TEXT'}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

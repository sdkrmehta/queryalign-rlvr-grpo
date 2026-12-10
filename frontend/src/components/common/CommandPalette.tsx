import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Cpu,
  Database,
  History,
  Layers,
  Search,
  Settings,
  Sparkles,
  Terminal,
  Zap,
} from 'lucide-react';
import { ActivePage, InferenceMode, ModelChoice } from '../../types';
import { SAMPLE_QUESTIONS } from '../../data/sampleQuestions';

interface CommandItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: React.ReactNode;
  active?: boolean;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  activePage: ActivePage;
  setActivePage: (p: ActivePage) => void;
  databases: string[];
  selectedDatabase: string;
  setSelectedDatabase: (db: string) => void;
  mode: InferenceMode;
  setMode: (m: InferenceMode) => void;
  modelChoice: ModelChoice;
  setModelChoice: (c: ModelChoice) => void;
  onSelectSampleQuestion: (q: string) => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  activePage,
  setActivePage,
  databases,
  selectedDatabase,
  setSelectedDatabase,
  mode,
  setMode,
  modelChoice,
  setModelChoice,
  onSelectSampleQuestion,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const list: CommandItem[] = [
      {
        id: 'nav-workspace',
        group: 'Navigation',
        label: 'Go to Workspace',
        hint: 'SQL & Results',
        icon: <Sparkles size={15} />,
        active: activePage === 'workspace',
        onSelect: () => setActivePage('workspace'),
      },
      {
        id: 'nav-schema',
        group: 'Navigation',
        label: 'Go to Schema Explorer',
        hint: 'Tables & M-Schema',
        icon: <Database size={15} />,
        active: activePage === 'schema-explorer',
        onSelect: () => setActivePage('schema-explorer'),
      },
      {
        id: 'nav-history',
        group: 'Navigation',
        label: 'Go to Query History',
        hint: 'Saved & Favorites',
        icon: <History size={15} />,
        active: activePage === 'history',
        onSelect: () => setActivePage('history'),
      },
      {
        id: 'nav-benchmarks',
        group: 'Navigation',
        label: 'Go to Benchmarks',
        hint: 'Spider 1.0 Telemetry',
        icon: <BarChart3 size={15} />,
        active: activePage === 'benchmarks',
        onSelect: () => setActivePage('benchmarks'),
      },
      {
        id: 'nav-settings',
        group: 'Navigation',
        label: 'Go to Settings',
        hint: 'API & Preferences',
        icon: <Settings size={15} />,
        active: activePage === 'settings',
        onSelect: () => setActivePage('settings'),
      },
      {
        id: 'mode-greedy',
        group: 'Inference Mode',
        label: 'Use Greedy Pass@1 Decoding',
        hint: 'Fast single candidate',
        icon: <Zap size={15} />,
        active: mode === 'greedy',
        onSelect: () => setMode('greedy'),
      },
      {
        id: 'mode-majority8',
        group: 'Inference Mode',
        label: 'Use Majority@8 Consensus Voting',
        hint: '8-sample verification',
        icon: <Cpu size={15} />,
        active: mode === 'majority8',
        onSelect: () => setMode('majority8'),
      },
      {
        id: 'model-grpo',
        group: 'Model Variant',
        label: 'Switch Model: SFT + GRPO (RLVR)',
        hint: 'Aligned policy',
        icon: <Layers size={15} />,
        active: modelChoice === 'SFT + GRPO (RLVR)',
        onSelect: () => setModelChoice('SFT + GRPO (RLVR)'),
      },
      {
        id: 'model-sft',
        group: 'Model Variant',
        label: 'Switch Model: QLoRA SFT Baseline',
        hint: 'Supervised baseline',
        icon: <Layers size={15} />,
        active: modelChoice === 'QLoRA SFT Baseline',
        onSelect: () => setModelChoice('QLoRA SFT Baseline'),
      },
      {
        id: 'model-zs',
        group: 'Model Variant',
        label: 'Switch Model: Qwen2.5-Coder-1.5B (Zero-Shot)',
        hint: 'Base instruct model',
        icon: <Layers size={15} />,
        active: modelChoice === 'Qwen2.5-Coder-1.5B (Zero-Shot)',
        onSelect: () => setModelChoice('Qwen2.5-Coder-1.5B (Zero-Shot)'),
      },
    ];

    databases.forEach(db => {
      list.push({
        id: `db-${db}`,
        group: 'Databases',
        label: `Select Database: ${db}.sqlite`,
        hint: db === selectedDatabase ? 'Active' : 'Switch DB',
        icon: <Database size={15} />,
        active: db === selectedDatabase,
        onSelect: () => setSelectedDatabase(db),
      });
    });

    const samples = SAMPLE_QUESTIONS[selectedDatabase] || [];
    samples.forEach((sample, idx) => {
      list.push({
        id: `sample-${idx}`,
        group: `Sample Prompts (${selectedDatabase})`,
        label: sample,
        hint: 'Load in Workspace',
        icon: <Terminal size={15} />,
        onSelect: () => {
          onSelectSampleQuestion(sample);
          setActivePage('workspace');
        },
      });
    });

    return list;
  }, [
    activePage,
    databases,
    mode,
    modelChoice,
    onSelectSampleQuestion,
    selectedDatabase,
    setActivePage,
    setMode,
    setModelChoice,
    setSelectedDatabase,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      item =>
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        (item.hint && item.hint.toLowerCase().includes(q))
    );
  }, [items, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex(prev => (filtered.length ? (prev + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex(prev =>
          filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0
        );
      } else if (e.key === 'Enter' && filtered[selectedIndex]) {
        e.preventDefault();
        filtered[selectedIndex].onSelect();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, filtered, selectedIndex, onClose]);

  if (!open) return null;

  const grouped: Record<string, { item: CommandItem; flatIdx: number }[]> = {};
  filtered.forEach((item, flatIdx) => {
    if (!grouped[item.group]) grouped[item.group] = [];
    grouped[item.group].push({ item, flatIdx });
  });

  return (
    <div
      className="qa-cmd-overlay"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <div className="qa-cmd-dialog" onClick={e => e.stopPropagation()}>
        {/* Search Input */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            padding: '12px 16px',
            borderBottom: '1px solid var(--qa-border)',
          }}
        >
          <Search size={16} color="var(--qa-text-muted)" style={{ flexShrink: 0 }} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Type a command, database, page, or sample query..."
            style={{
              flex: 1,
              background: 'transparent',
              border: 'none',
              boxShadow: 'none',
              fontSize: '14px',
              color: 'var(--qa-text-primary)',
              padding: '2px 0',
            }}
          />
          <span className="qa-kbd">ESC</span>
        </div>

        {/* Results */}
        <div style={{ maxHeight: '380px', overflowY: 'auto', padding: '8px' }}>
          {filtered.length === 0 ? (
            <div
              style={{
                padding: '2rem 1rem',
                textAlign: 'center',
                color: 'var(--qa-text-muted)',
                fontSize: '13px',
              }}
            >
              No commands matching &ldquo;{query}&rdquo;
            </div>
          ) : (
            Object.entries(grouped).map(([groupName, entries]) => (
              <div key={groupName} style={{ marginBottom: '8px' }}>
                <div
                  style={{
                    fontSize: '10.5px',
                    fontWeight: 600,
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    color: 'var(--qa-text-muted)',
                    padding: '6px 10px 4px',
                  }}
                >
                  {groupName}
                </div>
                {entries.map(({ item, flatIdx }) => {
                  const isFocused = flatIdx === selectedIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setSelectedIndex(flatIdx)}
                      onClick={() => {
                        item.onSelect();
                        onClose();
                      }}
                      style={{
                        width: '100%',
                        justifyContent: 'space-between',
                        padding: '8px 10px',
                        borderRadius: 'var(--qa-radius-sm)',
                        backgroundColor: isFocused ? 'var(--qa-accent-subtle)' : 'transparent',
                        color: isFocused ? 'var(--qa-text-primary)' : 'var(--qa-text-secondary)',
                        fontSize: '13px',
                        textAlign: 'left',
                      }}
                    >
                      <span
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          minWidth: 0,
                          flex: 1,
                        }}
                      >
                        <span
                          style={{
                            color:
                              isFocused || item.active
                                ? 'var(--qa-accent-ink)'
                                : 'var(--qa-text-muted)',
                            display: 'inline-flex',
                            flexShrink: 0,
                          }}
                        >
                          {item.icon}
                        </span>
                        <span
                          style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            fontWeight: item.active ? 600 : 500,
                          }}
                        >
                          {item.label}
                        </span>
                      </span>

                      <span style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                        {item.active && (
                          <span
                            style={{
                              width: '6px',
                              height: '6px',
                              borderRadius: '50%',
                              backgroundColor: 'var(--qa-accent-strong)',
                            }}
                          />
                        )}
                        {item.hint && (
                          <span style={{ fontSize: '11px', color: 'var(--qa-text-muted)' }}>
                            {item.hint}
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Footer hints */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '8px 14px',
            borderTop: '1px solid var(--qa-border-subtle)',
            backgroundColor: 'var(--qa-bg-elevated)',
            fontSize: '11px',
            color: 'var(--qa-text-muted)',
          }}
        >
          <span>Navigate with &uarr; &darr; and Enter</span>
          <span>QueryAlign Quick Actions</span>
        </div>
      </div>
    </div>
  );
};

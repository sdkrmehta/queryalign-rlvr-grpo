import React, { useEffect } from 'react';
import {
  BarChart3,
  Command,
  Database,
  History,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { ActivePage } from '../../types';
import { BrandMark } from '../common/BrandMark';

interface SidebarProps {
  activePage: ActivePage;
  setActivePage: (p: ActivePage) => void;
  collapsed: boolean;
  setCollapsed: (c: boolean) => void;
  mobileOpen: boolean;
  setMobileOpen: (open: boolean) => void;
  historyCount: number;
  onOpenCommandPalette?: () => void;
}

interface NavItem {
  id: ActivePage;
  label: string;
  icon: React.ReactNode;
  badge?: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activePage,
  setActivePage,
  collapsed,
  setCollapsed,
  mobileOpen,
  setMobileOpen,
  historyCount,
  onOpenCommandPalette,
}) => {
  const showFullContent = !collapsed || mobileOpen;

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, setMobileOpen]);

  const sections: { title: string; items: NavItem[] }[] = [
    {
      title: 'Workbench',
      items: [
        { id: 'workspace', label: 'Workspace', icon: <Sparkles size={16} /> },
        { id: 'schema-explorer', label: 'Schema Explorer', icon: <Database size={16} /> },
        {
          id: 'history',
          label: 'History',
          icon: <History size={16} />,
          badge: historyCount,
        },
      ],
    },
    {
      title: 'Evaluation',
      items: [{ id: 'benchmarks', label: 'Benchmarks', icon: <BarChart3 size={16} /> }],
    },
    {
      title: 'System',
      items: [{ id: 'settings', label: 'Settings', icon: <Settings size={16} /> }],
    },
  ];

  const asideClasses = [
    'qa-sidebar',
    collapsed && !mobileOpen ? 'is-collapsed' : '',
    mobileOpen ? 'is-mobile-open' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <>
      <div
        className={`qa-sidebar-backdrop ${mobileOpen ? 'is-open' : ''}`}
        onClick={() => setMobileOpen(false)}
        aria-hidden="true"
      />

      <aside className={asideClasses} aria-label="Primary navigation">
        {/* Top Brand + Nav Sections */}
        <div>
          <div className="qa-sidebar-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
              <BrandMark size={30} />
              {showFullContent && (
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontWeight: 700,
                      fontSize: '14.5px',
                      letterSpacing: '-0.02em',
                      color: 'var(--qa-text-primary)',
                      lineHeight: 1.15,
                    }}
                  >
                    QueryAlign
                  </div>
                  <div
                    style={{
                      fontSize: '10.5px',
                      fontFamily: 'var(--qa-font-mono)',
                      color: 'var(--qa-text-muted)',
                      lineHeight: 1.2,
                      marginTop: '1px',
                    }}
                  >
                    RLVR · GRPO
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setCollapsed(!collapsed)}
              className="qa-btn-ghost qa-desktop-collapse-btn"
              title={collapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
              aria-label={collapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
              aria-expanded={!collapsed}
            >
              {collapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
            </button>

            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="qa-btn-ghost qa-mobile-close-btn"
              title="Close Navigation Menu"
              aria-label="Close Navigation Menu"
            >
              <X size={18} />
            </button>
          </div>

          <nav style={{ padding: '10px 8px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
            {sections.map(section => (
              <div key={section.title} style={{ marginBottom: '6px' }}>
                {showFullContent && <div className="qa-nav-group-label">{section.title}</div>}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  {section.items.map(item => {
                    const isActive = activePage === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setActivePage(item.id);
                          setMobileOpen(false);
                        }}
                        title={!showFullContent ? item.label : undefined}
                        aria-current={isActive ? 'page' : undefined}
                        className={`qa-nav-item ${isActive ? 'is-active' : ''}`}
                      >
                        <span
                          className="qa-nav-icon"
                          style={{ display: 'inline-flex', flexShrink: 0 }}
                        >
                          {item.icon}
                        </span>
                        {showFullContent && (
                          <span style={{ flex: 1, textAlign: 'left' }}>{item.label}</span>
                        )}
                        {showFullContent && item.badge !== undefined && item.badge > 0 && (
                          <span
                            className="qa-tabular"
                            style={{
                              fontSize: '10.5px',
                              fontFamily: 'var(--qa-font-mono)',
                              backgroundColor: isActive
                                ? 'var(--qa-bg-card)'
                                : 'var(--qa-bg-elevated)',
                              color: isActive ? 'var(--qa-accent-ink)' : 'var(--qa-text-muted)',
                              padding: '1px 6px',
                              borderRadius: '999px',
                              border: '1px solid var(--qa-border)',
                            }}
                          >
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        </div>

        {/* Bottom Utility Footer */}
        <div
          style={{
            padding: showFullContent ? '12px' : '10px 8px',
            borderTop: '1px solid var(--qa-border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          {onOpenCommandPalette && (
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onOpenCommandPalette();
              }}
              className="qa-btn-secondary"
              title="Open Quick Command Palette (Ctrl+K)"
              style={{
                width: '100%',
                justifyContent: showFullContent ? 'space-between' : 'center',
                padding: showFullContent ? '7px 10px' : '8px 0',
                fontSize: '12px',
                color: 'var(--qa-text-secondary)',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}>
                <Command size={13} color="var(--qa-accent-ink)" />
                {showFullContent && <span>Quick Actions</span>}
              </span>
              {showFullContent && <span className="qa-kbd">⌘K</span>}
            </button>
          )}

          {showFullContent && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '2px 4px',
                fontSize: '11px',
                color: 'var(--qa-text-muted)',
              }}
            >
              <ShieldCheck size={13} color="var(--qa-success)" style={{ flexShrink: 0 }} />
              <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                Read-Only AST Sandbox
              </span>
            </div>
          )}
        </div>
      </aside>
    </>
  );
};

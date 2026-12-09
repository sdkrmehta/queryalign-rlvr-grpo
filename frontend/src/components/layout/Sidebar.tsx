import React, { useEffect } from 'react';
import {
  Sparkles,
  History,
  BarChart3,
  Database,
  Settings,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';
import { ActivePage } from '../../types';

interface SidebarProps {
  activePage: ActivePage;
  setActivePage: (p: ActivePage) => void;
  collapsed: boolean;
  setCollapsed: (c: boolean) => void;
  mobileOpen: boolean;
  setMobileOpen: (open: boolean) => void;
  historyCount: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activePage,
  setActivePage,
  collapsed,
  setCollapsed,
  mobileOpen,
  setMobileOpen,
  historyCount,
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

  const navItems: { id: ActivePage; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'workspace', label: 'Workspace', icon: <Sparkles size={17} /> },
    { id: 'schema-explorer', label: 'Schema', icon: <Database size={17} /> },
    { id: 'history', label: 'History', icon: <History size={17} />, badge: historyCount },
    { id: 'benchmarks', label: 'Benchmarks', icon: <BarChart3 size={17} /> },
    { id: 'settings', label: 'Settings', icon: <Settings size={17} /> },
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
      <aside className={asideClasses}>
        <div>
          <div className="qa-sidebar-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '8px',
                  background: 'linear-gradient(135deg, #8196FF 0%, #465DC8 100%)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#FFFFFF',
                  fontWeight: 800,
                  fontSize: '16px',
                  boxShadow: '0 2px 8px rgba(129, 150, 255, 0.3)',
                  flexShrink: 0,
                }}
              >
                ⚡
              </div>
              {showFullContent && (
                <div style={{ fontWeight: 800, fontSize: '16px', lineHeight: 1.1 }}>
                  QueryAlign
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setCollapsed(!collapsed)}
              className="qa-btn-ghost qa-desktop-collapse-btn"
              title={collapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
              aria-label={collapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
            >
              {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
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

          <nav style={{ padding: '12px 8px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {navItems.map(item => {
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
                  className="qa-nav-item"
                  style={{
                    backgroundColor: isActive ? 'var(--qa-accent-subtle)' : 'transparent',
                    color: isActive ? 'var(--qa-accent)' : 'var(--qa-text-secondary)',
                    fontWeight: isActive ? 600 : 500,
                    border: isActive ? '1px solid rgba(129, 150, 255, 0.25)' : '1px solid transparent',
                  }}
                >
                  <span style={{ display: 'inline-flex', flexShrink: 0 }}>{item.icon}</span>
                  {showFullContent && <span style={{ flex: 1, textAlign: 'left' }}>{item.label}</span>}
                  {showFullContent && item.badge !== undefined && item.badge > 0 && (
                    <span
                      style={{
                        fontSize: '10px',
                        fontFamily: 'var(--qa-font-mono)',
                        backgroundColor: 'var(--qa-bg-elevated)',
                        color: 'var(--qa-text-muted)',
                        padding: '1px 6px',
                        borderRadius: '10px',
                        border: '1px solid var(--qa-border)',
                      }}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </aside>
    </>
  );
};

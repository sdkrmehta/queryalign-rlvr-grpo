import React from 'react';
import { Moon, Sun, ShieldCheck, Activity, Terminal, Menu } from 'lucide-react';
import { ActivePage } from '../../types';

interface HeaderProps {
  activePage: ActivePage;
  theme: 'dark' | 'light';
  setTheme: (t: 'dark' | 'light') => void;
  isBackendOnline: boolean;
  selectedDatabase: string;
  onOpenSettings?: () => void;
  onOpenMobileMenu?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activePage,
  theme,
  setTheme,
  isBackendOnline,
  selectedDatabase,
  onOpenSettings,
  onOpenMobileMenu,
}) => {
  return (
    <header className="qa-header">
      {/* Left: Mobile Menu Trigger + Active Section & Context */}
      <div className="qa-header-left">
        {onOpenMobileMenu && (
          <button
            type="button"
            onClick={onOpenMobileMenu}
            className="qa-btn-ghost qa-mobile-menu-btn"
            aria-label="Open navigation menu"
            title="Open Navigation Menu"
          >
            <Menu size={20} />
          </button>
        )}

        <div className="qa-header-breadcrumb">
          <span className="qa-header-title">
            {activePage.replace('-', ' ')}
          </span>
          <span className="qa-header-separator" style={{ color: 'var(--qa-text-muted)' }}>/</span>
          <span className="qa-header-db-pill" title={`${selectedDatabase}.sqlite`}>
            {selectedDatabase}.sqlite
          </span>
        </div>
      </div>

      {/* Right: Telemetry & Actions */}
      <div className="qa-header-right">
        {/* Sandbox Security Badge */}
        <div
          className="qa-header-sandbox-badge"
          style={{
            gap: '6px',
            fontSize: '11px',
            fontWeight: 600,
            color: 'var(--qa-text-secondary)',
            backgroundColor: 'var(--qa-bg-elevated)',
            border: '1px solid var(--qa-border)',
            padding: '4px 10px',
            borderRadius: 'var(--qa-radius-sm)',
          }}
        >
          <ShieldCheck size={14} color="var(--qa-success)" />
          <span>RO Sandbox Enforced</span>
        </div>

        {/* Backend Online/Offline Status Indicator */}
        <button
          type="button"
          onClick={onOpenSettings}
          className="qa-header-api-btn"
          title={
            isBackendOnline
              ? 'FastAPI serving backend is connected and healthy. Click to open connection settings.'
              : 'Backend unreachable. Start your local server/tunnel or configure Backend URL in Settings.'
          }
          style={{
            border: `1px solid ${isBackendOnline ? 'var(--qa-success-border)' : 'var(--qa-warning-border)'}`,
            backgroundColor: isBackendOnline ? 'var(--qa-success-bg)' : 'var(--qa-warning-bg)',
            color: isBackendOnline ? 'var(--qa-success)' : 'var(--qa-warning)',
            cursor: onOpenSettings ? 'pointer' : 'default',
          }}
        >
          <Activity size={14} />
          <span>{isBackendOnline ? 'API Connected' : 'API Offline'}</span>
        </button>

        {/* Dialect Info */}
        <div
          className="qa-header-dialect"
          style={{
            gap: '4px',
            fontSize: '11px',
            color: 'var(--qa-text-muted)',
            fontFamily: 'var(--qa-font-mono)',
          }}
        >
          <Terminal size={12} />
          <span>SQLite 3.x</span>
        </div>

        {/* Theme Switcher Toggle */}
        <button
          type="button"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          className="qa-btn-ghost qa-header-theme-btn"
          title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Theme`}
          aria-label={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Theme`}
        >
          {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
        </button>
      </div>
    </header>
  );
};

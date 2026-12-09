import React from 'react';
import { Moon, Sun, Activity, Menu } from 'lucide-react';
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

const PAGE_TITLES: Record<ActivePage, string> = {
  workspace: 'Workspace',
  'schema-explorer': 'Schema',
  history: 'History',
  benchmarks: 'Benchmarks',
  settings: 'Settings',
};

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
            {PAGE_TITLES[activePage]}
          </span>
          <span className="qa-header-separator" style={{ color: 'var(--qa-text-muted)' }}>/</span>
          <span className="qa-header-db-pill" title={`${selectedDatabase}.sqlite (read-only sandbox)`}>
            {selectedDatabase}.sqlite
          </span>
        </div>
      </div>

      <div className="qa-header-right">
        <button
          type="button"
          onClick={onOpenSettings}
          className="qa-header-api-btn"
          title={
            isBackendOnline
              ? 'FastAPI serving backend connected. Click to manage settings.'
              : 'Backend unreachable. Click to configure Backend URL in Settings.'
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

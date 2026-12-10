import React from 'react';
import { KeyRound, Lock, Menu, Search } from 'lucide-react';
import { ActivePage, BackendConnectionStatus } from '../../types';

interface HeaderProps {
  activePage: ActivePage;
  connectionStatus: BackendConnectionStatus;
  selectedDatabase: string;
  onOpenSettings?: () => void;
  onOpenMobileMenu?: () => void;
  onOpenCommandPalette?: () => void;
}

const PAGE_TITLES: Record<ActivePage, string> = {
  workspace: 'Workspace',
  'schema-explorer': 'Schema Explorer',
  history: 'Query History',
  benchmarks: 'Benchmarks',
  settings: 'Settings',
};

export const Header: React.FC<HeaderProps> = ({
  activePage,
  connectionStatus,
  selectedDatabase,
  onOpenSettings,
  onOpenMobileMenu,
  onOpenCommandPalette,
}) => {
  const statusMeta =
    connectionStatus === 'connected'
      ? {
          label: 'API Connected',
          title: 'FastAPI serving backend connected and authenticated. Click to manage settings.',
          dotClass: 'is-online is-pulsing',
          color: 'var(--qa-text-secondary)',
          borderColor: 'var(--qa-border)',
          backgroundColor: 'var(--qa-bg-elevated)',
        }
      : connectionStatus === 'auth_required'
      ? {
          label: 'Auth Required',
          title: 'Backend is reachable, but API Auth Token is required (HTTP 401). Click to set token in Settings.',
          dotClass: 'is-offline',
          color: 'var(--qa-warning)',
          borderColor: 'var(--qa-warning-border)',
          backgroundColor: 'var(--qa-warning-bg)',
        }
      : {
          label: 'API Offline',
          title: 'FastAPI backend unreachable. Click to configure Backend URL in Settings.',
          dotClass: 'is-offline',
          color: 'var(--qa-text-secondary)',
          borderColor: 'var(--qa-border)',
          backgroundColor: 'var(--qa-bg-elevated)',
        };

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
            <Menu size={18} />
          </button>
        )}

        <div className="qa-header-breadcrumb">
          <span className="qa-header-title">{PAGE_TITLES[activePage]}</span>
          <span
            className="qa-header-separator"
            style={{ color: 'var(--qa-text-muted)', fontSize: '13px' }}
          >
            /
          </span>
          <span
            className="qa-header-db-pill"
            title={`${selectedDatabase}.sqlite (read-only sandbox)`}
          >
            <Lock size={11} color="var(--qa-success)" style={{ flexShrink: 0 }} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {selectedDatabase}.sqlite
            </span>
          </span>
        </div>
      </div>

      <div className="qa-header-right">
        {onOpenCommandPalette && (
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="qa-header-cmd-btn"
            title="Search commands, databases, and prompts (Ctrl+K / Cmd+K)"
            aria-label="Open Command Palette"
          >
            <Search size={13} color="var(--qa-text-muted)" />
            <span className="qa-header-cmd-label">Search...</span>
            <span className="qa-kbd qa-header-cmd-kbd">⌘K</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenSettings}
          className="qa-header-api-btn"
          title={statusMeta.title}
          style={{
            cursor: onOpenSettings ? 'pointer' : 'default',
            color: statusMeta.color,
            borderColor: statusMeta.borderColor,
            backgroundColor: statusMeta.backgroundColor,
          }}
        >
          {connectionStatus === 'auth_required' ? (
            <KeyRound size={12.5} color="var(--qa-warning)" />
          ) : (
            <span
              className={`qa-status-dot ${statusMeta.dotClass}`}
              aria-hidden="true"
            />
          )}
          <span>{statusMeta.label}</span>
        </button>
      </div>
    </header>
  );
};

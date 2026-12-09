import React, { useState } from 'react';
import {
  Settings,
  Moon,
  Sun,
  Trash2,
  Activity,
  Zap,
  Check,
  RefreshCw,
  AlertCircle,
  Link2,
  KeyRound,
  RotateCcw,
} from 'lucide-react';
import { InferenceMode } from '../types';
import {
  clearHistory,
  getStoredApiBaseUrl,
  getStoredApiToken,
  setStoredApiBaseUrl,
  setStoredApiToken,
  setStoredMode,
  setStoredTheme,
} from '../services/storage';
import {
  checkBackendHealth,
  checkBackendReady,
  fetchDatabases,
  getApiBase,
  getBuildTimeApiBase,
} from '../services/api';

interface SettingsPageProps {
  theme: 'dark' | 'light';
  setTheme: (t: 'dark' | 'light') => void;
  defaultMode: InferenceMode;
  setDefaultMode: (m: InferenceMode) => void;
  onRefreshHistoryBadge: () => void;
  onApiConfigChange?: () => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  theme,
  setTheme,
  defaultMode,
  setDefaultMode,
  onRefreshHistoryBadge,
  onApiConfigChange,
}) => {
  const [apiUrlInput, setApiUrlInput] = useState<string>(() => getStoredApiBaseUrl());
  const [apiTokenInput, setApiTokenInput] = useState<string>(() => getStoredApiToken());
  const [configError, setConfigError] = useState<string | null>(null);
  const [isCheckingHealth, setIsCheckingHealth] = useState(false);
  const [healthStatus, setHealthStatus] = useState<{
    status: string;
    service: string;
    modelReady?: boolean;
    dbCount?: number;
  } | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const showNotice = () => {
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleModeChange = (mode: InferenceMode) => {
    setDefaultMode(mode);
    setStoredMode(mode);
    showNotice();
  };

  const handleThemeChange = (newTheme: 'dark' | 'light') => {
    setTheme(newTheme);
    setStoredTheme(newTheme);
    showNotice();
  };

  const runConnectionProbe = async () => {
    setIsCheckingHealth(true);
    setHealthStatus(null);
    setHealthError(null);
    try {
      const health = await checkBackendHealth();
      let modelReady: boolean | undefined;
      let dbCount: number | undefined;
      try {
        const ready = await checkBackendReady();
        modelReady = ready.model_ready;
        dbCount = ready.databases_count;
      } catch {
        // Readiness probe is optional on older backends.
      }
      await fetchDatabases();
      setHealthStatus({
        ...health,
        modelReady,
        dbCount,
      });
    } catch (err: unknown) {
      setHealthError(err instanceof Error ? err.message : 'Backend unreachable.');
    } finally {
      setIsCheckingHealth(false);
    }
  };

  const handleSaveApiConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setConfigError(null);
    try {
      const normalizedUrl = setStoredApiBaseUrl(apiUrlInput);
      const savedToken = setStoredApiToken(apiTokenInput);
      setApiUrlInput(normalizedUrl);
      setApiTokenInput(savedToken);
      showNotice();
      onApiConfigChange?.();
      await runConnectionProbe();
    } catch (err: unknown) {
      setConfigError(err instanceof Error ? err.message : 'Invalid backend configuration.');
    }
  };

  const handleResetApiUrl = async () => {
    setConfigError(null);
    setStoredApiBaseUrl('');
    setApiUrlInput('');
    showNotice();
    onApiConfigChange?.();
    await runConnectionProbe();
  };

  const handleClearApiToken = async () => {
    setStoredApiToken('');
    setApiTokenInput('');
    showNotice();
    onApiConfigChange?.();
    await runConnectionProbe();
  };

  const handleClearHistory = () => {
    if (window.confirm('Delete all stored query history?')) {
      clearHistory();
      onRefreshHistoryBadge();
    }
  };

  const activeApiTarget = getApiBase() || 'Same-Origin';
  const buildDefaultTarget = getBuildTimeApiBase() || 'Same-Origin';

  return (
    <div className="qa-page-container" style={{ maxWidth: '880px' }}>
      {/* Header */}
      <div className="qa-section-card" style={{ padding: '1.1rem 1.25rem' }}>
        <div className="qa-flex-between-wrap">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <Settings size={20} color="var(--qa-accent)" style={{ flexShrink: 0 }} />
            <h1 style={{ fontSize: '18px', fontWeight: 800 }}>Settings</h1>
          </div>

          {savedNotice && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '12px',
                fontWeight: 600,
                color: 'var(--qa-success)',
                backgroundColor: 'var(--qa-success-bg)',
                padding: '4px 10px',
                borderRadius: 'var(--qa-radius-sm)',
                border: '1px solid var(--qa-success-border)',
              }}
            >
              <Check size={14} />
              <span>Saved</span>
            </div>
          )}
        </div>
      </div>

      {/* Backend Connection */}
      <div className="qa-section-card">
        <div className="qa-flex-between-wrap" style={{ marginBottom: '12px' }}>
          <div style={{ minWidth: 0, flex: '1 1 240px' }}>
            <h2 style={{ fontSize: '15px', fontWeight: 700 }}>Backend Connection</h2>
            <div className="qa-wrap-anywhere" style={{ fontSize: '12px', color: 'var(--qa-text-muted)', marginTop: '2px' }}>
              Target: <code>{activeApiTarget}</code> (Default: <code>{buildDefaultTarget}</code>)
            </div>
          </div>

          <button
            type="button"
            onClick={runConnectionProbe}
            disabled={isCheckingHealth}
            className="qa-btn-ghost qa-touch-target"
            style={{ gap: '6px', border: '1px solid var(--qa-border)', fontSize: '12px' }}
          >
            <RefreshCw size={14} className={isCheckingHealth ? 'qa-spin' : ''} />
            <span>Test Connection</span>
          </button>
        </div>

        <form onSubmit={handleSaveApiConfig} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 600, marginBottom: '6px' }}>
              <Link2 size={13} color="var(--qa-accent)" style={{ flexShrink: 0 }} />
              <span>Backend URL Override</span>
            </label>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <input
                type="url"
                value={apiUrlInput}
                onChange={e => setApiUrlInput(e.target.value)}
                placeholder="https://your-tunnel.trycloudflare.com"
                className="qa-input"
                style={{ flex: '1 1 220px', minWidth: 0, padding: '8px 12px', fontSize: '12px', fontFamily: 'var(--qa-font-mono)' }}
              />
              <button type="button" onClick={handleResetApiUrl} className="qa-btn-ghost qa-touch-target" style={{ border: '1px solid var(--qa-border)', fontSize: '12px' }}>
                <RotateCcw size={13} />
                <span>Reset</span>
              </button>
            </div>
          </div>

          <div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 600, marginBottom: '6px' }}>
              <KeyRound size={13} color="var(--qa-accent)" style={{ flexShrink: 0 }} />
              <span>API Auth Token (Optional)</span>
            </label>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <input
                type="password"
                value={apiTokenInput}
                onChange={e => setApiTokenInput(e.target.value)}
                placeholder="Bearer token"
                className="qa-input"
                style={{ flex: '1 1 220px', minWidth: 0, padding: '8px 12px', fontSize: '12px', fontFamily: 'var(--qa-font-mono)' }}
              />
              {apiTokenInput && (
                <button type="button" onClick={handleClearApiToken} className="qa-btn-ghost qa-touch-target" style={{ border: '1px solid var(--qa-border)', fontSize: '12px' }}>
                  <span>Clear</span>
                </button>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <button type="submit" className="qa-btn-primary qa-touch-target" style={{ fontSize: '12px', padding: '8px 16px' }}>
              <Check size={14} />
              <span>Save &amp; Test</span>
            </button>
          </div>

          {configError && (
            <div
              style={{
                padding: '8px 12px',
                borderRadius: 'var(--qa-radius-sm)',
                backgroundColor: 'var(--qa-danger-bg)',
                border: '1px solid var(--qa-danger-border)',
                color: 'var(--qa-danger)',
                fontSize: '12px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <AlertCircle size={14} style={{ flexShrink: 0 }} />
              <span className="qa-wrap-anywhere">{configError}</span>
            </div>
          )}

          {healthStatus && (
            <div
              style={{
                padding: '8px 12px',
                borderRadius: 'var(--qa-radius-sm)',
                backgroundColor: 'var(--qa-success-bg)',
                border: '1px solid var(--qa-success-border)',
                color: 'var(--qa-success)',
                fontSize: '12px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <Activity size={14} style={{ flexShrink: 0 }} />
              <span className="qa-wrap-anywhere">
                Connected ({healthStatus.status})
                {typeof healthStatus.modelReady === 'boolean' && ` · Model: ${healthStatus.modelReady ? 'Loaded' : 'Lazy-load'}`}
                {typeof healthStatus.dbCount === 'number' && ` · ${healthStatus.dbCount} DBs`}
              </span>
            </div>
          )}

          {healthError && (
            <div
              style={{
                padding: '8px 12px',
                borderRadius: 'var(--qa-radius-sm)',
                backgroundColor: 'var(--qa-danger-bg)',
                border: '1px solid var(--qa-danger-border)',
                color: 'var(--qa-danger)',
                fontSize: '12px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <AlertCircle size={14} style={{ flexShrink: 0 }} />
              <span className="qa-wrap-anywhere">{healthError}</span>
            </div>
          )}
        </form>
      </div>

      {/* Preferences: Theme, Default Mode & History */}
      <div className="qa-section-card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <h2 style={{ fontSize: '15px', fontWeight: 700 }}>Preferences</h2>

        <div className="qa-flex-between-wrap" style={{ gap: '12px', paddingBottom: '12px', borderBottom: '1px solid var(--qa-border-subtle)' }}>
          <div style={{ flex: '1 1 200px', minWidth: 0 }}>
            <div style={{ fontSize: '13px', fontWeight: 600 }}>Theme</div>
            <div style={{ fontSize: '12px', color: 'var(--qa-text-muted)' }}>Interface color mode.</div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <button
              type="button"
              onClick={() => handleThemeChange('dark')}
              className="qa-btn-ghost qa-touch-target"
              style={{
                fontSize: '12px',
                backgroundColor: theme === 'dark' ? 'var(--qa-accent-subtle)' : 'transparent',
                color: theme === 'dark' ? 'var(--qa-accent)' : 'var(--qa-text-muted)',
                border: theme === 'dark' ? '1px solid var(--qa-accent)' : '1px solid var(--qa-border)',
              }}
            >
              <Moon size={14} />
              <span>Dark</span>
            </button>
            <button
              type="button"
              onClick={() => handleThemeChange('light')}
              className="qa-btn-ghost qa-touch-target"
              style={{
                fontSize: '12px',
                backgroundColor: theme === 'light' ? 'var(--qa-accent-subtle)' : 'transparent',
                color: theme === 'light' ? 'var(--qa-accent)' : 'var(--qa-text-muted)',
                border: theme === 'light' ? '1px solid var(--qa-accent)' : '1px solid var(--qa-border)',
              }}
            >
              <Sun size={14} />
              <span>Light</span>
            </button>
          </div>
        </div>

        <div className="qa-flex-between-wrap" style={{ gap: '12px', paddingBottom: '12px', borderBottom: '1px solid var(--qa-border-subtle)' }}>
          <div style={{ flex: '1 1 200px', minWidth: 0 }}>
            <div style={{ fontSize: '13px', fontWeight: 600 }}>Default Inference Mode</div>
            <div style={{ fontSize: '12px', color: 'var(--qa-text-muted)' }}>Greedy Pass@1 or 8-sample Majority@8 voting.</div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <button
              type="button"
              onClick={() => handleModeChange('greedy')}
              className="qa-btn-ghost qa-touch-target"
              style={{
                fontSize: '12px',
                backgroundColor: defaultMode === 'greedy' ? 'var(--qa-accent-subtle)' : 'transparent',
                color: defaultMode === 'greedy' ? 'var(--qa-accent)' : 'var(--qa-text-muted)',
                border: defaultMode === 'greedy' ? '1px solid var(--qa-accent)' : '1px solid var(--qa-border)',
              }}
            >
              <Zap size={14} />
              <span>Greedy Pass@1</span>
            </button>
            <button
              type="button"
              onClick={() => handleModeChange('majority8')}
              className="qa-btn-ghost qa-touch-target"
              style={{
                fontSize: '12px',
                backgroundColor: defaultMode === 'majority8' ? 'var(--qa-accent-subtle)' : 'transparent',
                color: defaultMode === 'majority8' ? 'var(--qa-accent)' : 'var(--qa-text-muted)',
                border: defaultMode === 'majority8' ? '1px solid var(--qa-accent)' : '1px solid var(--qa-border)',
              }}
            >
              <Activity size={14} />
              <span>Majority@8</span>
            </button>
          </div>
        </div>

        <div className="qa-flex-between-wrap" style={{ gap: '12px' }}>
          <div style={{ flex: '1 1 200px', minWidth: 0 }}>
            <div style={{ fontSize: '13px', fontWeight: 600 }}>Query History Storage</div>
            <div style={{ fontSize: '12px', color: 'var(--qa-text-muted)' }}>Clear locally cached queries and SQL responses.</div>
          </div>

          <button
            type="button"
            onClick={handleClearHistory}
            className="qa-btn-ghost qa-touch-target"
            style={{ color: 'var(--qa-danger)', gap: '6px', border: '1px solid var(--qa-border)', fontSize: '12px' }}
          >
            <Trash2 size={14} />
            <span>Clear History</span>
          </button>
        </div>
      </div>
    </div>
  );
};

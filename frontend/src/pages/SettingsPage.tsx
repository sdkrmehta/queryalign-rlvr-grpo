import React, { useState } from 'react';
import {
  Settings,
  Moon,
  Sun,
  Shield,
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
    authOk?: boolean;
  } | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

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

  const showNotice = () => {
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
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
        // Readiness probe is informational if older backend is targeted.
      }
      await fetchDatabases();
      setHealthStatus({
        ...health,
        modelReady,
        dbCount,
        authOk: true,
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
    if (window.confirm('Are you sure you want to delete all stored query history?')) {
      clearHistory();
      onRefreshHistoryBadge();
      alert('Query history cleared.');
    }
  };

  const activeApiTarget = getApiBase() || 'Same-Origin (/health, /databases, /generate)';
  const buildDefaultTarget = getBuildTimeApiBase() || 'Same-Origin';

  return (
    <div style={{ maxWidth: '960px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '2rem' }}>
      {/* Header Banner */}
      <div
        style={{
          backgroundColor: 'var(--qa-bg-card)',
          border: '1px solid var(--qa-border)',
          borderRadius: 'var(--qa-radius-md)',
          padding: '1.5rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '8px',
                backgroundColor: 'var(--qa-accent-subtle)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--qa-accent)',
                border: '1px solid rgba(129, 150, 255, 0.3)',
              }}
            >
              <Settings size={20} />
            </div>
            <div>
              <h1 style={{ fontSize: '18px', fontWeight: 800 }}>System Settings & Preferences</h1>
              <p style={{ fontSize: '12px', color: 'var(--qa-text-muted)' }}>
                Configure remote/local backend endpoint, API authentication token, default inference mode, and theme.
              </p>
            </div>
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
              <span>Preference Saved</span>
            </div>
          )}
        </div>
      </div>

      {/* Preferences Sections */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {/* Backend Endpoint, Auth Token & Health Check */}
        <div
          style={{
            backgroundColor: 'var(--qa-bg-card)',
            border: '1px solid var(--qa-border)',
            borderRadius: 'var(--qa-radius-md)',
            padding: '1.5rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
            <div>
              <h2 style={{ fontSize: '15px', fontWeight: 700 }}>Backend Serving Connection</h2>
              <div style={{ fontSize: '12px', color: 'var(--qa-text-muted)', marginTop: '2px' }}>
                Active API target: <code>{activeApiTarget}</code> (Build default: <code>{buildDefaultTarget}</code>)
              </div>
            </div>

            <button
              type="button"
              onClick={runConnectionProbe}
              disabled={isCheckingHealth}
              className="qa-btn-ghost"
              style={{ gap: '6px', border: '1px solid var(--qa-border)' }}
            >
              <RefreshCw size={14} className={isCheckingHealth ? 'qa-spin' : ''} />
              <span>Test Connection</span>
            </button>
          </div>

          <form onSubmit={handleSaveApiConfig} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 600, marginBottom: '6px' }}>
                <Link2 size={13} color="var(--qa-accent)" />
                <span>Runtime Backend URL Override (HTTPS Tunnel / Local API)</span>
              </label>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <input
                  type="url"
                  value={apiUrlInput}
                  onChange={e => setApiUrlInput(e.target.value)}
                  placeholder="https://your-tunnel.trycloudflare.com (leave blank for build default)"
                  className="qa-input"
                  style={{ flex: '1 1 320px', padding: '8px 12px', fontSize: '12px', fontFamily: 'var(--qa-font-mono)' }}
                />
                <button type="button" onClick={handleResetApiUrl} className="qa-btn-ghost" style={{ border: '1px solid var(--qa-border)', fontSize: '12px' }}>
                  <RotateCcw size={13} />
                  <span>Reset URL</span>
                </button>
              </div>
              <div style={{ fontSize: '11px', color: 'var(--qa-text-muted)', marginTop: '4px' }}>
                Stored only in this browser&apos;s localStorage. Tip: you can also open the app with <code>?api=https://...</code> to prefill it.
              </div>
            </div>

            <div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 600, marginBottom: '6px' }}>
                <KeyRound size={13} color="var(--qa-accent)" />
                <span>API Auth Token (Optional — matches backend API_AUTH_TOKEN)</span>
              </label>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <input
                  type="password"
                  value={apiTokenInput}
                  onChange={e => setApiTokenInput(e.target.value)}
                  placeholder="Leave blank if API_AUTH_TOKEN is unset on your local server"
                  className="qa-input"
                  style={{ flex: '1 1 320px', padding: '8px 12px', fontSize: '12px', fontFamily: 'var(--qa-font-mono)' }}
                />
                {apiTokenInput && (
                  <button type="button" onClick={handleClearApiToken} className="qa-btn-ghost" style={{ border: '1px solid var(--qa-border)', fontSize: '12px' }}>
                    <span>Clear Token</span>
                  </button>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <button type="submit" className="qa-btn-primary" style={{ fontSize: '12px', padding: '8px 16px' }}>
                <Check size={14} />
                <span>Save &amp; Test Connection</span>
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
                <AlertCircle size={14} />
                <span>{configError}</span>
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
                <Activity size={14} />
                <span>
                  Backend Online: Status = <strong>{healthStatus.status}</strong>, Service = <strong>{healthStatus.service}</strong>
                  {typeof healthStatus.modelReady === 'boolean' && (
                    <>
                      , Model = <strong>{healthStatus.modelReady ? 'Loaded' : 'Lazy-load on first query'}</strong>
                    </>
                  )}
                  {typeof healthStatus.dbCount === 'number' && (
                    <>
                      , DBs = <strong>{healthStatus.dbCount}</strong>
                    </>
                  )}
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
                <AlertCircle size={14} />
                <span>{healthError}</span>
              </div>
            )}
          </form>
        </div>

        {/* Appearance Section */}
        <div
          style={{
            backgroundColor: 'var(--qa-bg-card)',
            border: '1px solid var(--qa-border)',
            borderRadius: 'var(--qa-radius-md)',
            padding: '1.5rem',
          }}
        >
          <h2 style={{ fontSize: '15px', fontWeight: 700, marginBottom: '12px' }}>Appearance & Theme</h2>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--qa-text-primary)' }}>Interface Theme</div>
              <div style={{ fontSize: '12px', color: 'var(--qa-text-muted)' }}>
                Toggle between the dark engineering workbench palette and the high-contrast light theme.
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                onClick={() => handleThemeChange('dark')}
                className="qa-btn-ghost"
                style={{
                  backgroundColor: theme === 'dark' ? 'var(--qa-accent-subtle)' : 'transparent',
                  color: theme === 'dark' ? 'var(--qa-accent)' : 'var(--qa-text-muted)',
                  border: theme === 'dark' ? '1px solid var(--qa-accent)' : '1px solid var(--qa-border)',
                }}
              >
                <Moon size={15} />
                <span>Dark Theme</span>
              </button>
              <button
                onClick={() => handleThemeChange('light')}
                className="qa-btn-ghost"
                style={{
                  backgroundColor: theme === 'light' ? 'var(--qa-accent-subtle)' : 'transparent',
                  color: theme === 'light' ? 'var(--qa-accent)' : 'var(--qa-text-muted)',
                  border: theme === 'light' ? '1px solid var(--qa-accent)' : '1px solid var(--qa-border)',
                }}
              >
                <Sun size={15} />
                <span>Light Theme</span>
              </button>
            </div>
          </div>
        </div>

        {/* Inference Mode Section */}
        <div
          style={{
            backgroundColor: 'var(--qa-bg-card)',
            border: '1px solid var(--qa-border)',
            borderRadius: 'var(--qa-radius-md)',
            padding: '1.5rem',
          }}
        >
          <h2 style={{ fontSize: '15px', fontWeight: 700, marginBottom: '12px' }}>Default Inference Mode</h2>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--qa-text-primary)' }}>Default Strategy</div>
              <div style={{ fontSize: '12px', color: 'var(--qa-text-muted)' }}>
                Choose default mode for new queries: Greedy Pass@1 (fast single-shot) or Majority@8 (self-consistency search).
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                onClick={() => handleModeChange('greedy')}
                className="qa-btn-ghost"
                style={{
                  backgroundColor: defaultMode === 'greedy' ? 'var(--qa-accent-subtle)' : 'transparent',
                  color: defaultMode === 'greedy' ? 'var(--qa-accent)' : 'var(--qa-text-muted)',
                  border: defaultMode === 'greedy' ? '1px solid var(--qa-accent)' : '1px solid var(--qa-border)',
                }}
              >
                <Zap size={14} />
                <span>Greedy (Pass@1)</span>
              </button>
              <button
                onClick={() => handleModeChange('majority8')}
                className="qa-btn-ghost"
                style={{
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
        </div>

        {/* Data & History Storage */}
        <div
          style={{
            backgroundColor: 'var(--qa-bg-card)',
            border: '1px solid var(--qa-border)',
            borderRadius: 'var(--qa-radius-md)',
            padding: '1.5rem',
          }}
        >
          <h2 style={{ fontSize: '15px', fontWeight: 700, marginBottom: '12px' }}>Local Storage & History</h2>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--qa-text-primary)' }}>Purge Saved History</div>
              <div style={{ fontSize: '12px', color: 'var(--qa-text-muted)' }}>
                Delete all cached queries, SQL responses, and telemetry from your browser&apos;s local storage.
              </div>
            </div>

            <button
              onClick={handleClearHistory}
              className="qa-btn-ghost"
              style={{ color: 'var(--qa-danger)', gap: '6px' }}
            >
              <Trash2 size={14} />
              <span>Clear History</span>
            </button>
          </div>
        </div>

        {/* Security Policy Information */}
        <div
          style={{
            backgroundColor: 'var(--qa-bg-card)',
            border: '1px solid var(--qa-border)',
            borderRadius: 'var(--qa-radius-md)',
            padding: '1.5rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
            <Shield size={16} color="var(--qa-success)" />
            <h2 style={{ fontSize: '15px', fontWeight: 700 }}>Active Sandbox Safeguards (Immutable)</h2>
          </div>
          <p style={{ fontSize: '12px', color: 'var(--qa-text-muted)', marginBottom: '12px' }}>
            These sandbox policies are enforced strictly at the C and SQLite virtual machine layer in the backend:
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '8px', fontSize: '12px' }}>
            <div style={{ padding: '8px', backgroundColor: 'var(--qa-bg-elevated)', borderRadius: '4px', border: '1px solid var(--qa-border)' }}>
              <strong>URI Mode:</strong> <code>file:?mode=ro</code>
            </div>
            <div style={{ padding: '8px', backgroundColor: 'var(--qa-bg-elevated)', borderRadius: '4px', border: '1px solid var(--qa-border)' }}>
              <strong>PRAGMA:</strong> <code>query_only = ON</code>
            </div>
            <div style={{ padding: '8px', backgroundColor: 'var(--qa-bg-elevated)', borderRadius: '4px', border: '1px solid var(--qa-border)' }}>
              <strong>Authorizer:</strong> <code>C callback hook</code>
            </div>
            <div style={{ padding: '8px', backgroundColor: 'var(--qa-bg-elevated)', borderRadius: '4px', border: '1px solid var(--qa-border)' }}>
              <strong>Deadline:</strong> <code>2.0s watchdog limit</code>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

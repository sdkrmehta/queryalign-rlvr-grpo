import React, { useState } from 'react';
import {
  Activity,
  AlertCircle,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Zap,
} from 'lucide-react';
import { InferenceMode } from '../types';
import {
  clearHistory,
  getStoredApiBaseUrl,
  getStoredApiToken,
  getStoredHistory,
  setStoredApiBaseUrl,
  setStoredApiToken,
  setStoredMode,
} from '../services/storage';
import {
  checkBackendHealth,
  checkBackendReady,
  fetchDatabases,
  getApiBase,
  getBuildTimeApiBase,
} from '../services/api';

interface SettingsPageProps {
  defaultMode: InferenceMode;
  setDefaultMode: (m: InferenceMode) => void;
  onRefreshHistoryBadge: () => void;
  onApiConfigChange?: () => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  defaultMode,
  setDefaultMode,
  onRefreshHistoryBadge,
  onApiConfigChange,
}) => {
  const [apiUrlInput, setApiUrlInput] = useState<string>(() => getStoredApiBaseUrl());
  const [apiTokenInput, setApiTokenInput] = useState<string>(() => getStoredApiToken());
  const [showToken, setShowToken] = useState(false);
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
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);
  const [historyItemsCount, setHistoryItemsCount] = useState(() => getStoredHistory().length);

  const showNotice = () => {
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleModeChange = (mode: InferenceMode) => {
    setDefaultMode(mode);
    setStoredMode(mode);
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

  const handleConfirmClearHistory = () => {
    clearHistory();
    setHistoryItemsCount(0);
    setConfirmClearHistory(false);
    onRefreshHistoryBadge();
    showNotice();
  };

  const activeApiTarget = getApiBase() || 'Same-Origin';
  const buildDefaultTarget = getBuildTimeApiBase() || 'Same-Origin';

  return (
    <div className="qa-page-container" style={{ maxWidth: '880px' }}>
      {/* Page Hero */}
      <div className="qa-page-hero">
        <div style={{ minWidth: 0 }}>
          <h1 className="qa-page-title">Settings</h1>
          <p className="qa-page-subtitle">
            Manage FastAPI serving endpoints, authentication tokens, and workbench defaults.
          </p>
        </div>

        {savedNotice && (
          <span className="qa-badge qa-badge-success qa-fade-up">
            <Check size={12.5} />
            <span>Preferences Saved</span>
          </span>
        )}
      </div>

      {/* Backend Connection & Auth */}
      <section className="qa-surface" style={{ padding: '20px' }}>
        <div
          className="qa-flex-between-wrap"
          style={{
            marginBottom: '16px',
            paddingBottom: '14px',
            borderBottom: '1px solid var(--qa-border-subtle)',
          }}
        >
          <div style={{ minWidth: 0, flex: '1 1 260px' }}>
            <h2 style={{ fontSize: '15px', fontWeight: 600 }}>Backend Connection</h2>
            <div
              className="qa-wrap-anywhere"
              style={{ fontSize: '12px', color: 'var(--qa-text-muted)', marginTop: '3px' }}
            >
              Active Target:{' '}
              <code style={{ color: 'var(--qa-text-primary)' }}>{activeApiTarget}</code> · Build
              Default: <code>{buildDefaultTarget}</code>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onApiConfigChange?.();
              runConnectionProbe();
            }}
            disabled={isCheckingHealth}
            className="qa-btn-secondary qa-touch-target"
          >
            <RefreshCw size={13.5} className={isCheckingHealth ? 'qa-spin' : ''} />
            <span>Test Connection</span>
          </button>
        </div>

        <form
          onSubmit={handleSaveApiConfig}
          style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}
        >
          <div>
            <label
              htmlFor="qa-backend-url-input"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '12.5px',
                fontWeight: 600,
                marginBottom: '6px',
              }}
            >
              <Link2 size={13.5} color="var(--qa-accent-ink)" />
              <span>Backend URL Override</span>
            </label>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <input
                id="qa-backend-url-input"
                type="url"
                value={apiUrlInput}
                onChange={e => setApiUrlInput(e.target.value)}
                placeholder="https://your-tunnel.trycloudflare.com"
                className="qa-input"
                style={{
                  flex: '1 1 240px',
                  minWidth: 0,
                  fontSize: '12.5px',
                  fontFamily: 'var(--qa-font-mono)',
                }}
              />
              <button
                type="button"
                onClick={handleResetApiUrl}
                className="qa-btn-secondary qa-touch-target"
              >
                <RotateCcw size={13} />
                <span>Reset</span>
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="qa-api-token-input"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '12.5px',
                fontWeight: 600,
                marginBottom: '6px',
              }}
            >
              <KeyRound size={13.5} color="var(--qa-accent-ink)" />
              <span>API Auth Token (Optional)</span>
            </label>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <div style={{ position: 'relative', flex: '1 1 240px', minWidth: 0 }}>
                <input
                  id="qa-api-token-input"
                  type={showToken ? 'text' : 'password'}
                  value={apiTokenInput}
                  onChange={e => setApiTokenInput(e.target.value)}
                  placeholder="Bearer token (when API_AUTH_TOKEN is enabled)"
                  className="qa-input"
                  style={{
                    paddingRight: '36px',
                    fontSize: '12.5px',
                    fontFamily: 'var(--qa-font-mono)',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowToken(prev => !prev)}
                  aria-label={showToken ? 'Hide API token' : 'Show API token'}
                  style={{
                    position: 'absolute',
                    right: '8px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--qa-text-muted)',
                    padding: '4px',
                  }}
                >
                  {showToken ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
              {apiTokenInput && (
                <button
                  type="button"
                  onClick={handleClearApiToken}
                  className="qa-btn-secondary qa-touch-target"
                >
                  Clear Token
                </button>
              )}
            </div>
          </div>

          <div>
            <button type="submit" className="qa-btn-primary qa-touch-target">
              <Check size={14} />
              <span>Save &amp; Test Connection</span>
            </button>
          </div>

          {configError && (
            <div
              role="alert"
              style={{
                padding: '10px 12px',
                borderRadius: 'var(--qa-radius-sm)',
                backgroundColor: 'var(--qa-error-bg)',
                border: '1px solid var(--qa-error-border)',
                color: 'var(--qa-error)',
                fontSize: '12.5px',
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
                padding: '10px 12px',
                borderRadius: 'var(--qa-radius-sm)',
                backgroundColor: 'var(--qa-success-bg)',
                border: '1px solid var(--qa-success-border)',
                color: 'var(--qa-success)',
                fontSize: '12.5px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <Activity size={14} style={{ flexShrink: 0 }} />
              <span className="qa-wrap-anywhere qa-tabular">
                Connected ({healthStatus.status})
                {typeof healthStatus.modelReady === 'boolean' &&
                  ` · Model: ${healthStatus.modelReady ? 'Loaded' : 'Lazy-load'}`}
                {typeof healthStatus.dbCount === 'number' && ` · ${healthStatus.dbCount} DBs`}
              </span>
            </div>
          )}

          {healthError && (
            <div
              role="alert"
              style={{
                padding: '10px 12px',
                borderRadius: 'var(--qa-radius-sm)',
                backgroundColor: 'var(--qa-error-bg)',
                border: '1px solid var(--qa-error-border)',
                color: 'var(--qa-error)',
                fontSize: '12.5px',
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
      </section>

      {/* Workspace Preferences */}
      <section
        className="qa-surface"
        style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}
      >
        <h2 style={{ fontSize: '15px', fontWeight: 600 }}>Workbench Preferences</h2>

        {/* Default Inference Mode */}
        <div
          className="qa-flex-between-wrap"
          style={{
            gap: '12px',
            paddingBottom: '14px',
            borderBottom: '1px solid var(--qa-border-subtle)',
          }}
        >
          <div style={{ flex: '1 1 220px', minWidth: 0 }}>
            <div style={{ fontSize: '13.5px', fontWeight: 600 }}>Default Decoding Strategy</div>
            <div style={{ fontSize: '12px', color: 'var(--qa-text-muted)' }}>
              Fast Greedy Pass@1 or 8-sample Majority@8 verification.
            </div>
          </div>

          <div className="qa-segmented" role="group" aria-label="Default decoding strategy">
            <button
              type="button"
              onClick={() => handleModeChange('greedy')}
              aria-pressed={defaultMode === 'greedy'}
              className={`qa-segmented-btn ${defaultMode === 'greedy' ? 'is-active' : ''}`}
            >
              <Zap size={13.5} />
              <span>Greedy Pass@1</span>
            </button>
            <button
              type="button"
              onClick={() => handleModeChange('majority8')}
              aria-pressed={defaultMode === 'majority8'}
              className={`qa-segmented-btn ${defaultMode === 'majority8' ? 'is-active' : ''}`}
            >
              <Activity size={13.5} />
              <span>Majority@8</span>
            </button>
          </div>
        </div>

        {/* Local Storage History */}
        <div className="qa-flex-between-wrap" style={{ gap: '12px' }}>
          <div style={{ flex: '1 1 220px', minWidth: 0 }}>
            <div style={{ fontSize: '13.5px', fontWeight: 600 }}>
              Local History Storage ({historyItemsCount})
            </div>
            <div style={{ fontSize: '12px', color: 'var(--qa-text-muted)' }}>
              Remove cached query prompts, generated SQL, and metrics from browser storage.
            </div>
          </div>

          {confirmClearHistory ? (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <button
                type="button"
                onClick={handleConfirmClearHistory}
                className="qa-btn-secondary"
                style={{
                  color: 'var(--qa-error)',
                  borderColor: 'var(--qa-error-border)',
                  backgroundColor: 'var(--qa-error-bg)',
                }}
              >
                <Trash2 size={13.5} />
                <span>Confirm Clear</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearHistory(false)}
                className="qa-btn-ghost"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClearHistory(true)}
              disabled={historyItemsCount === 0}
              className="qa-btn-secondary qa-touch-target"
              style={{ color: 'var(--qa-error)' }}
            >
              <Trash2 size={13.5} />
              <span>Clear History</span>
            </button>
          )}
        </div>
      </section>

      {/* Sandbox Security Summary */}
      <section className="qa-surface" style={{ padding: '18px 20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
          <ShieldCheck size={16} color="var(--qa-success)" />
          <h2 style={{ fontSize: '14.5px', fontWeight: 600 }}>Enforced Sandbox Guardrails</h2>
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: '10px',
            fontSize: '12px',
          }}
        >
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 'var(--qa-radius-sm)',
              backgroundColor: 'var(--qa-bg-elevated)',
              border: '1px solid var(--qa-border-subtle)',
            }}
          >
            <div style={{ fontWeight: 600, color: 'var(--qa-text-primary)' }}>
              Default-Deny AST Policy
            </div>
            <div style={{ color: 'var(--qa-text-muted)', marginTop: '2px' }}>
              Only approved SELECT / set operations pass SQLGlot validation.
            </div>
          </div>
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 'var(--qa-radius-sm)',
              backgroundColor: 'var(--qa-bg-elevated)',
              border: '1px solid var(--qa-border-subtle)',
            }}
          >
            <div style={{ fontWeight: 600, color: 'var(--qa-text-primary)' }}>
              Read-Only C Authorizer
            </div>
            <div style={{ color: 'var(--qa-text-muted)', marginTop: '2px' }}>
              SQLite URI ?mode=ro with query_only pragma and table allowlist.
            </div>
          </div>
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 'var(--qa-radius-sm)',
              backgroundColor: 'var(--qa-bg-elevated)',
              border: '1px solid var(--qa-border-subtle)',
            }}
          >
            <div style={{ fontWeight: 600, color: 'var(--qa-text-primary)' }}>
              Strict Runtime Ceilings
            </div>
            <div style={{ color: 'var(--qa-text-muted)', marginTop: '2px' }}>
              2.5s opcode deadline, 4.0s process cap, 5,000-row / 1 MiB limit.
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

import React, { useState, useEffect, useCallback } from 'react';
import {
  ActivePage,
  BackendConnectionStatus,
  DatabaseMetadata,
  InferenceMode,
  ModelChoice,
  TextToSQLResponse,
} from './types';
import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';
import { CommandPalette } from './components/common/CommandPalette';
import { WorkspacePage } from './pages/WorkspacePage';
import { HistoryPage } from './pages/HistoryPage';
import { BenchmarksPage } from './pages/BenchmarksPage';
import { SchemaExplorerPage } from './pages/SchemaExplorerPage';
import { SettingsPage } from './pages/SettingsPage';
import {
  ApiError,
  checkBackendHealth,
  fetchDatabases,
  fetchSchema,
  generateTextToSql,
} from './services/api';
import {
  getStoredHistory,
  getStoredMode,
  saveHistoryItem,
} from './services/storage';

export const App: React.FC = () => {
  // Navigation State
  const [activePage, setActivePage] = useState<ActivePage>('workspace');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);

  // Backend & Database State
  const [connectionStatus, setConnectionStatus] = useState<BackendConnectionStatus>('offline');
  const [apiConfigVersion, setApiConfigVersion] = useState<number>(0);
  const [databases, setDatabases] = useState<string[]>(['test_company']);
  const [selectedDatabase, setSelectedDatabase] = useState<string>('test_company');
  const [schemaMetadata, setSchemaMetadata] = useState<DatabaseMetadata | null>(null);
  const [schemaPromptText, setSchemaPromptText] = useState<string>('');

  // Workspace & Query State
  const [question, setQuestion] = useState<string>('list employee name');
  const [mode, setMode] = useState<InferenceMode>(() => getStoredMode());
  const [modelChoice, setModelChoice] = useState<ModelChoice>('SFT + GRPO (RLVR)');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [lastResponse, setLastResponse] = useState<TextToSQLResponse | null>(null);
  const [editedSql, setEditedSql] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [historyCount, setHistoryCount] = useState<number>(() => getStoredHistory().length);

  const handleApiConfigChange = useCallback(() => {
    setApiConfigVersion(v => v + 1);
  }, []);

  // Global Command Palette shortcut (Cmd+K / Ctrl+K)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Combined Health + Auth Check Poller
  const syncBackendConnection = useCallback(async () => {
    try {
      await checkBackendHealth();
    } catch {
      setConnectionStatus('offline');
      return;
    }

    try {
      const dbs = await fetchDatabases();
      setConnectionStatus('connected');
      if (dbs && dbs.length > 0) {
        setDatabases(dbs);
        setSelectedDatabase(prev => (dbs.includes(prev) ? prev : dbs[0]));
      }
      setError(prev => (prev && prev.includes('Unauthorized (HTTP 401)') ? null : prev));
    } catch (err) {
      if (err instanceof ApiError && err.statusCode === 401) {
        setConnectionStatus('auth_required');
        setError(err.message);
        setSchemaMetadata(null);
        setSchemaPromptText('');
      } else {
        setConnectionStatus('offline');
      }
    }
  }, []);

  useEffect(() => {
    syncBackendConnection();
    const interval = setInterval(syncBackendConnection, 30000);
    return () => clearInterval(interval);
  }, [syncBackendConnection, apiConfigVersion]);

  // Load Schema when selected database changes, connection becomes active, or API config changes
  useEffect(() => {
    let cancelled = false;
    async function loadSchema() {
      if (!selectedDatabase || connectionStatus !== 'connected') {
        if (connectionStatus !== 'connected') {
          setSchemaMetadata(null);
          setSchemaPromptText('');
        }
        return;
      }
      try {
        const schemaRes = await fetchSchema(selectedDatabase);
        if (cancelled) return;
        setSchemaMetadata(schemaRes.metadata);
        setSchemaPromptText(schemaRes.schema_text);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.statusCode === 401) {
          setConnectionStatus('auth_required');
          setError(err.message);
        } else {
          console.warn(`Could not load schema for database "${selectedDatabase}":`, err);
        }
        setSchemaMetadata(null);
        setSchemaPromptText('');
      }
    }
    loadSchema();
    return () => {
      cancelled = true;
    };
  }, [selectedDatabase, connectionStatus, apiConfigVersion]);

  // Refresh history count badge
  const refreshHistoryBadge = useCallback(() => {
    setHistoryCount(getStoredHistory().length);
  }, []);

  // Generate & Execute Query Handler
  const handleGenerate = async () => {
    if (!question.trim()) return;

    setIsLoading(true);
    setError(null);
    setLastResponse(null);
    setEditedSql('');

    const numCandidates = mode === 'majority8' ? 8 : 1;

    try {
      const response = await generateTextToSql({
        question: question.trim(),
        database_id: selectedDatabase,
        num_candidates: numCandidates,
        execute: true,
        model_choice: modelChoice,
      });

      setConnectionStatus('connected');
      setLastResponse(response);
      setEditedSql(response.sql || '');

      saveHistoryItem({
        databaseId: selectedDatabase,
        question: question.trim(),
        sql: response.sql || undefined,
        status: response.status || 'success',
        mode,
        rowCount: response.execution?.row_count,
        latencyMs:
          response.latency_ms?.total ||
          response.latency_ms?.execution ||
          response.latency_ms?.sandbox,
      });
      refreshHistoryBadge();
    } catch (err: unknown) {
      if (err instanceof ApiError && err.statusCode === 401) {
        setConnectionStatus('auth_required');
      } else if (!(err instanceof ApiError)) {
        setConnectionStatus('offline');
      }
      const message = err instanceof Error ? err.message : 'Unknown generation error occurred.';
      setError(message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleClear = () => {
    setQuestion('');
    setLastResponse(null);
    setEditedSql('');
    setError(null);
  };

  const handleLoadQueryIntoWorkspace = (
    loadedQuestion: string,
    loadedDb: string,
    loadedMode: InferenceMode
  ) => {
    setQuestion(loadedQuestion);
    setSelectedDatabase(loadedDb);
    setMode(loadedMode);
    setActivePage('workspace');
    setMobileMenuOpen(false);
  };

  const handleNavigateToWorkspaceWithQuery = (
    initialQuestion: string,
    targetDb: string
  ) => {
    setQuestion(initialQuestion);
    setSelectedDatabase(targetDb);
    setActivePage('workspace');
    setMobileMenuOpen(false);
  };

  const openSettings = () => {
    setActivePage('settings');
    setMobileMenuOpen(false);
  };

  return (
    <div className="qa-app-shell">
      <Sidebar
        activePage={activePage}
        setActivePage={setActivePage}
        collapsed={sidebarCollapsed}
        setCollapsed={setSidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        setMobileOpen={setMobileMenuOpen}
        historyCount={historyCount}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
      />

      <div className="qa-main-column">
        <Header
          activePage={activePage}
          connectionStatus={connectionStatus}
          selectedDatabase={selectedDatabase}
          onOpenSettings={openSettings}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        />

        <main className="qa-main-content">
          {activePage === 'workspace' && (
            <WorkspacePage
              question={question}
              setQuestion={setQuestion}
              selectedDatabase={selectedDatabase}
              setSelectedDatabase={setSelectedDatabase}
              databases={databases}
              mode={mode}
              setMode={setMode}
              modelChoice={modelChoice}
              setModelChoice={setModelChoice}
              onGenerate={handleGenerate}
              isLoading={isLoading}
              onClear={handleClear}
              schemaMetadata={schemaMetadata}
              schemaPromptText={schemaPromptText}
              lastResponse={lastResponse}
              editedSql={editedSql}
              setEditedSql={setEditedSql}
              error={error}
              connectionStatus={connectionStatus}
              onOpenSettings={openSettings}
              onOpenSchemaExplorer={() => {
                setActivePage('schema-explorer');
                setMobileMenuOpen(false);
              }}
            />
          )}

          {activePage === 'history' && (
            <HistoryPage
              onLoadQueryIntoWorkspace={handleLoadQueryIntoWorkspace}
              onRefreshHistoryBadge={refreshHistoryBadge}
            />
          )}

          {activePage === 'benchmarks' && <BenchmarksPage />}

          {activePage === 'schema-explorer' && (
            <SchemaExplorerPage
              databases={databases}
              selectedDatabase={selectedDatabase}
              setSelectedDatabase={setSelectedDatabase}
              metadata={schemaMetadata}
              schemaPromptText={schemaPromptText}
              onNavigateToWorkspaceWithQuery={handleNavigateToWorkspaceWithQuery}
            />
          )}

          {activePage === 'settings' && (
            <SettingsPage
              defaultMode={mode}
              setDefaultMode={setMode}
              onRefreshHistoryBadge={refreshHistoryBadge}
              onApiConfigChange={handleApiConfigChange}
            />
          )}
        </main>
      </div>

      <CommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        activePage={activePage}
        setActivePage={setActivePage}
        databases={databases}
        selectedDatabase={selectedDatabase}
        setSelectedDatabase={setSelectedDatabase}
        mode={mode}
        setMode={setMode}
        modelChoice={modelChoice}
        setModelChoice={setModelChoice}
        onSelectSampleQuestion={q => setQuestion(q)}
      />
    </div>
  );
};

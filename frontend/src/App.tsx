import React, { useState, useEffect, useCallback } from 'react';
import {
  ActivePage,
  DatabaseMetadata,
  InferenceMode,
  ModelChoice,
  TextToSQLResponse,
} from './types';
import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';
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
  getStoredTheme,
  saveHistoryItem,
  setStoredTheme,
} from './services/storage';

export const App: React.FC = () => {
  // Navigation & Theme State
  const [activePage, setActivePage] = useState<ActivePage>('workspace');
  const [theme, setThemeState] = useState<'dark' | 'light'>(() => getStoredTheme());
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Backend & Database State
  const [isBackendOnline, setIsBackendOnline] = useState<boolean>(false);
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

  // Apply theme to document element
  const handleSetTheme = (newTheme: 'dark' | 'light') => {
    setThemeState(newTheme);
    setStoredTheme(newTheme);
  };

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Health Check Poller
  const checkHealth = useCallback(async () => {
    try {
      await checkBackendHealth();
      setIsBackendOnline(true);
    } catch {
      setIsBackendOnline(false);
    }
  }, []);

  useEffect(() => {
    checkHealth();
    const interval = setInterval(checkHealth, 30000);
    return () => clearInterval(interval);
  }, [checkHealth, apiConfigVersion]);

  // Load Database List on Mount, when Backend comes online, or when API config changes
  useEffect(() => {
    let cancelled = false;
    async function loadDatabases() {
      try {
        const dbs = await fetchDatabases();
        if (cancelled) return;
        if (dbs && dbs.length > 0) {
          setDatabases(dbs);
          setSelectedDatabase(prev => (dbs.includes(prev) ? prev : dbs[0]));
        }
        setError(prev => (prev && prev.includes('Unauthorized (HTTP 401)') ? null : prev));
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.statusCode === 401) {
          setError(err.message);
        } else {
          console.warn('Could not fetch databases list:', err);
        }
      }
    }
    loadDatabases();
    return () => {
      cancelled = true;
    };
  }, [isBackendOnline, apiConfigVersion]);

  // Load Schema when selected database changes, backend reconnects, or API config changes
  useEffect(() => {
    let cancelled = false;
    async function loadSchema() {
      if (!selectedDatabase) return;
      try {
        const schemaRes = await fetchSchema(selectedDatabase);
        if (cancelled) return;
        setSchemaMetadata(schemaRes.metadata);
        setSchemaPromptText(schemaRes.schema_text);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.statusCode === 401) {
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
  }, [selectedDatabase, isBackendOnline, apiConfigVersion]);

  // Refresh history count badge
  const refreshHistoryBadge = useCallback(() => {
    setHistoryCount(getStoredHistory().length);
  }, []);

  // Generate & Execute Query Handler
  const handleGenerate = async () => {
    if (!question.trim()) return;

    setIsLoading(true);
    setError(null);

    const numCandidates = mode === 'majority8' ? 8 : 1;

    try {
      const response = await generateTextToSql({
        question: question.trim(),
        database_id: selectedDatabase,
        num_candidates: numCandidates,
        execute: true,
        model_choice: modelChoice,
      });

      setLastResponse(response);
      setEditedSql(response.sql || '');

      // Persist to local storage history
      saveHistoryItem({
        databaseId: selectedDatabase,
        question: question.trim(),
        sql: response.sql || undefined,
        status: (response.status as any) || 'success',
        mode,
        rowCount: response.execution?.row_count,
        latencyMs: response.latency_ms?.total || response.latency_ms?.execution || response.latency_ms?.sandbox,
      });
      refreshHistoryBadge();
    } catch (err: unknown) {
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

  // Cross-page navigation handlers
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

  return (
    <div className="qa-app-shell">
      {/* Collapsible Left Sidebar / Mobile Slide-Over Drawer */}
      <Sidebar
        activePage={activePage}
        setActivePage={setActivePage}
        collapsed={sidebarCollapsed}
        setCollapsed={setSidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        setMobileOpen={setMobileMenuOpen}
        historyCount={historyCount}
      />

      {/* Main Layout Area */}
      <div className="qa-main-column">
        {/* Top Sticky Header */}
        <Header
          activePage={activePage}
          theme={theme}
          setTheme={handleSetTheme}
          isBackendOnline={isBackendOnline}
          selectedDatabase={selectedDatabase}
          onOpenSettings={() => {
            setActivePage('settings');
            setMobileMenuOpen(false);
          }}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        {/* Page Content Container */}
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
              theme={theme}
              setTheme={handleSetTheme}
              defaultMode={mode}
              setDefaultMode={setMode}
              onRefreshHistoryBadge={refreshHistoryBadge}
              onApiConfigChange={handleApiConfigChange}
            />
          )}
        </main>
      </div>
    </div>
  );
};

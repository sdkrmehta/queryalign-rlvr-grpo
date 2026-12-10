import {
  DatabasesResponse,
  GenerationJobCreateResponse,
  GenerationJobStatusResponse,
  HealthResponse,
  ReadyResponse,
  SchemaResponse,
  TextToSQLRequest,
  TextToSQLResponse,
} from '../types';
import { getStoredApiBaseUrl, getStoredApiToken } from './storage';

// Same-origin relative URLs by default (Vite proxy in dev, FastAPI static serving in production).
// Set VITE_API_URL at build time or configure a runtime URL in Settings when deploying to Render.
const BUILD_TIME_API_BASE = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');

export function getBuildTimeApiBase(): string {
  return BUILD_TIME_API_BASE;
}

export function getApiBase(): string {
  return getStoredApiBaseUrl() || BUILD_TIME_API_BASE;
}

function buildHeaders(includeJsonContentType = true, includeAuth = true): Record<string, string> {
  const headers: Record<string, string> = {};
  if (includeJsonContentType) {
    headers['Content-Type'] = 'application/json';
  }
  if (includeAuth) {
    const token = getStoredApiToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  }
  const base = getApiBase();
  if (base.toLowerCase().includes('ngrok')) {
    headers['ngrok-skip-browser-warning'] = 'true';
  }
  return headers;
}

function formatUnreachableError(fallback: string): string {
  const base = getApiBase();
  if (base && typeof window !== 'undefined' && window.location?.origin) {
    try {
      const targetOrigin = new URL(base, window.location.origin).origin;
      if (targetOrigin !== window.location.origin) {
        return `${fallback} Check that the backend is running and allows "${window.location.origin}" in CORS_ORIGINS (or click Reset for Same-Origin).`;
      }
    } catch {
      // Ignore URL parse error and fall back to base message.
    }
  }
  return fallback;
}

async function parseErrorDetail(res: Response, fallback: string): Promise<string> {
  const errorText = await res.text();
  if (res.status === 401) {
    return 'Unauthorized (HTTP 401): Set the matching API Auth Token in Settings.';
  }
  try {
    const parsed = JSON.parse(errorText);
    if (parsed && typeof parsed.detail === 'string' && parsed.detail.trim()) {
      return parsed.detail;
    }
  } catch {
    if (errorText.trim()) {
      return errorText.slice(0, 300);
    }
  }
  return fallback;
}

export class ApiError extends Error {
  constructor(public statusCode: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function checkBackendHealth(): Promise<HealthResponse> {
  try {
    const res = await fetch(`${getApiBase()}/health`, {
      method: 'GET',
      headers: buildHeaders(false, false),
    });
    if (!res.ok) {
      throw new ApiError(res.status, `Health check returned HTTP ${res.status}`);
    }
    const data: HealthResponse = await res.json();
    if (!data || data.status !== 'ok') {
      throw new Error('Unexpected health probe response.');
    }
    return data;
  } catch (err: unknown) {
    if (err instanceof ApiError) throw err;
    throw new Error(formatUnreachableError('FastAPI serving backend is unreachable.'));
  }
}

export async function checkBackendReady(): Promise<ReadyResponse> {
  try {
    const res = await fetch(`${getApiBase()}/ready`, {
      method: 'GET',
      headers: buildHeaders(false, false),
    });
    if (!res.ok && res.status !== 503) {
      throw new ApiError(res.status, `Readiness probe returned HTTP ${res.status}`);
    }
    return await res.json();
  } catch (err: unknown) {
    if (err instanceof ApiError) throw err;
    throw new Error(formatUnreachableError('FastAPI readiness probe is unreachable.'));
  }
}

export async function fetchDatabases(): Promise<string[]> {
  try {
    const res = await fetch(`${getApiBase()}/databases`, {
      method: 'GET',
      headers: buildHeaders(false),
    });
    if (!res.ok) {
      const detail = await parseErrorDetail(res, `Database listing returned HTTP ${res.status}`);
      throw new ApiError(res.status, detail);
    }
    const data: DatabasesResponse = await res.json();
    return data.databases || [];
  } catch (err: unknown) {
    if (err instanceof ApiError) throw err;
    throw new Error(formatUnreachableError('Unable to fetch approved database registry from backend.'));
  }
}

export async function fetchSchema(databaseId: string): Promise<SchemaResponse> {
  try {
    const res = await fetch(`${getApiBase()}/databases/${encodeURIComponent(databaseId)}/schema`, {
      method: 'GET',
      headers: buildHeaders(false),
    });
    if (!res.ok) {
      const detail = await parseErrorDetail(res, `Schema fetch failed with HTTP ${res.status}`);
      throw new ApiError(res.status, detail);
    }
    return await res.json();
  } catch (err: unknown) {
    if (err instanceof ApiError) throw err;
    throw new Error(`Failed to load schema metadata for database "${databaseId}".`);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function generateTextToSqlSync(request: TextToSQLRequest): Promise<TextToSQLResponse> {
  const res = await fetch(`${getApiBase()}/generate`, {
    method: 'POST',
    headers: buildHeaders(true),
    body: JSON.stringify(request),
  });
  if (!res.ok) {
    const detail = await parseErrorDetail(res, `Generation request failed with HTTP ${res.status}`);
    throw new ApiError(res.status, detail);
  }
  return await res.json();
}

export async function generateTextToSql(
  request: TextToSQLRequest,
  options?: { pollIntervalMs?: number; maxWaitMs?: number }
): Promise<TextToSQLResponse> {
  const pollIntervalMs = options?.pollIntervalMs ?? 1000;
  const maxWaitMs = options?.maxWaitMs ?? 600_000;
  const base = getApiBase();

  try {
    const createRes = await fetch(`${base}/generate/jobs`, {
      method: 'POST',
      headers: buildHeaders(true),
      body: JSON.stringify(request),
    });

    // Fall back gracefully if pointed at an older backend without /generate/jobs.
    if (createRes.status === 404 || createRes.status === 405) {
      return await generateTextToSqlSync(request);
    }

    if (!createRes.ok) {
      const detail = await parseErrorDetail(createRes, `Generation request failed with HTTP ${createRes.status}`);
      throw new ApiError(createRes.status, detail);
    }

    const job: GenerationJobCreateResponse = await createRes.json();
    const deadline = Date.now() + maxWaitMs;
    let transientErrors = 0;

    while (Date.now() < deadline) {
      await sleep(pollIntervalMs);
      try {
        const pollRes = await fetch(`${base}/generate/jobs/${encodeURIComponent(job.job_id)}`, {
          method: 'GET',
          headers: buildHeaders(false),
        });

        if (!pollRes.ok) {
          const detail = await parseErrorDetail(pollRes, `Job poll returned HTTP ${pollRes.status}`);
          if (pollRes.status >= 500 && transientErrors < 3) {
            transientErrors += 1;
            continue;
          }
          throw new ApiError(pollRes.status, detail);
        }

        transientErrors = 0;
        const jobStatus: GenerationJobStatusResponse = await pollRes.json();
        if (jobStatus.status === 'completed' && jobStatus.result) {
          return jobStatus.result;
        }
        if (jobStatus.status === 'failed') {
          throw new ApiError(
            jobStatus.status_code ?? 500,
            jobStatus.error || 'Text-to-SQL generation failed.'
          );
        }
      } catch (pollErr: unknown) {
        if (pollErr instanceof ApiError) throw pollErr;
        if (transientErrors < 3) {
          transientErrors += 1;
          continue;
        }
        throw new Error('Lost connection to FastAPI backend while polling generation job.');
      }
    }

    throw new ApiError(504, 'Generation timed out while waiting for local inference.');
  } catch (err: unknown) {
    if (err instanceof ApiError) throw err;
    throw new Error(err instanceof Error ? err.message : 'Text-to-SQL generation failed.');
  }
}

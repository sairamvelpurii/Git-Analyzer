import type { ApiErrorResponse, ApiSuccessResponse } from '@/types/api';

/**
 * Lightweight REST API Client (`fetch` wrapper)
 *
 * Centralizes base URL resolution (`VITE_API_BASE_URL`), JSON serialization,
 * JWT Bearer header attachment, and structured error normalization.
 */

function resolveApiBaseUrl(): string {
  const raw = (
    import.meta.env.VITE_API_BASE_URL ||
    import.meta.env.VITE_API_URL ||
    'http://localhost:3001/api'
  )
    .trim()
    .replace(/\/+$/, '');

  // If a bare hosting origin is supplied (e.g. https://gitanalyzer-api.onrender.com),
  // automatically mount `/api` so REST calls resolve cleanly.
  if (/^https?:\/\/[^/]+$/i.test(raw)) {
    return `${raw}/api`;
  }
  return raw;
}

const BASE_URL = resolveApiBaseUrl();

export function getApiBaseUrl(): string {
  return BASE_URL;
}

const TOKEN_STORAGE_KEY = 'git_analyzer_jwt_token';

export class ApiClientError extends Error {
  status: number;
  code: string;
  details: Array<{ field: string; message: string }>;
  isNetworkError: boolean;

  constructor({
    status,
    code,
    message,
    details = [],
    isNetworkError = false,
  }: {
    status: number;
    code: string;
    message: string;
    details?: Array<{ field: string; message: string }>;
    isNetworkError?: boolean;
  }) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.isNetworkError = isNetworkError;
  }
}

export function getStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage restrictions
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<ApiSuccessResponse<T>> {
  const token = getStoredToken();
  const headers = new Headers(options.headers);
  headers.set('Accept', 'application/json');

  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiClientError({
      status: 0,
      code: 'NETWORK_UNAVAILABLE',
      message: `Could not reach the backend server (${BASE_URL}). Verify the backend is running and reachable.`,
      isNetworkError: true,
    });
  }

  let payload: ApiSuccessResponse<T> | ApiErrorResponse | null = null;
  try {
    payload = (await response.json()) as ApiSuccessResponse<T> | ApiErrorResponse;
  } catch {
    payload = null;
  }

  if (!response.ok || !payload || !payload.success) {
    const errBody = payload && !payload.success ? payload.error : null;
    const details = errBody?.details || [];
    const detailText = details.map((d) => d.message).filter(Boolean).join('. ');
    const baseMsg = errBody?.message || `Request failed with status ${response.status}`;
    const fullMessage = detailText ? `${baseMsg}: ${detailText}` : baseMsg;
    throw new ApiClientError({
      status: response.status,
      code: errBody?.code || 'HTTP_ERROR',
      message: fullMessage,
      details,
    });
  }

  return payload;
}

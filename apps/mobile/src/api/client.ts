import type { z } from 'zod';
import { apiErrorBody, refreshResponse } from '@uposhom/shared';
import { getLang } from '../i18n/lang';
import { useSession } from '../store/session';
import { API_URL, USE_MOCK } from './config';
import { mockRequest } from './mock/server';

export class ApiError extends Error {
  status: number;
  code: string;
  retryAfterSeconds?: number;
  /** Extra structured detail, e.g. NEEDS_MANUAL_INPUT: [{ index, reasons }]. */
  details?: unknown;
  constructor(
    status: number,
    code: string,
    message?: string,
    retryAfterSeconds?: number,
    details?: unknown,
  ) {
    super(message ?? code);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
    this.details = details;
  }
  get isNetwork() {
    return this.status === 0;
  }
}

export interface UploadFile {
  uri: string;
  name: string;
  type: string;
}

export interface RequestOptions<T> {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  /** Multipart upload of one file (prescription, report or voice recording). */
  upload?: { field: string; file: UploadFile; fields?: Record<string, string> };
  schema?: z.ZodType<T>;
  /** Skip the Authorization header (sign-in calls). */
  anon?: boolean;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

const BASE = '/api/v1';

function buildUrl(path: string, query?: RequestOptions<unknown>['query']): string {
  const qs = query
    ? Object.entries(query)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
        .join('&')
    : '';
  return `${API_URL}${BASE}${path}${qs ? `?${qs}` : ''}`;
}

interface RawResult {
  status: number;
  json: unknown;
}

function parseJson(text: string): unknown {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

/**
 * React Native's XMLHttpRequest streams `{ uri, name, type }` multipart parts directly through
 * OkHttp, bypassing Expo's WinterCG fetch polyfill which rejects React Native file descriptors.
 */
function sendMultipartXhr(
  url: string,
  method: string,
  headers: Record<string, string>,
  form: FormData,
  timeoutMs: number,
): Promise<RawResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    xhr.timeout = timeoutMs;
    for (const [k, v] of Object.entries(headers)) {
      if (k.toLowerCase() !== 'content-type') xhr.setRequestHeader(k, v);
    }
    xhr.onload = () => {
      if (xhr.status === 0) reject(new Error('network'));
      else resolve({ status: xhr.status, json: parseJson(xhr.responseText ?? '') });
    };
    xhr.onerror = () => reject(new Error('network'));
    xhr.ontimeout = () => reject(new Error('timeout'));
    xhr.onabort = () => reject(new Error('abort'));
    xhr.send(form);
  });
}

async function send(opts: RequestOptions<unknown>, token: string | null): Promise<RawResult> {
  const method = opts.method ?? 'GET';

  if (USE_MOCK) {
    return mockRequest({
      method,
      path: opts.path,
      query: opts.query ?? {},
      body: opts.body,
      upload: opts.upload,
      token,
    });
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
    // The app language, so server-written text can follow it.
    'Accept-Language': getLang(),
    ...opts.headers,
  };
  if (token && !opts.anon) headers.Authorization = `Bearer ${token}`;

  const url = buildUrl(opts.path, opts.query);
  const timeoutMs = opts.timeoutMs ?? (opts.upload ? 90_000 : 30_000);

  if (opts.upload) {
    const form = new FormData();
    const hasRnFormParts =
      typeof (form as unknown as { getParts?: unknown }).getParts === 'function';
    if (hasRnFormParts && typeof XMLHttpRequest !== 'undefined') {
      const { uri, name, type } = opts.upload.file;
      form.append(opts.upload.field, { uri, name, type } as unknown as Blob);
      for (const [k, v] of Object.entries(opts.upload.fields ?? {})) form.append(k, v);
      try {
        return await sendMultipartXhr(url, method, headers, form, timeoutMs);
      } catch {
        throw new ApiError(0, 'NETWORK', 'network');
      }
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let body: BodyInit | undefined;
    if (opts.upload) {
      const form = new FormData();
      const fileRes = await fetch(opts.upload.file.uri, { signal: controller.signal });
      const blob = await fileRes.blob();
      form.append(opts.upload.field, blob, opts.upload.file.name);
      for (const [k, v] of Object.entries(opts.upload.fields ?? {})) form.append(k, v);
      body = form;
    } else if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(opts.body);
    }

    const res = await fetch(url, {
      method,
      headers,
      body,
      signal: controller.signal,
    });
    const text = await res.text();
    return { status: res.status, json: parseJson(text) };
  } catch {
    throw new ApiError(0, 'NETWORK', 'network');
  } finally {
    clearTimeout(timer);
  }
}

let refreshing: Promise<boolean> | null = null;

/** One refresh at a time. Needs no Applink call, so an elderly user is never pushed into a paid OTP. */
async function refreshSession(): Promise<boolean> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const { refreshToken, setTokens, clear, user } = useSession.getState();
    if (!refreshToken) {
      await clear();
      return false;
    }
    // A member's connected phone has its own refresh (it is not an account).
    const path = user?.role === 'FAMILY_MEMBER' ? '/auth/member/refresh' : '/auth/refresh';
    try {
      const res = await send({ method: 'POST', path, body: { refreshToken }, anon: true }, null);
      const parsed = refreshResponse.safeParse(res.json);
      if (res.status === 200 && parsed.success) {
        await setTokens(parsed.data.token, parsed.data.refreshToken);
        return true;
      }
      // A rejected refresh token means this session is over. A network error keeps it.
      if (res.status === 401 || res.status === 403) await clear();
      return false;
    } catch {
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function request<T = unknown>(opts: RequestOptions<T>): Promise<T> {
  const token = useSession.getState().accessToken;
  let res = await send(opts, token);

  if (res.status === 401 && !opts.anon) {
    const ok = await refreshSession();
    if (ok) res = await send(opts, useSession.getState().accessToken);
  }

  if (res.status >= 200 && res.status < 300) {
    if (!opts.schema) return res.json as T;
    const parsed = opts.schema.safeParse(res.json);
    if (!parsed.success) throw new ApiError(res.status, 'BAD_RESPONSE', parsed.error.message);
    return parsed.data;
  }

  const err = apiErrorBody.safeParse(res.json);
  if (err.success) {
    throw new ApiError(
      res.status,
      err.data.error.code,
      err.data.error.message,
      err.data.error.retryAfterSeconds,
      err.data.error.details,
    );
  }
  throw new ApiError(res.status, res.status === 401 ? 'UNAUTHORIZED' : 'HTTP_ERROR');
}

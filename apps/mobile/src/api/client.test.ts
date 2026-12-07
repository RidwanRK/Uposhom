import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./config', () => ({
  API_URL: 'https://api.example.test',
  USE_MOCK: false,
}));

vi.mock('../store/session', () => ({
  useSession: {
    getState: () => ({
      accessToken: 'tok-test',
      refreshToken: null,
      user: null,
      setTokens: vi.fn(),
      clear: vi.fn(),
    }),
  },
}));

vi.mock('../i18n/lang', () => ({
  getLang: () => 'bn',
}));

vi.mock('./mock/server', () => ({
  mockRequest: vi.fn(),
}));

import { ApiError, request } from './client';

describe('mobile api client multipart upload transport', () => {
  const originalFetch = globalThis.fetch;
  const originalFormData = globalThis.FormData;
  const originalXhr = globalThis.XMLHttpRequest;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    globalThis.FormData = originalFormData;
    globalThis.XMLHttpRequest = originalXhr;
    vi.restoreAllMocks();
  });

  it('sends React Native multipart uploads via XMLHttpRequest instead of fetch', async () => {
    const fetchSpy = vi.fn(() => {
      throw new Error('Expo fetch would reject { uri, name, type }');
    });
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    class RnFormData {
      parts: Array<[string, unknown]> = [];
      append(k: string, v: unknown) {
        this.parts.push([k, v]);
      }
      getParts() {
        return this.parts;
      }
    }
    globalThis.FormData = RnFormData as unknown as typeof FormData;

    const sent: {
      method?: string;
      url?: string;
      timeout?: number;
      headers: Record<string, string>;
      body?: RnFormData;
    } = { headers: {} };

    class FakeXhr {
      status = 200;
      responseText = JSON.stringify({ transcript: 'সকালের নাপা' });
      timeout = 0;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      ontimeout: (() => void) | null = null;
      onabort: (() => void) | null = null;
      open(method: string, url: string) {
        sent.method = method;
        sent.url = url;
      }
      setRequestHeader(k: string, v: string) {
        sent.headers[k] = v;
      }
      send(body: RnFormData) {
        sent.timeout = this.timeout;
        sent.body = body;
        this.onload?.();
      }
    }
    globalThis.XMLHttpRequest = FakeXhr as unknown as typeof XMLHttpRequest;

    const res = await request<{ transcript: string }>({
      method: 'POST',
      path: '/voice/transcribe',
      headers: { 'Content-Type': 'application/json' },
      upload: {
        field: 'audio',
        file: { uri: 'file:///cache/voice.m4a', name: 'voice.m4a', type: 'audio/mp4' },
        fields: { profileId: 'prf_1' },
      },
    });

    expect(res).toEqual({ transcript: 'সকালের নাপা' });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(sent.method).toBe('POST');
    expect(sent.url).toBe('https://api.example.test/api/v1/voice/transcribe');
    expect(sent.timeout).toBe(90_000);
    expect(sent.headers.Authorization).toBe('Bearer tok-test');
    expect(sent.headers['Accept-Language']).toBe('bn');
    expect(sent.headers['Content-Type']).toBeUndefined();
    expect(sent.body?.parts).toEqual([
      ['audio', { uri: 'file:///cache/voice.m4a', name: 'voice.m4a', type: 'audio/mp4' }],
      ['profileId', 'prf_1'],
    ]);
  });

  it('maps XHR transport failure or timeout to ApiError(0, NETWORK) and preserves HTTP 503 AI_UNAVAILABLE', async () => {
    class RnFormData {
      parts: Array<[string, unknown]> = [];
      append(k: string, v: unknown) {
        this.parts.push([k, v]);
      }
      getParts() {
        return this.parts;
      }
    }
    globalThis.FormData = RnFormData as unknown as typeof FormData;

    class FailingXhr {
      status = 0;
      responseText = '';
      timeout = 0;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      ontimeout: (() => void) | null = null;
      onabort: (() => void) | null = null;
      open() {}
      setRequestHeader() {}
      send() {
        this.ontimeout?.();
      }
    }
    globalThis.XMLHttpRequest = FailingXhr as unknown as typeof XMLHttpRequest;

    await expect(
      request({
        method: 'POST',
        path: '/prescriptions/upload-and-parse',
        upload: {
          field: 'file',
          file: { uri: 'file:///cache/rx.webp', name: 'capture.webp', type: 'image/webp' },
        },
      }),
    ).rejects.toMatchObject({ status: 0, code: 'NETWORK', isNetwork: true });

    class AiDownXhr extends FailingXhr {
      override status = 503;
      override responseText = JSON.stringify({ success: false, error: { code: 'AI_UNAVAILABLE' } });
      override send() {
        this.onload?.();
      }
    }
    globalThis.XMLHttpRequest = AiDownXhr as unknown as typeof XMLHttpRequest;

    await expect(
      request({
        method: 'POST',
        path: '/voice/transcribe',
        upload: {
          field: 'audio',
          file: { uri: 'file:///cache/voice.m4a', name: 'voice.m4a', type: 'audio/mp4' },
        },
      }),
    ).rejects.toSatisfy(
      (e: unknown) =>
        e instanceof ApiError && e.status === 503 && e.code === 'AI_UNAVAILABLE' && !e.isNetwork,
    );
  });

  it('converts URI uploads to Blob on non-RN FormData environments', async () => {
    class WebFormData {
      parts: Array<[string, unknown, string?]> = [];
      append(k: string, v: unknown, filename?: string) {
        this.parts.push([k, v, filename]);
      }
    }
    globalThis.FormData = WebFormData as unknown as typeof FormData;

    const fakeBlob = new Blob(['webp-bytes'], { type: 'image/webp' });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ blob: async () => fakeBlob })
      .mockResolvedValueOnce({
        status: 200,
        text: async () => JSON.stringify({ draftPrescriptionId: 'pre_1' }),
      });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const res = await request<{ draftPrescriptionId: string }>({
      method: 'POST',
      path: '/prescriptions/upload-and-parse',
      upload: {
        field: 'file',
        file: { uri: 'blob:http://localhost/123', name: 'capture.webp', type: 'image/webp' },
      },
    });

    expect(res).toEqual({ draftPrescriptionId: 'pre_1' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const body = fetchMock.mock.calls[1]?.[1]?.body as WebFormData;
    expect(body.parts[0]).toEqual(['file', fakeBlob, 'capture.webp']);
  });
});

import { afterEach, describe, expect, it } from 'vitest';
import appConfig from '../../app.config';

const KEYS = [
  'EXPO_PUBLIC_API_URL',
  'EXPO_PUBLIC_USE_MOCK',
  'EAS_PROJECT_ID',
  'EXPO_PUBLIC_EAS_PROJECT_ID',
  'GOOGLE_MAPS_API_KEY',
  'GOOGLE_SERVICES_JSON',
] as const;

const saved: Record<string, string | undefined> = {};
for (const k of KEYS) saved[k] = process.env[k];

afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe('mobile app.config.ts', () => {
  it('wires API URL, mock flag, EAS projectId, FCM file and Google Maps key from env', () => {
    process.env.EXPO_PUBLIC_API_URL = 'https://uposhom.duckdns.org';
    process.env.EXPO_PUBLIC_USE_MOCK = '0';
    process.env.EAS_PROJECT_ID = '00000000-0000-0000-0000-000000000000';
    process.env.GOOGLE_MAPS_API_KEY = 'test-maps-key';
    process.env.GOOGLE_SERVICES_JSON = './google-services.json';

    const cfg = appConfig({ config: {} as never, projectRoot: '', staticConfigPath: null, packageJsonPath: null });
    expect(cfg.extra).toEqual({
      apiUrl: 'https://uposhom.duckdns.org',
      useMock: '0',
      eas: { projectId: '00000000-0000-0000-0000-000000000000' },
    });
    expect(cfg.android?.googleServicesFile).toBe('./google-services.json');
    expect(cfg.plugins).toContainEqual([
      'react-native-maps',
      { androidGoogleMapsApiKey: 'test-maps-key' },
    ]);
  });
});

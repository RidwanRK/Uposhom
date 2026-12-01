import { ApiError } from '../api/client';
import { bn, type TFn } from '../i18n';
import { errorMessage } from './errors';

type AuthErrKey = keyof typeof bn.auth.errors;

/** The server's error code, or SERVICE_TROUBLE for anything that is not an API error. */
export function authErrorCode(e: unknown): string {
  return e instanceof ApiError ? e.code : 'SERVICE_TROUBLE';
}

/** Plain-language text for a sign-up, sign-in or reset error. Never a raw code. */
export function authErrorText(e: unknown, t: TFn): string {
  if (e instanceof ApiError && !e.isNetwork && e.code in bn.auth.errors) {
    const key = e.code as AuthErrKey;
    if (key === 'ACCOUNT_LOCKED') {
      const min = Math.max(1, Math.ceil((e.retryAfterSeconds ?? 900) / 60));
      return t('auth.errors.ACCOUNT_LOCKED', { min });
    }
    return t(`auth.errors.${key}`);
  }
  return errorMessage(e, t);
}

export const isAccountExists = (code: string) =>
  code === 'ACCOUNT_EXISTS_FAMILY' || code === 'ACCOUNT_EXISTS_PHARMACY';

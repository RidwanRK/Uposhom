import { describe, expect, it } from 'vitest';
import { onboardingPlanForRole } from './onboarding';

describe('onboardingPlanForRole', () => {
  it('asks pharmacy owners only for notifications and skips battery/exact-alarm setup', () => {
    expect(onboardingPlanForRole('PHARMACY_OWNER')).toEqual({
      permissions: ['notifications'],
      needsBatterySetup: false,
    });
  });

  it('asks family accounts for notifications, camera, microphone, and battery setup', () => {
    expect(onboardingPlanForRole('FAMILY_ADMIN')).toEqual({
      permissions: ['notifications', 'camera', 'microphone'],
      needsBatterySetup: true,
    });
    expect(onboardingPlanForRole('FAMILY_MEMBER')).toEqual({
      permissions: ['notifications', 'camera', 'microphone'],
      needsBatterySetup: true,
    });
    expect(onboardingPlanForRole(undefined)).toEqual({
      permissions: ['notifications', 'camera', 'microphone'],
      needsBatterySetup: true,
    });
  });
});

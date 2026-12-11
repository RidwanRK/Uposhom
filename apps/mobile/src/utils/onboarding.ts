export type PermissionKey = 'notifications' | 'camera' | 'microphone';

export interface RoleOnboardingPlan {
  permissions: PermissionKey[];
  needsBatterySetup: boolean;
}

/**
 * Pharmacy accounts only need push notifications for incoming orders — they have no prescription
 * camera scan, voice symptom input, or local exact-alarm dose reminders.
 */
export function onboardingPlanForRole(role: string | undefined): RoleOnboardingPlan {
  if (role === 'PHARMACY_OWNER') {
    return { permissions: ['notifications'], needsBatterySetup: false };
  }
  return {
    permissions: ['notifications', 'camera', 'microphone'],
    needsBatterySetup: true,
  };
}

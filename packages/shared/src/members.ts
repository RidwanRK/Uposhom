import { z } from 'zod';

/**
 * A family member's own phone. The admin makes a one-time code on the member's page; the member
 * types it on their phone ("I'm a family member") and that phone is signed in as the member: no
 * email, password or number. The server lets it see only that member, plus the members the admin
 * picked, read only (marking their own doses is the one thing it can change).
 */

/** Six digits, valid for MEMBER_CODE_MINUTES. */
export const MEMBER_CODE = /^\d{6}$/;
export const MEMBER_CODE_MINUTES = 15;

export const memberDevice = z.object({
  id: z.string(),
  /** PENDING: the code was made and not used yet. CONNECTED: a phone signed in with it. */
  status: z.enum(['PENDING', 'CONNECTED']),
  /** Other members this phone may also see. */
  alsoSees: z.array(z.string()),
  createdAt: z.string(),
  pairedAt: z.string().nullable(),
  lastSeenAt: z.string().nullable(),
});
export type MemberDevice = z.infer<typeof memberDevice>;

export const memberDevicesResponse = z.object({ devices: z.array(memberDevice) });

/** POST /profiles/:id/member-devices */
export const createMemberCodeBody = z.object({
  alsoSees: z.array(z.string().min(1)).max(10).default([]),
});
export const createMemberCodeResponse = z.object({
  device: memberDevice,
  code: z.string().regex(MEMBER_CODE),
  expiresAt: z.string(),
});
export type CreateMemberCodeResponse = z.infer<typeof createMemberCodeResponse>;

/** PUT /member-devices/:id */
export const updateMemberDeviceBody = z.object({
  alsoSees: z.array(z.string().min(1)).max(10),
});

/** POST /auth/member/pair: answered with an authSessionResponse whose role is FAMILY_MEMBER. */
export const memberPairBody = z.object({ code: z.string().regex(MEMBER_CODE) });

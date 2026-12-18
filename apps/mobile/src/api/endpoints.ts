import { z } from 'zod';
import {
  accountSettings,
  alertsResponse,
  authSessionResponse,
  appointment,
  appointmentsResponse,
  caasInitiateResponse,
  caasVerifyResponse,
  circleResponse,
  confirmResponse,
  createMemberCodeResponse,
  doctorSummaryResponse,
  doseActionResponse,
  drugSearchResponse,
  entitlementsResponse,
  genericsResponse,
  insightsResponse,
  journalResponse,
  loginResponse,
  memberDevicesResponse,
  myPharmacyResponse,
  okResponse,
  otpRequestResponse,
  placeAutocompleteResponse,
  placeLocationResponse,
  prescriptionSummary,
  prescriptionsResponse,
  quickDoseResponse,
  attachablePrescriptionsResponse,
  customerOrder,
  customerOrdersResponse,
  orderQuoteResponse,
  pharmacyDashboard,
  pharmacyOrder,
  pharmacyOrdersResponse,
  profile,
  reportDetail,
  reportListResponse,
  setStockManyResponse,
  stockMatchResponse,
  stepUpVerifyResponse,
  subscribeOtpRequestResponse,
  subscriptionStatusResponse,
  todayDosesResponse,
  tracesResponse,
  speechResponse,
  transcribeResponse,
  uploadAndParseResponse,
  voiceQueryResponse,
  type AccountType,
  type AppointmentBody,
  type CaasPurpose,
  type ConfirmItem,
  type CreateOrderBody,
  type OrderQuoteBody,
  type PlaceAutocompleteBody,
  type PlaceLocationBody,
  type DeclineReason,
  type FailReason,
  type DoseActionBody,
  type LinkRole,
  type MealTimes,
  type SetStockManyBody,
  type PrescriptionClinicalNotes,
  type QuickDoseBody,
  type StockStatus,
  type StoreProfile,
} from '@uposhom/shared';
import { request, type UploadFile } from './client';

export interface SignupForm {
  email: string;
  accountType: AccountType;
  name: string;
  password: string;
}

/** One typed function per endpoint, all validated with the zod schemas from packages/shared. */
export const api = {
  auth: {
    /** Sign-up step 1: the form. Emails the code unless the address already has an account. */
    requestSignup: (form: SignupForm) =>
      request({
        method: 'POST',
        path: '/auth/signup/request',
        body: form,
        schema: otpRequestResponse,
        anon: true,
      }),
    /** Sign-up step 2: the same form plus the code. Creates the account and signs in. */
    verifySignup: (form: SignupForm, otp: string) =>
      request({
        method: 'POST',
        path: '/auth/signup/verify',
        body: { ...form, otp },
        schema: authSessionResponse,
        anon: true,
      }),
    /** Password sign-in. A known device gets a session; a new one gets an emailed code. */
    login: (email: string, password: string, deviceToken?: string) =>
      request({
        method: 'POST',
        path: '/auth/login',
        body: { email, password, ...(deviceToken ? { deviceToken } : {}) },
        schema: loginResponse,
        anon: true,
      }),
    verifyLogin: (email: string, otp: string) =>
      request({
        method: 'POST',
        path: '/auth/login/verify',
        body: { email, otp },
        schema: authSessionResponse,
        anon: true,
      }),
    requestPasswordReset: (email: string) =>
      request({
        method: 'POST',
        path: '/auth/password/reset/request',
        body: { email },
        schema: otpRequestResponse,
        anon: true,
      }),
    verifyPasswordReset: (email: string, otp: string, password: string) =>
      request({
        method: 'POST',
        path: '/auth/password/reset/verify',
        body: { email, otp, password },
        schema: authSessionResponse,
        anon: true,
      }),
    /** The server revokes the session by its refresh token. */
    logout: (refreshToken?: string | null) =>
      request({
        method: 'POST',
        path: '/auth/logout',
        body: { refreshToken: refreshToken ?? '' },
        anon: true,
        schema: okResponse,
      }),
    /** A family member's own phone signs in with the admin's 6-digit code. No account needed. */
    memberPair: (code: string) =>
      request({
        method: 'POST',
        path: '/auth/member/pair',
        body: { code },
        schema: authSessionResponse,
        anon: true,
      }),
    /** A member's phone disconnects itself: the admin can connect it again with a new code. */
    memberLogout: (refreshToken?: string | null) =>
      request({
        method: 'POST',
        path: '/auth/member/logout',
        body: { refreshToken: refreshToken ?? '' },
        anon: true,
        schema: okResponse,
      }),
    requestStepUp: () =>
      request({ method: 'POST', path: '/auth/step-up/request', schema: okResponse }),
    verifyStepUp: (otp: string) =>
      request({
        method: 'POST',
        path: '/auth/step-up/verify',
        body: { otp },
        schema: stepUpVerifyResponse,
      }),
  },

  circles: {
    get: () => request({ path: '/circles', schema: circleResponse }),
    createProfile: (b: {
      name: string;
      age?: number;
      relationship: string;
      msisdn?: string;
      mealTimes?: MealTimes;
    }) => request({ method: 'POST', path: '/profiles', body: b, schema: profile }),
    updateProfile: (id: string, b: Record<string, unknown>) =>
      request({ method: 'PUT', path: `/profiles/${id}`, body: b, schema: profile }),
    deleteProfile: (id: string) =>
      request({ method: 'DELETE', path: `/profiles/${id}`, schema: okResponse }),
    /** A member's own phone: the admin's one-time code, and the phones already connected. */
    createMemberCode: (profileId: string, alsoSees: string[]) =>
      request({
        method: 'POST',
        path: `/profiles/${profileId}/member-devices`,
        body: { alsoSees },
        schema: createMemberCodeResponse,
      }),
    memberDevices: (profileId: string) =>
      request({
        method: 'GET',
        path: `/profiles/${profileId}/member-devices`,
        schema: memberDevicesResponse,
      }),
    updateMemberDevice: (deviceId: string, alsoSees: string[]) =>
      request({
        method: 'PUT',
        path: `/member-devices/${deviceId}`,
        body: { alsoSees },
        schema: okResponse,
      }),
    removeMemberDevice: (deviceId: string) =>
      request({ method: 'DELETE', path: `/member-devices/${deviceId}`, schema: okResponse }),
    requestLink: (id: string, msisdn: string) =>
      request({
        method: 'POST',
        path: `/profiles/${id}/link/request`,
        body: { msisdn },
        schema: okResponse,
      }),
    verifyLink: (id: string, msisdn: string, otp: string) =>
      request({
        method: 'POST',
        path: `/profiles/${id}/link/verify`,
        body: { msisdn, otp },
        schema: okResponse,
      }),
    invite: (b: { profileId: string; msisdn: string; role: LinkRole }) =>
      request({ method: 'POST', path: '/links', body: b, schema: okResponse }),
    changeRole: (linkId: string, role: LinkRole) =>
      request({ method: 'PUT', path: `/links/${linkId}`, body: { role }, schema: okResponse }),
    /** No code is asked: the server only lets an admin remove someone (or a person leave). */
    removeLink: (linkId: string) =>
      request({ method: 'DELETE', path: `/links/${linkId}`, schema: okResponse }),
    setSecondaryCaregiver: (profileId: string, linkId: string) =>
      request({
        method: 'PUT',
        path: `/profiles/${profileId}/secondary-caregiver`,
        body: { linkId },
        schema: okResponse,
      }),
  },

  devices: {
    register: (expoPushToken: string) =>
      request({
        method: 'POST',
        path: '/devices',
        body: { expoPushToken, platform: 'android' },
        schema: okResponse,
      }),
  },

  prescriptions: {
    uploadAndParse: (file: UploadFile, profileId?: string) =>
      request({
        method: 'POST',
        path: '/prescriptions/upload-and-parse',
        upload: { field: 'file', file, fields: profileId ? { profileId } : undefined },
        schema: uploadAndParseResponse,
      }),
    confirm: (
      draftId: string,
      profileId: string,
      items: ConfirmItem[],
      clinicalNotes?: PrescriptionClinicalNotes,
    ) =>
      request({
        method: 'POST',
        path: `/prescriptions/${draftId}/confirm`,
        body: { profileId, items, ...(clinicalNotes ? { clinicalNotes } : {}) },
        schema: confirmResponse,
      }),
    list: (profileId: string) =>
      request({ path: `/profiles/${profileId}/prescriptions`, schema: prescriptionsResponse }),
    get: (id: string) =>
      request({ path: `/prescriptions/${id}`, schema: prescriptionSummary }),
    /** Off: its medicines stop being current. The server decides which doses go and come back. */
    setActive: (id: string, active: boolean) =>
      request({
        method: 'PUT',
        path: `/prescriptions/${id}/active`,
        body: { active },
        schema: prescriptionSummary,
      }),
  },

  doses: {
    /** `days` days of doses from today, or from `from` (YYYY-MM-DD in Dhaka, up to 30 days back). */
    today: (profileId?: string, days?: number, from?: string) =>
      request({
        path: '/doses/today',
        query: { profileId, days, from },
        schema: todayDosesResponse,
      }),
    act: (doseId: string, body: DoseActionBody, source?: 'notification') =>
      request({
        method: 'POST',
        path: `/doses/${doseId}/action`,
        body,
        headers: source ? { 'X-Action-Source': source } : undefined,
        schema: doseActionResponse,
      }),
    /** A medicine on no schedule, recorded as taken now. */
    quick: (profileId: string, body: QuickDoseBody) =>
      request({
        method: 'POST',
        path: `/profiles/${profileId}/quick-dose`,
        body,
        schema: quickDoseResponse,
      }),
    acknowledge: (doseId: string) =>
      request({ method: 'POST', path: `/doses/${doseId}/acknowledge`, schema: okResponse }),
  },

  appointments: {
    list: (profileId: string) =>
      request({ path: `/profiles/${profileId}/appointments`, schema: appointmentsResponse }),
    add: (profileId: string, b: AppointmentBody) =>
      request({
        method: 'POST',
        path: `/profiles/${profileId}/appointments`,
        body: b,
        schema: appointment,
      }),
  },

  alerts: {
    list: () => request({ path: '/alerts', schema: alertsResponse }),
  },

  symptoms: {
    journal: (b: {
      profileId: string;
      inputText: string;
      channel: 'TEXT' | 'VOICE';
      sessionId?: string;
      skip?: boolean;
    }) => request({ method: 'POST', path: '/symptoms/journal', body: b, schema: journalResponse }),
  },

  summaries: {
    /** One journal entry's summary, or with `days` every entry of the last 7 or 30 days. */
    doctor: (profileId: string, summaryId?: string, days?: 7 | 30) =>
      request({
        method: 'POST',
        path: '/summaries/doctor',
        body: days ? { profileId, days } : { profileId, summaryId },
        schema: doctorSummaryResponse,
      }),
  },

  voice: {
    transcribe: (file: UploadFile) =>
      request({
        method: 'POST',
        path: '/voice/transcribe',
        upload: { field: 'audio', file },
        schema: transcribeResponse,
      }),
    query: (profileId: string, text: string) =>
      request({
        method: 'POST',
        path: '/voice/query',
        body: { profileId, text },
        schema: voiceQueryResponse,
      }),
  },

  speech: {
    /** Text read aloud by the server (MP3, base64), for phones with no voice for the language. */
    synthesize: (text: string, lang: 'bn' | 'en') =>
      request({
        method: 'POST',
        path: '/speech/synthesize',
        body: { text, lang },
        schema: speechResponse,
      }),
  },

  billing: {
    subscriptionStatus: () =>
      request({ path: '/billing/subscription/status', schema: subscriptionStatusResponse }),
    /**
     * Step 1 of Pro: the number to bill. Records the consent, then Applink texts a code to it. The
     * account's number, once verified, is the only one accepted (PHONE_MISMATCH otherwise).
     */
    requestSubscribeOtp: (msisdn: string, consentWording: string) =>
      request({
        method: 'POST',
        path: '/billing/subscription/otp/request',
        body: { msisdn, consentAccepted: true, consentWording },
        schema: subscribeOtpRequestResponse,
      }),
    /** Step 2: the same number and its code. Verifies, binds the number, activates. */
    verifySubscribeOtp: (msisdn: string, otp: string) =>
      request({
        method: 'POST',
        path: '/billing/subscription/otp/verify',
        body: { msisdn, otp },
        schema: subscriptionStatusResponse,
      }),
    unsubscribe: () =>
      request({
        method: 'POST',
        path: '/billing/subscription/unsubscribe',
        schema: subscriptionStatusResponse,
      }),
    /** `msisdn` only when the account has no number: the phone to charge for this one payment. */
    caasInitiate: (purpose: CaasPurpose, consentWording: string, msisdn?: string) =>
      request({
        method: 'POST',
        path: '/billing/caas/initiate',
        body: { purpose, consentWording, ...(msisdn ? { msisdn } : {}) },
        schema: caasInitiateResponse,
      }),
    caasVerify: (chargeId: string, otp: string) =>
      request({
        method: 'POST',
        path: '/billing/caas/verify',
        body: { chargeId, otp },
        schema: caasVerifyResponse,
      }),
    caasStatus: (chargeId: string) =>
      request({ path: `/billing/caas/${chargeId}`, schema: caasVerifyResponse }),
    entitlements: () => request({ path: '/billing/entitlements', schema: entitlementsResponse }),
  },

  reports: {
    list: (profileId?: string) =>
      request({ path: '/reports', query: { profileId }, schema: reportListResponse }),
    get: (id: string) => request({ path: `/reports/${id}`, schema: reportDetail }),
    uploadAndParse: (file: UploadFile, profileId?: string) =>
      request({
        method: 'POST',
        path: '/reports/upload-and-parse',
        upload: { field: 'file', file, fields: profileId ? { profileId } : undefined },
        schema: reportDetail,
      }),
  },

  drugs: {
    search: (q: string) =>
      request({ path: '/drugs/search', query: { q }, schema: drugSearchResponse }),
    generics: (brand: string) =>
      request({ path: '/drugs/generics', query: { brand }, schema: genericsResponse }),
  },

  pharmacies: {
    me: () => request({ path: '/pharmacies/me', schema: myPharmacyResponse }),
    setStock: (drugId: string, status: StockStatus) =>
      request({
        method: 'PUT',
        path: `/pharmacies/me/stock/${encodeURIComponent(drugId)}`,
        body: { status },
        schema: okResponse,
      }),
    /** A reviewed list: adds or updates these medicines and leaves the others as they are. */
    setStockMany: (items: SetStockManyBody['items']) =>
      request({
        method: 'PUT',
        path: '/pharmacies/me/stock',
        body: { items },
        schema: setStockManyResponse,
      }),
    /** An Excel or CSV list, checked against the catalogue. Saves nothing. */
    importStock: (file: UploadFile) =>
      request({
        method: 'POST',
        path: '/pharmacies/me/stock/import',
        upload: { field: 'file', file },
        schema: stockMatchResponse,
      }),
    /** A photo of a list, read by the AI and checked against the catalogue. Saves nothing. */
    scanStock: (file: UploadFile) =>
      request({
        method: 'POST',
        path: '/pharmacies/me/stock/scan',
        upload: { field: 'file', file },
        schema: stockMatchResponse,
      }),
    updateProfile: (b: StoreProfile) =>
      request({ method: 'PUT', path: '/pharmacies/me/profile', body: b, schema: okResponse }),
  },

  /** The map picker's search box. Both calls of one search share a session token (see places.ts). */
  places: {
    autocomplete: (b: PlaceAutocompleteBody) =>
      request({
        method: 'POST',
        path: '/places/autocomplete',
        body: b,
        schema: placeAutocompleteResponse,
      }),
    location: (b: PlaceLocationBody) =>
      request({ method: 'POST', path: '/places/location', body: b, schema: placeLocationResponse }),
  },

  /** A family account's medicine orders: pick medicines, then a store; cash on delivery. */
  orders: {
    quote: (b: OrderQuoteBody) =>
      request({ method: 'POST', path: '/orders/quote', body: b, schema: orderQuoteResponse }),
    create: (b: CreateOrderBody) =>
      request({ method: 'POST', path: '/orders', body: b, schema: customerOrder }),
    list: () => request({ path: '/orders', schema: customerOrdersResponse }),
    get: (id: string) => request({ path: `/orders/${id}`, schema: customerOrder }),
    approve: (id: string) =>
      request({ method: 'POST', path: `/orders/${id}/approve`, schema: customerOrder }),
    cancel: (id: string) =>
      request({ method: 'POST', path: `/orders/${id}/cancel`, schema: customerOrder }),
    prescriptions: () =>
      request({ path: '/orders/prescriptions', schema: attachablePrescriptionsResponse }),
  },

  /** The store's incoming medicine orders (a Pharmacy account). */
  pharmacyOrders: {
    dashboard: (days: 7 | 30) =>
      request({ path: '/pharmacies/me/dashboard', query: { days }, schema: pharmacyDashboard }),
    list: () => request({ path: '/pharmacies/me/orders', schema: pharmacyOrdersResponse }),
    get: (id: string) => request({ path: `/pharmacies/me/orders/${id}`, schema: pharmacyOrder }),
    respond: (id: string, items: { drugId: string; available: boolean }[]) =>
      request({
        method: 'POST',
        path: `/pharmacies/me/orders/${id}/respond`,
        body: { items },
        schema: pharmacyOrder,
      }),
    decline: (id: string, reason: DeclineReason) =>
      request({
        method: 'POST',
        path: `/pharmacies/me/orders/${id}/decline`,
        body: { reason },
        schema: pharmacyOrder,
      }),
    dispatch: (id: string) =>
      request({
        method: 'POST',
        path: `/pharmacies/me/orders/${id}/dispatch`,
        schema: pharmacyOrder,
      }),
    complete: (id: string, code: string) =>
      request({
        method: 'POST',
        path: `/pharmacies/me/orders/${id}/complete`,
        body: { code },
        schema: pharmacyOrder,
      }),
    fail: (id: string, reason: FailReason) =>
      request({
        method: 'POST',
        path: `/pharmacies/me/orders/${id}/fail`,
        body: { reason },
        schema: pharmacyOrder,
      }),
  },

  insights: {
    get: (profileId: string) =>
      request({ path: `/insights/${profileId}`, schema: insightsResponse }),
  },

  account: {
    getSettings: () => request({ path: '/account/settings', schema: accountSettings }),
    putSettings: (b: Partial<z.infer<typeof accountSettings>>) =>
      request({ method: 'PUT', path: '/account/settings', body: b, schema: accountSettings }),
    optOut: (scope: 'SMS' | 'SUBSCRIPTION' | 'ALL') =>
      request({ method: 'POST', path: '/account/opt-out', body: { scope }, schema: okResponse }),
    deleteAll: (stepUpToken: string) =>
      request({
        method: 'DELETE',
        path: '/account',
        headers: { 'X-Step-Up-Token': stepUpToken },
        schema: okResponse,
      }),
  },

  admin: {
    traces: () => request({ path: '/admin/traces', schema: tracesResponse }),
  },
};

/**
 * Centralized localStorage key names for hms.
 *
 * IMPORTANT: All keys are namespaced with a `hms_` prefix so this app never
 * reads, writes, or deletes localStorage entries that belong to OTHER apps
 * running on the same origin. Using generic names like `jwtToken` / `userId`
 * previously caused hms's session-clearing code (on refresh) to wipe the
 * auth data of sibling apps and log their users out.
 */
export const STORAGE_KEYS = {
  JWT: "hms_jwtToken",
  REFRESH: "hms_refreshToken",
  AUTH_USER: "hms_authUser",
  SESSION: "hms_session",
  USER_ID: "hms_userId",
  USER_EMAIL: "hms_userEmail",
} as const;

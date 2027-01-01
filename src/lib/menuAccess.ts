import { matchPath } from "react-router-dom";

/** Normalized token for matching API menu names (case- and spacing-insensitive). */
export function normalizeMenuToken(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, "");
}

const NAV_ALIAS_ENTRIES: { navId: string; aliases: string[] }[] = [
  { navId: "hms", aliases: ["HMS Portal", "Dashboard"] },
  { navId: "inbox", aliases: ["Inbox"] },
  { navId: "patients", aliases: ["Patients"] },
  { navId: "appointments", aliases: ["Appointments"] },
  { navId: "today-appointments", aliases: ["Appointments", "Today's Appointments", "TodaysAppointments"] },
  { navId: "networks", aliases: ["Networks"] },
  { navId: "pharmacy", aliases: ["Pharmacy"] },
  { navId: "payment", aliases: ["Payment"] },
  { navId: "laborder", aliases: ["Lab Order"] },
  { navId: "reports", aliases: ["Reports"] },
  { navId: "reports-inventory-reports", aliases: ["Inventory Reports"] },
  { navId: "reports-opening-stock-entry", aliases: ["Opening Stock Entry"] },
  { navId: "reports-purchase-report", aliases: ["Purchase Report"] },
  { navId: "reports-purchase-return-report", aliases: ["Purchase Return Report"] },
  { navId: "reports-sales-reports", aliases: ["Sales Reports", "Sales Report"] },
  { navId: "reports-sales-return-report", aliases: ["Sales Return Report", "Sales Return Reports"] },
  { navId: "reports-payment-reports", aliases: ["Payment Reports", "Payment Report"] },
  { navId: "crm", aliases: ["CRM", "Leads"] },
  { navId: "camp", aliases: ["Camp", "Campaigns"] },
  { navId: "whatsapp", aliases: ["CRM", "Leads", "Camp", "Campaigns"] },
  { navId: "settings", aliases: ["Settings"] },
  { navId: "settings-health-packages", aliases: ["Health Packages"] },
  { navId: "settings-product-groups", aliases: ["Product Groups"] },
  { navId: "settings-product-catalog", aliases: ["Product Catalog"] },
  { navId: "settings-stock-adjustment", aliases: ["Stock Adjustment"] },
  { navId: "settings-user-onboarding", aliases: ["User Onboarding", "UserOnboarding"] },
  {
    navId: "settings-organisation-onboarding",
    aliases: ["Organisation Onboarding", "Organization Onboarding", "OrganisationOnboarding"],
  },
];

export function navIdAllowed(navId: string, menuTokens: Set<string>): boolean {
  const entry = NAV_ALIAS_ENTRIES.find((e) => e.navId === navId);
  if (!entry) return false;
  return entry.aliases.some((a) => menuTokens.has(normalizeMenuToken(a)));
}

/** True if the API granted the parent "Settings" entry (all submenu pages allowed). */
export function hasSettingsWildcard(menuTokens: Set<string>): boolean {
  return navIdAllowed("settings", menuTokens);
}

/** True if the API granted the parent "Reports" entry (all report sub-pages allowed). */
export function hasReportsWildcard(menuTokens: Set<string>): boolean {
  return navIdAllowed("reports", menuTokens);
}

export function parseMenuTokensFromUserDetails(data: unknown): Set<string> {
  if (!Array.isArray(data) || data.length === 0) {
    return new Set();
  }
  const row = data[0] as { Menu?: string };
  const menu = row?.Menu;
  if (typeof menu !== "string" || !menu.trim()) {
    return new Set();
  }
  const tokens = new Set<string>();
  for (const part of menu.split(",")) {
    const t = normalizeMenuToken(part);
    if (t) tokens.add(t);
  }
  return tokens;
}

/** Extracts the 'Role' field from the user details payload. */
export function parseUserRoleFromUserDetails(data: unknown): string | null {
  if (!Array.isArray(data) || data.length === 0) {
    return null;
  }
  const row = data[0] as { Role?: string };
  return row?.Role || null;
}

/** True when API `Role` is Super Admin (case- and spacing-insensitive). */
export function isSuperAdminRole(role: string | null | undefined): boolean {
  if (!role?.trim()) return false;
  return normalizeMenuToken(role) === "superadmin";
}

const DOCTOR_LIVE_APP_MENU_ROLES = new Set(["admin", "superadmin", "frontoffice"]);

/** Doctor Registration / Doctor Availability live-app menus (role-gated). */
export function canShowDoctorLiveAppMenus(role: string | null | undefined): boolean {
  if (!role?.trim()) return false;
  return DOCTOR_LIVE_APP_MENU_ROLES.has(normalizeMenuToken(role));
}

/** Organisation Onboarding is visible only to Super Admin users with menu access. */
export function canShowOrganisationOnboardingMenu(
  role: string | null,
  menuTokens: Set<string>,
): boolean {
  if (!isSuperAdminRole(role)) return false;
  return (
    navIdAllowed("settings-organisation-onboarding", menuTokens) ||
    hasSettingsWildcard(menuTokens)
  );
}

/** Extracts the `GlobalRole` field from the user details payload. */
export function parseGlobalRoleFromUserDetails(data: unknown): string | null {
  if (!Array.isArray(data) || data.length === 0) {
    return null;
  }
  const row = data[0] as { GlobalRole?: string };
  return row?.GlobalRole || null;
}

/** Display name from onboarding (`UserName` on user-details workflow). */
export function parseUserNameFromUserDetails(data: unknown): string | null {
  if (!Array.isArray(data) || data.length === 0) {
    return null;
  }
  const row = data[0] as { UserName?: string; userName?: string };
  const name =
    (typeof row?.UserName === "string" ? row.UserName : "") ||
    (typeof row?.userName === "string" ? row.userName : "");
  const trimmed = name.trim();
  return trimmed || null;
}

/**
 * `null` menu tokens → do not restrict (load error or not configured).
 * Empty set → user has no menu entries (restrict all known routes).
 */
export function canAccessPathname(
  pathname: string,
  menuTokens: Set<string> | null,
  role: string | null = null,
): boolean {
  if (!menuTokens) return true;
  if (isSuperAdminRole(role)) return true;

  const rules: { pattern: string; navIds: string[] }[] = [
    { pattern: "/inbox", navIds: ["inbox"] },
    { pattern: "/appointments", navIds: ["appointments", "hms"] },
    { pattern: "/todays-appointments", navIds: ["today-appointments", "appointments", "hms"] },
    { pattern: "/patients", navIds: ["patients"] },
    { pattern: "/patients/:id", navIds: ["patients"] },
    { pattern: "/networks", navIds: ["networks"] },
    { pattern: "/networks/doctor-registration", navIds: ["networks"] },
    { pattern: "/camp", navIds: ["camp"] },
    { pattern: "/camp/:code/register", navIds: ["camp"] },
    { pattern: "/camp/:code/configure", navIds: ["camp"] },
    { pattern: "/payments", navIds: ["payment"] },
    { pattern: "/payments/:appointmentId/create-bill", navIds: ["payment"] },
    { pattern: "/payments/:appointmentId", navIds: ["payment"] },
    { pattern: "/lab-order", navIds: ["laborder"] },
    { pattern: "/crm", navIds: ["crm"] },
    { pattern: "/whatsapp", navIds: ["whatsapp"] },
    { pattern: "/settings/health-packages", navIds: ["settings-health-packages"] },
    { pattern: "/settings/product-groups", navIds: ["settings-product-groups"] },
    { pattern: "/settings/product-catalog", navIds: ["settings-product-catalog"] },
    { pattern: "/settings/user-onboarding", navIds: ["settings-user-onboarding"] },
    { pattern: "/settings/organisation-onboarding", navIds: ["settings-organisation-onboarding"] },
    { pattern: "/reports/sales", navIds: ["reports-sales-reports"] },
    { pattern: "/reports/payments", navIds: ["reports-payment-reports"] },
    { pattern: "/reports/sales-return", navIds: ["reports-sales-return-report"] },
    { pattern: "/reports/purchase-return", navIds: ["reports-purchase-return-report"] },
    { pattern: "/reports/purchase", navIds: ["reports-purchase-report"] },
    { pattern: "/reports/opening-stock-entry", navIds: ["reports-opening-stock-entry"] },
  ];

  for (const { pattern, navIds } of rules) {
    const m = matchPath({ path: pattern, end: true }, pathname);
    if (m) {
      if (pattern === "/settings/organisation-onboarding") {
        return canShowOrganisationOnboardingMenu(role, menuTokens);
      }
      /* Match Settings sidebar: parent "Settings" in menu shows all subitems. */
      if (pattern.startsWith("/settings/") && hasSettingsWildcard(menuTokens)) {
        return true;
      }
      /* Match Reports flyout: parent "Reports" grants all report sub-routes. */
      if (pattern.startsWith("/reports/") && hasReportsWildcard(menuTokens)) {
        return true;
      }
      return navIds.some((id) => navIdAllowed(id, menuTokens));
    }
  }

  const settingsMatch = matchPath({ path: "/settings/:section", end: true }, pathname);
  if (settingsMatch?.params.section) {
    if (settingsMatch.params.section === "organisation-onboarding") {
      return canShowOrganisationOnboardingMenu(role, menuTokens);
    }
    if (hasSettingsWildcard(menuTokens)) {
      return true;
    }
    const navId = `settings-${settingsMatch.params.section}`;
    return navIdAllowed(navId, menuTokens);
  }

  return true;
}

const PATH_PRIORITY = [
  "/inbox",
  "/appointments",
  "/patients",
  "/networks",
  "/camp",
  "/payments",
  "/lab-order",
  "/settings/health-packages",
  "/settings/product-groups",
  "/settings/product-catalog",
  "/settings/user-onboarding",
  "/settings/organisation-onboarding",
  "/settings/stock-adjustment",
] as const;

/** First allowed path for default redirect; `null` if nothing matches. */
export function getFirstAllowedPath(
  menuTokens: Set<string>,
  role: string | null = null,
): string | null {
  for (const path of PATH_PRIORITY) {
    if (canAccessPathname(path, menuTokens, role)) return path;
  }
  return null;
}

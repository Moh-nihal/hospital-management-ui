/**
 * Sidebar items that open `liveapps.view` screens in a new tab.
 * Hash fragment after origin: `#tiny.url/ls/liveapps.view/<id>`
 */
export const SIDEBAR_EXTERNAL_TINY_URL_PATHS: Record<string, string> = {
    'settings-stock-adjustment': "tiny.url/ls/liveapps.view/wf-stockadjustmentprocess",
};

/** @returns true if this item was handled (new tab opened). */
export function openSidebarExternalLink(itemId: string): boolean {
    const path = SIDEBAR_EXTERNAL_TINY_URL_PATHS[itemId];
    if (!path) return false;
    const url = `${window.location.origin}/#${path}`;
    window.open(url, "_blank", "noopener,noreferrer");
    return true;
}

/**
 * {@link HashRouter} only syncs `location.hash`. The document pathname can still show
 * a stale segment (e.g. `/app/hms/settings/x#/payments`). Collapse to
 * `{documentPublicBase}#/…`.
 *
 * Asset URLs follow Vite `base` (`import.meta.env.BASE_URL`) — `/app/hms/`.
 * If `base` ends in `dist/` (Apache DirectoryIndex layout), the document base is
 * `base` minus that trailing segment; otherwise it equals `base`.
 */
function getVitePublicBase(): string {
  const raw = import.meta.env.BASE_URL || "/";
  if (raw === "./") return "/";
  return raw.endsWith("/") ? raw : `${raw}/`;
}

/** Vite `base` without the trailing `dist/` segment Apache hides behind DirectoryIndex. */
function getMountPublicBase(): string {
  const viteBase = getVitePublicBase();
  const stripped = viteBase.replace(/(?:^|\/)dist\/$/, "/");
  return stripped === "" ? "/" : stripped;
}

function getDocumentPublicBase(): string {
  const mountBase = getMountPublicBase();
  if (typeof window === "undefined") return mountBase;
  const assetBase = getVitePublicBase();
  if (assetBase === mountBase) return mountBase;
  // Loaded straight from the asset folder (e.g. `/app/hms/dist/`) rather than the pretty mount.
  const p = window.location.pathname;
  if (p === assetBase.replace(/\/$/, "") || p.startsWith(assetBase)) {
    return assetBase;
  }
  return mountBase;
}

function normalizeTrailingSlash(path: string): string {
  return path === "./" ? "/" : path.endsWith("/") ? path : `${path}/`;
}

function buildHashAppUrl(hashPart: string): string {
  const base = normalizeTrailingSlash(getDocumentPublicBase());
  const withHash = hashPart.startsWith("#") ? hashPart : `#${hashPart}`;
  if (base === "/") {
    return `/${withHash}`;
  }
  return `${base}${withHash}`;
}

/** Path after the document mount prefix, e.g. `/settings` or `/`. */
function pathAfterDocumentMount(pathname: string): string {
  const base = getDocumentPublicBase();
  if (base === "/" || base === "./") {
    return pathname === "" ? "/" : pathname;
  }
  const prefix = base.replace(/\/$/, "");
  if (!pathname.startsWith(prefix)) {
    return pathname;
  }
  let rest = pathname.slice(prefix.length);
  if (rest === "") rest = "/";
  else if (!rest.startsWith("/")) rest = `/${rest}`;
  return rest;
}

export function normalizeHashRouterUrl(): void {
  if (typeof window === "undefined") return;
  const { pathname, search, hash } = window.location;

  const docBase = getDocumentPublicBase();
  const prefix = docBase.replace(/\/$/, "");
  const onDocumentBase =
    pathname === prefix ||
    pathname === `${prefix}/` ||
    pathname.startsWith(`${prefix}/`);
  const atServerRoot = pathname === "/" || pathname === "";

  // Bookmarks on a retired mount (e.g. `/hms-v2/#/inbox`) must move onto the current base.
  if (!atServerRoot && !onDocumentBase) {
    const nextHash = hash.startsWith("#/") ? hash : "#/";
    window.history.replaceState(null, "", buildHashAppUrl(nextHash));
    return;
  }

  const atAppDocumentRoot = atServerRoot || pathname === prefix || pathname === `${prefix}/`;

  // Empty hash: HashRouter treats location inconsistently; force `/#/` so `/` route matches.
  if (atAppDocumentRoot && (hash === "" || hash === "#")) {
    window.history.replaceState(null, "", buildHashAppUrl("#/"));
    return;
  }

  const afterBase = pathAfterDocumentMount(pathname);
  const atAppRoot = afterBase === "/" || afterBase === "";
  const hashRoute = hash.startsWith("#/");
  const hasExtraPath = !atAppRoot;

  if (hashRoute && hasExtraPath) {
    window.history.replaceState(null, "", buildHashAppUrl(hash));
    return;
  }

  if (!hashRoute && hasExtraPath) {
    window.history.replaceState(
      null,
      "",
      buildHashAppUrl(`#${afterBase}${search}`),
    );
  }
}

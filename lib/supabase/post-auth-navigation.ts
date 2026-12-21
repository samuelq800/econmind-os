import { BASE_PATH } from "@/lib/base-path";

const googleReturnKey = "econmind.season1.google-return";

// Persist only these app routes, never the incoming URL, callback parameters or identity.
const season1Route = /^\/season1(?:\/my-team|\/countries)?\/?$/;
const officeRoute = /^\/season1\/my-team\/?$/;

export function season1LoginReturn(
  url: URL,
  basePath = BASE_PATH,
): string | null {
  if (!url.pathname.startsWith(basePath + "/")) return null;
  const path = url.pathname.slice(basePath.length);
  if (!season1Route.test(path)) return null;
  const country = url.searchParams.get("country");
  if (
    url.search &&
    (!officeRoute.test(path) ||
      url.searchParams.size !== 1 ||
      !country ||
      !/^(0[1-9]|[1-6][0-9]|70)$/.test(country))
  )
    return null;
  if (url.hash && (url.hash !== "#world-office" || !officeRoute.test(path)))
    return null;
  return path + (country ? `?country=${country}` : "") + url.hash;
}

/** Preserve the native archive destination without carrying any private URL state. */
export function accountLoginReturn(url: URL, basePath = BASE_PATH) {
  if (
    (url.pathname === basePath + "/activity-archive/" ||
      url.pathname === basePath + "/activity-archive") &&
    !url.search &&
    !url.hash
  )
    return "/activity-archive/";
  return season1LoginReturn(url, basePath);
}

export function rememberGooglePlayerReturn(target: string | null) {
  try {
    if (target) window.sessionStorage.setItem(googleReturnKey, target);
    else window.sessionStorage.removeItem(googleReturnKey);
  } catch {
    // The ordinary Google callback still works when tab storage is unavailable.
  }
}

export function takeGooglePlayerReturn(): string | null {
  try {
    const target = window.sessionStorage.getItem(googleReturnKey);
    window.sessionStorage.removeItem(googleReturnKey);
    if (!target || !target.startsWith("/") || target.startsWith("//"))
      return null;
    const url = new URL(target, window.location.origin);
    if (url.origin !== window.location.origin) return null;
    return accountLoginReturn(url, "");
  } catch {
    return null;
  }
}

export function shouldGoHomeAfterAuth(
  event: string,
  previousUserId: string | null,
  nextUser: { id: string; is_anonymous?: boolean } | null,
  recovery: boolean,
  initialSessionReady: boolean,
) {
  return (
    // Supabase also emits SIGNED_IN while restoring persisted sessions, before
    // INITIAL_SESSION. That is not a new login and must not navigate the page.
    initialSessionReady &&
    event === "SIGNED_IN" &&
    nextUser !== null &&
    !nextUser.is_anonymous &&
    nextUser.id !== previousUserId &&
    !recovery
  );
}

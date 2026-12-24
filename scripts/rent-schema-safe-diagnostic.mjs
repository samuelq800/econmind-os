/** Return only an exact, known schema-install guard. Never log response text,
 * SQL, details, hint, context, or credentials. This does not alter execution. */
const INSTALL_GUARDS = new Set([
  "BENEFICIAL_RENT_ADMISSION_SCOPE_RESTORE",
  "BENEFICIAL_RENT_EXACT_FIXED_NOLOGIN_ROLES_REQUIRED",
  "BENEFICIAL_RENT_FRESH_EMPTY_CATALOG_REQUIRED",
  "BENEFICIAL_RENT_FRESH_EXACT_BASELINE",
  "BENEFICIAL_RENT_FRESH_FINAL_CATALOG_REQUIRED",
  "BENEFICIAL_RENT_FRESH_H0_REQUIRED",
  "BENEFICIAL_RENT_FRESH_ROLE_RESTORE",
  "BENEFICIAL_RENT_NATIVE_EMPTY_REQUIRED",
  "BENEFICIAL_RENT_NATIVE_EXACT_TARGET_SOURCE_H0_REQUIRED",
  "BENEFICIAL_RENT_SCOPE_NATIVE_INSTALLER_REQUIRED",
  "BENEFICIAL_RENT_UNSAFE_FIXED_ROLE",
]);
export function rentSchemaGuard(body) {
  if (typeof body !== "string") return null;
  let primary = body;
  try {
    const parsed = JSON.parse(body);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      return null;
    primary = parsed.message ?? parsed.error;
    if (typeof primary !== "string") return null;
  } catch {
    // Plain-text PostgreSQL error replies are also accepted; only line one.
  }
  const line = primary.split(/\r?\n/u, 1)[0].trim();
  const candidate = line.match(
    /^(?:ERROR:\s*)?(?:[0-9A-Z]{5}:\s*)?([A-Z0-9_]+)$/u,
  )?.[1];
  return INSTALL_GUARDS.has(candidate) ? candidate : null;
}

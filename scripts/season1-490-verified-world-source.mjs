/** Native World #234 source evidence. Production enrollment is separate. */
import { forward490Canonical } from "./season1-490-forward.mjs";

export const season1Forward490WorldSource = Object.freeze({
  mergedCommit: "48a805c4826b84a3820b9a5d29c7ab52a5d93a48",
  worldReviewId: 6255927567,
  worldReviewerId: 134145263,
  forwardCorrection: Object.freeze({
    pullRequest: 234,
    reviewedHead: "dadee379d0f38bd159ad1acf5d07eebbfb58bec5",
    scopeSha256:
      "162a9b4c3751c44ceb721c7acfceb0ac029450b51f820c54e32a05a4347912e2",
  }),
});

/** The companion requires its own approval. The H0 initialization source and
 * the 490 forward source continue to be verified by their existing gates. */
export const season1H0CompanionWorldSource = Object.freeze({
  companion: Object.freeze({
    pull: 236,
    head: "669847bbb7e3cab26521279ab482e78ce5bc2a41",
    merge: "d646d9e6568e7497f5f18284d0a62b1bef03dbc7",
    reviewId: 6257863133,
    reviewerId: 134145263,
    reviewerLogin: "Lagesan",
    checks: Object.freeze([
      "Disposable PostgreSQL V09/V10 evidence",
      "Fixed H0 disposable PostgreSQL",
      "Isolated official pnpm check",
      "contracts-and-clients",
      "registered-node-image",
    ]),
  }),
});

/** Only the public World source is pinned here. Runtime identities and tickets
 * must be enrolled independently through the protected release. */
export const season1H0ObserverWorldSource = Object.freeze({
  pull: 237,
  base: season1H0CompanionWorldSource.companion.merge,
  head: "b534b53267d06f172b950f61191886892d56e0f0",
  merge: "c809a0e2b5ddb54ac577faada9c19f729e4e6a53",
  tree: "25b2f79a2fe03d64128ab17c0dde888ff10c3384",
  scopeSha256:
    "3a3811c703bec020269286b781da2f0da7105959692f6916060419138f5d1656",
  reviewId: 6261073548,
  reviewerId: 134145263,
  reviewerLogin: "Lagesan",
  checks: Object.freeze([
    "Disposable PostgreSQL V09/V10 evidence",
    "Fixed H0 disposable PostgreSQL",
    "Isolated official pnpm check",
  ]),
});

export function bindH0EnrollmentWorldSources(registration) {
  const bound = bindVerifiedWorldSource(
    registration,
    season1H0CompanionWorldSource,
  );
  if (bound === null) return null;
  if (
    !bound.observer ||
    typeof bound.observer !== "object" ||
    Array.isArray(bound.observer)
  )
    throw Error("SEASON1_WORLD_SOURCE_BINDING_UNVERIFIED");
  return {
    ...bound,
    observer: bindVerifiedWorldSource(bound.observer, {
      source: season1H0ObserverWorldSource,
    }),
  };
}

export function bindVerifiedWorldSource(registration, source) {
  if (registration === null) return null;
  if (
    !registration ||
    typeof registration !== "object" ||
    Array.isArray(registration)
  )
    throw Error("SEASON1_WORLD_SOURCE_BINDING_UNVERIFIED");
  for (const [name, expected] of Object.entries(source)) {
    if (
      Object.hasOwn(registration, name) &&
      forward490Canonical(registration[name] ?? null) !==
        forward490Canonical(expected)
    )
      throw Error("SEASON1_WORLD_SOURCE_BINDING_UNVERIFIED");
  }
  return { ...registration, ...source };
}

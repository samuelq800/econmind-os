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

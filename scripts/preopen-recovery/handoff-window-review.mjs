// The protected issuer still rechecks every budget, snapshot and ticket.
// This only rejects handoffs that cannot possibly reach its write boundary.
export function recoveryHandoffWindow(a, arm) {
  const start = arm?.armedAt;
  const challenge = Date.parse(arm?.challenge?.expiresAt);
  const intent = Date.parse(a?.i?.expiresAt);
  const authority = Date.parse(a?.i?.authorityUntil);
  if (![start, challenge, intent, authority].every(Number.isSafeInteger))
    throw Error('RECOVERY_HANDOFF_WINDOW');
  // Original ref wait leaves 45s before min(start + 100s, challenge expiry)
  // and 90s before intent expiry. Do not extend that window.
  const originalRefDeadline = Math.min(start + 55000, challenge - 45000, intent - 90000);
  // The issuer's existing hard 70s reserve is checked before the write.
  // Ticket-specific expiry remains checked there; this is only an upper bound.
  const latestPossibleWrite = Math.min(
    start + 120000 - 70000,
    challenge - 45000,
    intent - 90000,
    authority - 70000 - 60000,
  );
  const cutoff = Math.min(originalRefDeadline, latestPossibleWrite);
  if (cutoff <= start) throw Error('RECOVERY_HANDOFF_WINDOW');
  return Object.freeze({
    cutoff,
    // The shared wait helper subtracts 45s from challengeExpiresAt.
    // This is only its polling deadline, never a replacement challenge.
    pollChallengeExpiresAt: new Date(cutoff + 45000).toISOString(),
  });
}
export function assertHandoffWindow(a, arm, now = Date.now()) {
  const w = recoveryHandoffWindow(a, arm);
  if (!Number.isSafeInteger(now) || now < arm.armedAt || now >= w.cutoff)
    throw Error('RECOVERY_HANDOFF_WINDOW');
  return w;
}
export function recoveryHandoffError(stage, error) {
  // Fixed vocabulary only; never relay provider errors or handoff contents.
  if (stage === 'ref') {
    if (error?.message === 'NATIVE_EPOCH_CONTROLLER_HANDOFF_TIMEOUT')
      return Error('RECOVERY_HANDOFF_REF_TIMEOUT');
    return Error('RECOVERY_HANDOFF_REF_READ');
  }
  if (stage === 'content') return Error('RECOVERY_HANDOFF_CONTENT_READ');
  if (stage === 'claim') return Error('RECOVERY_HANDOFF_CLAIM_INVALID');
  return Error('RECOVERY_HANDOFF_WINDOW');
}

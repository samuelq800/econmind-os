// Diagnostic markers only. No input, SQL, run identity, receipts or error text.
// Missing terminal marker means unknown outcome, never permission to retry.
import { performance } from 'node:perf_hooks';

const phases = new Set([
  'HISTORY', 'SOURCE', 'CONNECT', 'PREFLIGHT', 'PUBLISH', 'OBSERVE',
  'REVALIDATE', 'ISSUE_READBACK', 'FINAL_CHECK', 'REGISTRATION', 'RENEWAL', 'CLOSE',
]);

export function beginRecoveryProgress() {
  const start = performance.now();
  let phase = 'HISTORY';
  let last = start;
  let closed = false;

  function emit(event) {
    const at = performance.now();
    const elapsed = Math.floor(at - start);
    const interval = Math.floor(at - last);
    last = at;
    // Keep existing receipt and discovery stdout byte formats unchanged.
    // Diagnostics must not mask the original failure or change control flow.
    try {
      console.error(
        'PREOPEN_PROGRESS_V1 ' + event + ' ' + phase +
        ' elapsed_ms=' + elapsed + ' since_marker_ms=' + interval,
      );
    } catch {
      // The run's own validation and readbacks are the only authority.
    }
  }

  function close(event) {
    if (closed) return;
    closed = true;
    emit(event);
  }

  function incomplete() {
    return ['ISSUE_READBACK', 'REGISTRATION', 'RENEWAL'].includes(phase)
      ? 'UNCONFIRMED'
      : 'HOLD';
  }

  emit('ENTER');
  return Object.freeze({
    enter(name) {
      if (closed || !phases.has(name)) return;
      phase = name;
      emit('ENTER');
    },
    hold() {
      // A failed, interrupted or unacknowledged write cannot be called absent.
      close(incomplete());
    },
    finish() {
      close(phase === 'CLOSE' ? 'RETURNED' : incomplete());
    },
  });
}

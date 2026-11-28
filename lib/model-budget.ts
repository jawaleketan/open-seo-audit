/**
 * A daily ceiling on model calls, so a bug or a busy day cannot spend without a
 * stop. The count is per process and resets at UTC midnight. Set
 * MODEL_DAILY_CAP to change the limit.
 */
const DEFAULT_DAILY_CAP = 400;

let day = "";
let used = 0;

function dailyCap(): number {
  const raw = Number(process.env.MODEL_DAILY_CAP);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : DEFAULT_DAILY_CAP;
}

function dayKey(now: Date): string {
  return now.toISOString().slice(0, 10);
}

/** Counts one model call, and says whether the day still has room for it. */
export function takeModelCall(now = new Date()): boolean {
  const key = dayKey(now);
  if (key !== day) {
    day = key;
    used = 0;
  }
  if (used >= dailyCap()) return false;
  used += 1;
  return true;
}

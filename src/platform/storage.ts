// Read-modify-write operations must distinguish missing data from a failed read.
function readStored(key: string): unknown {
  const stored = localStorage.getItem('wagespark.' + key);
  return stored === null ? undefined : JSON.parse(stored);
}

export function readPreferences() {
  const saved = readStored('prefs');
  if (saved === undefined) return {};
  if (saved === null || typeof saved !== 'object' || Array.isArray(saved)) {
    throw new Error('Invalid local preferences');
  }
  return saved;
}

export function readLocal<T>(key: string, fallback: T): T {
  try {
    const value = readStored(key);
    return value === undefined ? fallback : value as T;
  } catch {
    return fallback;
  }
}

export function writeLocal(key: string, value: unknown) {
  localStorage.setItem('wagespark.' + key, JSON.stringify(value));
}

// Called inside the reminder lock. A corrupt timestamp can be replaced, but
// a storage access error must abort the claim instead of replaying a shift.
export function claimShiftEnd(end: number) {
  try {
    const last = Number(localStorage.getItem('wagespark.lastShiftEnd'));
    if (Number.isSafeInteger(last) && last >= end) return false;
    writeLocal('lastShiftEnd', end);
    return true;
  } catch (error) {
    if (error instanceof DOMException) return false;
    throw error;
  }
}

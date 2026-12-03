/** A choice saved in this browser, or the fallback when there is none, it isn't valid, or storage is unavailable. */
export function readPreference(key, fallback, valid = () => true) {
  try {
    const value = window.localStorage.getItem(key);
    return value !== null && valid(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

/** Remember a choice in this browser; storage can be unavailable (private browsing, blocked), which only costs persistence. */
export function savePreference(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    return;
  }
}

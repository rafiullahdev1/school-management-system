/**
 * Shared utility functions.
 */

/**
 * Format a date as a human-readable string.
 * @param {Date|string} date
 * @param {Intl.DateTimeFormatOptions} opts
 */
export function formatDate(date, opts = { dateStyle: 'medium' }) {
  return new Intl.DateTimeFormat('en-US', opts).format(new Date(date));
}

/**
 * Capitalise the first letter of every word.
 * @param {string} str
 */
export function titleCase(str = '') {
  return str.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}

/**
 * Generate initials from a full name.
 * @param {string} name
 * @returns {string} e.g. "John Doe" -> "JD"
 */
export function getInitials(name = '') {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
}

/**
 * Clamp a number between min and max.
 */
export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

/**
 * Sleep for n milliseconds (useful in dev/tests).
 */
export function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

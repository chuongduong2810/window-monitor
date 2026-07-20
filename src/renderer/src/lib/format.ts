/**
 * Format a byte count as a human-readable string with adaptive precision
 * (e.g. 512 B, 4.0 KB, 1.37 GB). Uses binary units (1024).
 *
 * @param bytes Non-negative byte count.
 * @param decimals Fractional digits for values >= 1 KB. Defaults to 2.
 */
export function formatBytes(bytes: number, decimals = 2): string {
  if (!bytes || bytes < 0) return '0 B'
  const k = 1024
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), units.length - 1)
  const value = bytes / Math.pow(k, i)
  return `${value.toFixed(i === 0 ? 0 : decimals)} ${units[i]}`
}

/** Format a fraction (0..1) as a whole-number percentage string, e.g. "72%". */
export function formatPct(fraction: number): string {
  return `${Math.round(fraction * 100)}%`
}

/** Format an epoch-ms timestamp as a short local date, e.g. "20 Jul 2026". */
export function formatDate(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  })
}

import type { CleanupCategory, DriveInfo, Suggestion } from '@shared/types'

const GB = 1024 * 1024 * 1024

/**
 * Derive ranked, human-friendly cleanup recommendations from already-scanned
 * data. This is a pure function — the caller supplies drive info and the full
 * set of cleanup categories, and it returns "safe to clean" suggestions sorted
 * by impact.
 *
 * Rules:
 *  - Any category holding >= 200 MB becomes a suggestion, severity scaled by
 *    size (>=2 GB high, >=500 MB medium, else low).
 *  - A drive under 10% free space raises a high-severity "low disk" alert that
 *    routes the user to the large-file finder.
 *
 * @param drives Current drives from the drive scanner.
 * @param categories All cleanup categories (temp + caches + dev caches).
 * @returns Suggestions sorted by severity then size, highest impact first.
 */
export function buildSuggestions(
  drives: DriveInfo[],
  categories: CleanupCategory[]
): Suggestion[] {
  const suggestions: Suggestion[] = []

  for (const cat of categories) {
    if (cat.size < 200 * 1024 * 1024) continue
    const severity: Suggestion['severity'] =
      cat.size >= 2 * GB ? 'high' : cat.size >= 500 * 1024 * 1024 ? 'medium' : 'low'
    suggestions.push({
      id: `clean-${cat.id}`,
      title: `Clear ${cat.name}`,
      detail: `${cat.description} About ${(cat.size / GB).toFixed(2)} GB reclaimable across ${cat.fileCount.toLocaleString()} files.`,
      size: cat.size,
      severity,
      icon: cat.icon,
      action: { type: 'category', target: cat.id }
    })
  }

  for (const drive of drives) {
    if (drive.total === 0) continue
    const pctFree = drive.free / drive.total
    if (pctFree < 0.1) {
      suggestions.push({
        id: `lowdisk-${drive.letter}`,
        title: `Drive ${drive.letter} is almost full`,
        detail: `Only ${(drive.free / GB).toFixed(1)} GB free (${(pctFree * 100).toFixed(0)}%). Review large files to reclaim space fast.`,
        size: 0,
        severity: 'high',
        icon: 'hard-drive',
        action: { type: 'view', target: 'large-files' }
      })
    }
  }

  const rank = { high: 0, medium: 1, low: 2 }
  return suggestions.sort((a, b) => rank[a.severity] - rank[b.severity] || b.size - a.size)
}

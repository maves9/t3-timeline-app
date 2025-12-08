import { extent } from "d3-array"
import { MS_PER_DAY, MS_PER_YEAR, DEFAULT_FALLBACK_DAYS } from "./timeline-constants"

export type Highlight = {
  id: string
  date: string // ISO string
  title: string
  summary?: string | null
  tags: string[]
}

/**
 * Filters highlights by a selected tag.
 * @param data - Array of highlights to filter
 * @param selectedTag - Tag to filter by, or null to return all
 * @returns Filtered array of highlights
 */
export function filterHighlightsByTag(
  data: Highlight[] | undefined,
  selectedTag: string | null,
): Highlight[] {
  const list = data ?? []
  if (!selectedTag) return list
  return list.filter((h) => h.tags.includes(selectedTag))
}

/**
 * Computes the time domain [min, max] for the timeline scale.
 * Falls back to a 30-day window if no highlights are provided.
 * @param highlights - Array of highlights with date strings
 * @returns Tuple of [minDate, maxDate]
 */
export function computeInitialDomain(highlights: Highlight[]): [Date, Date] {
  const dates = highlights.map((d) => new Date(d.date))
  if (!dates.length) {
    return [
      new Date(Date.now() - 1000 * 60 * 60 * 24 * DEFAULT_FALLBACK_DAYS),
      new Date(),
    ]
  }
  const [min, max] = extent(dates)
  // extent may return (Date | undefined); we know at least one date exists.
  const first = dates[0]!
  const last = dates[dates.length - 1]!
  return [min ?? first, max ?? last]
}

/**
 * Returns a date formatter function appropriate for the given time span.
 * Adapts precision based on zoom level (days vs months vs years).
 * @param spanMs - Time span in milliseconds
 * @returns Formatter function that converts Date to localized string
 */
export function dateLabelFormatterForSpan(spanMs: number): (d: Date) => string {
  return (d: Date) => {
    if (spanMs <= 2 * MS_PER_DAY) {
      return new Intl.DateTimeFormat(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(d)
    }
    if (spanMs <= 60 * MS_PER_DAY) {
      return new Intl.DateTimeFormat(undefined, {
        month: "short",
        day: "numeric",
      }).format(d)
    }
    if (spanMs <= 2 * MS_PER_YEAR) {
      return new Intl.DateTimeFormat(undefined, {
        month: "short",
        year: "numeric",
      }).format(d)
    }
    return new Intl.DateTimeFormat(undefined, { year: "numeric" }).format(d)
  }
}

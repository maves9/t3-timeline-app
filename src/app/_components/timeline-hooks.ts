import { useEffect, useRef, useMemo, useState } from "react"
import { zoom as d3Zoom, zoomIdentity, type D3ZoomEvent } from "d3-zoom"
import { select } from "d3-selection"
import type { ScaleTime } from "d3-scale"
import type { Highlight } from "./timeline-data"
import {
  filterHighlightsByTag,
  computeInitialDomain,
  dateLabelFormatterForSpan,
} from "./timeline-data"
import { scaleTime } from "d3-scale"
import {
  TIMELINE_PADDING,
  TICK_COUNT,
  ZOOM_SCALE_MIN,
  ZOOM_SCALE_MAX,
} from "./timeline-constants"

/**
 * Hook to compute timeline data with memoization
 */
export function useTimelineData(
  highlights: Highlight[] | undefined,
  selectedTag: string | null,
  width: number,
  height: number,
) {
  return useMemo(() => {
    const filtered = filterHighlightsByTag(highlights, selectedTag)
    const domain = computeInitialDomain(filtered)
    const scale = scaleTime()
      .domain(domain)
      .range([TIMELINE_PADDING, width - TIMELINE_PADDING])

    const ticks = scale.ticks(TICK_COUNT)
    const spanMs = Math.abs(+domain[1]! - +domain[0]!)
    const formatter = dateLabelFormatterForSpan(spanMs)

    const points = filtered.map((h) => ({
      ...h,
      x: scale(new Date(h.date)),
      y: height / 2,
    }))

    return { filtered, scale, ticks, formatter, domain, points }
  }, [highlights, selectedTag, width, height])
}

/**
 * Hook to handle timeline zoom behavior
 */
export function useTimelineZoom(
  svgRef: React.RefObject<SVGSVGElement | null>,
  baseScale: ScaleTime<number, number, never>,
  onZoom: (scale: ScaleTime<number, number, never>) => void,
  enabled = true,
) {
  const zoomBehaviorRef = useRef(
    d3Zoom<SVGSVGElement, unknown>().scaleExtent([
      ZOOM_SCALE_MIN,
      ZOOM_SCALE_MAX,
    ]),
  )

  useEffect(() => {
    if (!svgRef.current || !enabled) return

    const svg = select(svgRef.current)
    const zoom = zoomBehaviorRef.current

    zoom.on(
      "zoom",
      (event: D3ZoomEvent<SVGSVGElement, unknown>) => {
        const newScale = event.transform.rescaleX(baseScale)
        onZoom(newScale)
      },
    )

    svg.call(zoom).on("dblclick.zoom", null)
    svg.call((s) => zoom.transform(s, zoomIdentity))

    return () => {
      svg.on(".zoom", null)
    }
  }, [svgRef, baseScale, onZoom, enabled])
}

/**
 * Hook to track element dimensions with ResizeObserver
 */
export function useDimensions(ref: React.RefObject<HTMLElement | null>) {
  const [dimensions, setDimensions] = useState({ width: 800, height: 200 })

  useEffect(() => {
    if (!ref.current) return

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return

      const { width, height } = entry.contentRect
      setDimensions({
        width: width || 800,
        height: Math.max(160, height || 160),
      })
    })

    observer.observe(ref.current)

    // Set initial dimensions
    const rect = ref.current.getBoundingClientRect()
    setDimensions({
      width: rect.width || 800,
      height: Math.max(160, rect.height || 160),
    })

    return () => observer.disconnect()
  }, [ref])

  return dimensions
}

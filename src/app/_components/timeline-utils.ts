import { select, type Selection } from "d3-selection"
import { scaleTime, type ScaleTime } from "d3-scale"
import { extent } from "d3-array"
import { zoom as d3Zoom, zoomIdentity, type D3ZoomEvent } from "d3-zoom"

// Timeline rendering constants
const TIMELINE_PADDING = 60
const TICK_COUNT = 8
const LABEL_COLLISION_PADDING = 6
const TAG_HEIGHT = 18
const TAG_MIN_WIDTH = 36
const TAG_CHAR_WIDTH = 8
const TAG_GAP = 6
const ZOOM_SCALE_MIN = 0.5
const ZOOM_SCALE_MAX = 20
const CIRCLE_RADIUS = 9
const DEFAULT_FALLBACK_DAYS = 30
const FILTER_CLEAR_ANIMATION_DELAY = 20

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

// Time constants for adaptive formatting
const MS_PER_DAY = 24 * 60 * 60 * 1000
const MS_PER_YEAR = 365 * MS_PER_DAY

/**
 * Returns a date formatter function appropriate for the given time span.
 * Adapts precision based on zoom level (days vs months vs years).
 * @param spanMs - Time span in milliseconds
 * @returns Formatter function that converts Date to localized string
 */
function dateLabelFormatterForSpan(spanMs: number): (d: Date) => string {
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

/**
 * Renders an interactive D3 timeline visualization with zoom, pan, and filtering.
 * @param args - Configuration object
 * @param args.root - Container element for tooltips and overlays
 * @param args.wrapper - SVG container element
 * @param args.highlights - Array of timeline events to display
 * @param args.selectedTag - Currently active filter tag
 * @param args.onTagToggle - Callback when a tag is clicked
 * @param args.justClearedFilter - Whether filter was just cleared (for animation)
 * @returns Cleanup function to remove observers and timers
 */
export function renderTimeline(args: {
  root: HTMLDivElement
  wrapper: HTMLDivElement
  highlights: Highlight[] | undefined
  selectedTag: string | null
  onTagToggle: (tag: string) => void
  justClearedFilter: boolean
}): () => void {
  const {
    root,
    wrapper,
    highlights,
    selectedTag,
    onTagToggle,
    justClearedFilter,
  } = args

  let animationTimeout: ReturnType<typeof setTimeout> | null = null

  // draw function (re-created for each call to render)
  const draw = () => {
    // Clear any pending animations
    if (animationTimeout) {
      clearTimeout(animationTimeout)
      animationTimeout = null
    }

    const width = wrapper.clientWidth || 800
    const height = Math.max(160, wrapper.clientHeight || 160)

    const svgSel = select(wrapper)
      .selectAll<SVGSVGElement, unknown>("svg")
      .data([null])
      .join("svg")
      .attr("width", width)
      .attr("height", height)
      .attr("viewBox", `0 0 ${width} ${height}`)
      .attr("class", "block")

    svgSel.selectAll("*").remove()

    const filtered = filterHighlightsByTag(highlights, selectedTag)
    const domain = computeInitialDomain(filtered)
    const x: ScaleTime<number, number, never> = scaleTime()
      .domain(domain)
      .range([TIMELINE_PADDING, width - TIMELINE_PADDING])

    const g = svgSel.append("g")

    // Grid layer
    const gridG = g.append("g").attr("class", "grid pointer-events-none")

    // mid baseline
    g.append("line")
      .attr("x1", TIMELINE_PADDING)
      .attr("x2", width - TIMELINE_PADDING)
      .attr("y1", height / 2)
      .attr("y2", height / 2)
      .attr("class", "stroke-2 [stroke:#ffffff66]")

    // Render grid and tick labels for a given time scale
    const renderGrid = (scale: ScaleTime<number, number, never>) => {
      const ticks: Date[] = scale.ticks(TICK_COUNT)
      const domain2 = scale.domain()
      const spanMs = Math.abs(+domain2[1]! - +domain2[0]!)
      const fmt = dateLabelFormatterForSpan(spanMs)

      gridG
        .selectAll<SVGLineElement, Date>("line.vtick")
        .data(ticks, (d) => d.valueOf())
        .join(
          (enter) => enter.append("line").attr("class", "vtick"),
          (update) => update,
          (exit) => exit.remove(),
        )
        .attr("x1", (d) => scale(d))
        .attr("x2", (d) => scale(d))
        .attr("y1", 16)
        .attr("y2", height - 16)
        .attr(
          "class",
          "vtick [stroke:#ffffff22] stroke-[1px] [shape-rendering:crispEdges]",
        )

      gridG
        .selectAll<SVGTextElement, Date>("text.vtick-label")
        .data(ticks, (d) => d.valueOf())
        .join(
          (enter) =>
            enter
              .append("text")
              .attr(
                "class",
                "vtick-label [fill:#ffffffaa] text-[10px] pointer-events-none select-none",
              )
              .attr("text-anchor", "middle"),
          (update) => update,
          (exit) => exit.remove(),
        )
        .attr("x", (d) => scale(d))
        .attr("y", height - 4)
        .text((d) => fmt(d))
    }

    const groups = g
      .selectAll<SVGGElement, Highlight>("g.point")
      .data(filtered, (d) => d.id)
      .join("g")
      .classed("point", true)
      .attr(
        "transform",
        (d) => `translate(${x(new Date(d.date))}, ${height / 2})`,
      )

    const circles = groups
      .append("circle")
      .attr("r", CIRCLE_RADIUS)
      .attr("class", (_d, i) =>
        [
          i === 1 ? "fill-[hsl(120,70%,50%)]" : "fill-[hsl(220,65%,60%)]",
          "[stroke:#000] stroke-[1px] transition-opacity duration-500 ease-in-out",
        ].join(" "),
      )

    if (justClearedFilter) {
      circles.classed("opacity-0", true)
      animationTimeout = setTimeout(() => {
        select(wrapper).selectAll("g.point circle").classed("opacity-0", false)
        animationTimeout = null
      }, FILTER_CLEAR_ANIMATION_DELAY)
    } else {
      circles.classed("opacity-0", false)
    }

    groups
      .append("text")
      .attr("y", -18)
      .attr("text-anchor", "middle")
      .attr("class", "event-label [fill:#fff] text-[12px]")
      .text((d) => d.title)

    // Label collision detection
    const applyLabelCollision = (scaleFn: (d: Date) => number) => {
      const labelSel = g.selectAll<SVGTextElement, Highlight>(
        "g.point text.event-label",
      )
      type Info = { node: SVGTextElement; cx: number; w: number }
      const infos: Info[] = []
      labelSel.each(function (d) {
        const cx = scaleFn(new Date(d.date))
        const w = this.getComputedTextLength()
        infos.push({ node: this, cx, w })
      })
      infos.sort((a, b) => a.cx - b.cx)

      let lastRight = -Infinity
      for (const info of infos) {
        const left = info.cx - info.w / 2
        const right = info.cx + info.w / 2
        if (left <= lastRight + LABEL_COLLISION_PADDING) {
          select(info.node).attr("display", "none")
        } else {
          select(info.node).attr("display", null)
          lastRight = right
        }
      }
    }

    // Tooltip in the root container
    const tooltip = select(root)
      .selectAll<HTMLDivElement, unknown>(".timeline-tooltip")
      .data([null])
      .join("div")
      .attr(
        "class",
        "timeline-tooltip absolute pointer-events-none bg-black/85 text-white px-2 py-1 rounded text-xs hidden",
      )

    circles
      .on("mouseenter", function (event: MouseEvent, d: Highlight) {
        const rect = wrapper.getBoundingClientRect()
        tooltip
          .classed("hidden", false)
          .html(
            `<strong>${d.title}</strong><br/><small>${new Date(d.date).toLocaleString()}</small>${d.summary ? `<br/><small>${d.summary}</small>` : ""}<br/><small>tags: ${d.tags.join(", ")}</small>`,
          )
          .style("left", `${event.clientX - rect.left + 10}px`)
          .style("top", `${event.clientY - rect.top + 10}px`)
      })
      .on("mouseleave", function () {
        tooltip.classed("hidden", true)
      })

    groups.each(function (d) {
      const gSel = select(this)
      const tagY = TAG_HEIGHT
      const estimatedTagWidth = TAG_MIN_WIDTH + TAG_CHAR_WIDTH
      let xOffset = -((d.tags.length * estimatedTagWidth) / 2)

      d.tags.forEach((tag) => {
        const w = Math.max(TAG_MIN_WIDTH, tag.length * TAG_CHAR_WIDTH)
        const tagG = gSel
          .append("g")
          .attr("transform", `translate(${xOffset}, ${tagY})`)

        tagG
          .append("rect")
          .attr("x", 0)
          .attr("y", -10)
          .attr("rx", 6)
          .attr("ry", 6)
          .attr("width", w)
          .attr("height", TAG_HEIGHT)
          .attr(
            "class",
            selectedTag === tag
              ? "fill-white/10 [stroke:#ffffff] stroke-[0.8px] cursor-pointer"
              : "fill-white/5 [stroke:#ffffff66] stroke-[0.8px] cursor-pointer",
          )
          .on("click", function (event: MouseEvent) {
            event.stopPropagation()
            onTagToggle(tag)
          })

        tagG
          .append("text")
          .attr("x", 8)
          .attr("y", 4)
          .attr("class", "[fill:#fff] text-[10px] pointer-events-none")
          .text(tag)

        xOffset += w + TAG_GAP
      })
    })

    // Zoom behavior
    const svgSelRef = select(wrapper).select<SVGSVGElement>("svg")
    const baseX = x.copy()
    const zoomed = (event: D3ZoomEvent<SVGSVGElement, unknown>) => {
      const zx = event.transform.rescaleX(baseX)
      const groupsSel = svgSelRef.selectAll<SVGGElement, Highlight>("g.point")
      groupsSel.attr(
        "transform",
        (d) => `translate(${zx(new Date(d.date))}, ${height / 2})`,
      )
      applyLabelCollision((d: Date) => zx(d))
      renderGrid(zx)
    }
    const zoom = d3Zoom<SVGSVGElement, unknown>()
      .scaleExtent([ZOOM_SCALE_MIN, ZOOM_SCALE_MAX])
      .on("zoom", zoomed)
    svgSelRef.call(zoom).on("dblclick.zoom", null)
    const applyInitialTransform = (
      sel: Selection<SVGSVGElement, unknown, null, undefined>,
    ) => {
      zoom.transform(sel, zoomIdentity)
    }
    svgSelRef.call(applyInitialTransform)

    // Initial state
    applyLabelCollision((d: Date) => x(d))
    renderGrid(x)
  }

  // Initial draw
  draw()

  // Debounce resize to prevent excessive redraws
  let resizeTimeout: ReturnType<typeof setTimeout> | null = null
  const ro = new ResizeObserver(() => {
    if (resizeTimeout) clearTimeout(resizeTimeout)
    resizeTimeout = setTimeout(() => {
      draw()
      resizeTimeout = null
    }, 100)
  })
  ro.observe(wrapper)

  // Cleanup function
  return () => {
    ro.disconnect()
    if (resizeTimeout) clearTimeout(resizeTimeout)
    if (animationTimeout) clearTimeout(animationTimeout)
    select(root).selectAll(".timeline-tooltip").remove()
  }
}

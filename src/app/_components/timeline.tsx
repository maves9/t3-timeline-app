"use client"

import React, { useEffect, useMemo, useRef, useState, useCallback } from "react"
import { api } from "@/trpc/react"
import { TimelineSVG } from "./TimelineSVG"
import { useTimelineData, useDimensions, useTimelineZoom } from "./timeline-hooks"
import type { ScaleTime } from "d3-scale"

export default function Timeline(): React.ReactElement {
  const svgWrapperRef = useRef<HTMLDivElement | null>(null)
  const svgRef = useRef<SVGSVGElement | null>(null)

  const [selectedTag, setSelectedTag] = useState<string | null>(null)
  const [activeTimelineId, setActiveTimelineId] = useState<number | null>(null)
  const [zoomedScale, setZoomedScale] = useState<ScaleTime<number, number, never> | null>(null)

  // Load timelines and events
  const { data: timelines } = api.timeline.listTimelines.useQuery()
  const { data: highlights } = api.timeline.getHighlights.useQuery(
    activeTimelineId ? { timelineId: activeTimelineId } : undefined,
  )

  // Track dimensions
  const dimensions = useDimensions(svgWrapperRef)

  // Compute timeline data
  const timelineData = useTimelineData(
    highlights,
    selectedTag,
    dimensions.width,
    dimensions.height,
  )

  // Handle zoom
  const handleZoom = useCallback((newScale: ScaleTime<number, number, never>) => {
    setZoomedScale(newScale)
  }, [])

  useTimelineZoom(svgRef, timelineData.scale, handleZoom)

  // Use zoomed scale if available, otherwise base scale
  const currentScale = zoomedScale ?? timelineData.scale
  const currentTicks = currentScale.ticks(8)
  const currentFormatter = timelineData.formatter

  // Recompute points with current scale
  const currentPoints = useMemo(() => {
    return timelineData.filtered.map((h) => ({
      ...h,
      x: currentScale(new Date(h.date)),
      y: dimensions.height / 2,
    }))
  }, [timelineData.filtered, currentScale, dimensions.height])

  // Mutations
  const utils = api.useUtils()
  const createTimeline = api.timeline.createTimeline.useMutation({
    onSuccess: async (res) => {
      setActiveTimelineId(res.id)
      await utils.timeline.listTimelines.invalidate()
      await utils.timeline.getHighlights.invalidate()
    },
  })
  const seedSkyrim = api.timeline.seedSkyrim.useMutation({
    onSuccess: async (res) => {
      setActiveTimelineId(res.id)
      await utils.timeline.listTimelines.invalidate()
      await utils.timeline.getHighlights.invalidate()
    },
  })

  // Ensure a default timeline exists
  useEffect(() => {
    if (!timelines) return
    if (timelines.length === 0 && !createTimeline.isPending) {
      createTimeline.mutate({ title: "My First Timeline" })
      return
    }
    if (timelines.length > 0 && activeTimelineId == null) {
      // timelines[0] is defined because length > 0
      const first = timelines[0]
      if (first) setActiveTimelineId(first.id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timelines, activeTimelineId])

  const canAdd = useMemo(() => !!activeTimelineId, [activeTimelineId])

  return (
    <div className="relative w-full max-w-none px-4 py-6">
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h2 className="mb-2 text-xl font-semibold">Timeline overview</h2>
          <div className="flex items-center gap-2">
            {selectedTag ? (
              <button
                onClick={() => setSelectedTag(null)}
                className="ml-2 rounded bg-white/10 px-3 py-1 text-sm hover:bg-white/20"
              >
                Clear: {selectedTag}
              </button>
            ) : null}
            <button
              onClick={async () => {
                await seedSkyrim.mutateAsync()
              }}
              className="rounded bg-white/10 px-3 py-1 text-sm hover:bg-white/20"
            >
              Seed Skyrim timeline
            </button>
            <button
              disabled={!canAdd || !activeTimelineId}
              onClick={() => {
                if (!activeTimelineId) return
                // Navigate to the dedicated event creation page with the active timeline preselected
                const url = new URL(
                  "/events/new",
                  typeof window !== "undefined"
                    ? window.location.origin
                    : "http://localhost",
                )
                url.searchParams.set("timelineId", String(activeTimelineId))
                window.location.assign(url.toString())
              }}
              className="rounded bg-white/10 px-3 py-1 text-sm hover:bg-white/20 disabled:opacity-50"
            >
              Add event
            </button>
          </div>
        </div>

        {/* Tabs for multiple timelines */}
        {Array.isArray(timelines) && timelines.length > 1 ? (
          <div
            role="tablist"
            aria-label="Timelines"
            className="flex items-center gap-2 overflow-x-auto pb-1"
          >
            {timelines.map((t) => {
              const active = t.id === activeTimelineId
              return (
                <button
                  key={t.id}
                  onClick={() => setActiveTimelineId(t.id)}
                  role="tab"
                  aria-selected={active}
                  tabIndex={active ? 0 : -1}
                  className={[
                    "rounded-full border px-3 py-1 text-sm whitespace-nowrap",
                    active
                      ? "border-white/50 bg-white/20"
                      : "border-white/20 bg-white/10 hover:bg-white/15",
                  ].join(" ")}
                  title={t.description ?? undefined}
                >
                  {t.title}
                </button>
              )
            })}
            <button
              onClick={() => {
                const nextIndex = (timelines?.length ?? 0) + 1
                const title = prompt(
                  "New timeline title",
                  `Timeline ${nextIndex}`,
                )?.trim()
                if (!title) return
                createTimeline.mutate({ title })
              }}
              className="ml-1 rounded-full bg-white/10 px-3 py-1 text-sm hover:bg-white/20"
            >
              + New timeline
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            {/* Single timeline state: show its title and quick add */}
            {timelines?.[0] ? (
              <span className="rounded-full bg-white/10 px-3 py-1 text-sm opacity-80">
                {timelines?.[0]?.title}
              </span>
            ) : null}
            <button
              onClick={() => {
                const nextIndex = (timelines?.length ?? 0) + 1
                const title = prompt(
                  "New timeline title",
                  `Timeline ${nextIndex}`,
                )?.trim()
                if (!title) return
                createTimeline.mutate({ title })
              }}
              className="rounded-full bg-white/10 px-3 py-1 text-sm hover:bg-white/20"
            >
              + New timeline
            </button>
          </div>
        )}
      </div>
      <div
        ref={svgWrapperRef}
        className="rounded-lg bg-white/5 p-4 timeline-root"
      >
        <div className="w-full h-64 md:h-72 lg:h-80">
          <TimelineSVG
            selectedTag={selectedTag}
            onTagToggle={(tag: string) =>
              setSelectedTag((prev) => (prev === tag ? null : tag))
            }
            width={dimensions.width}
            height={dimensions.height}
            scale={currentScale}
            ticks={currentTicks}
            formatter={currentFormatter}
            points={currentPoints}
          />
        </div>
      </div>
    </div>
  )
}

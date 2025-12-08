"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import { api } from "@/trpc/react"
import { renderTimeline } from "./timeline-utils"

export default function Timeline(): React.ReactElement {
  const rootRef = useRef<HTMLDivElement | null>(null)

  const [selectedTag, setSelectedTag] = useState<string | null>(null)
  const prevSelectedTagRef = useRef<string | null | undefined>(undefined)
  const [activeTimelineId, setActiveTimelineId] = useState<number | null>(null)

  // Load timelines and events
  const { data: timelines } = api.timeline.listTimelines.useQuery()
  const { data: highlights } = api.timeline.getHighlights.useQuery(
    activeTimelineId ? { timelineId: activeTimelineId } : undefined,
  )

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

  // Draw/Update the SVG timeline using util
  useEffect(() => {
    const container = rootRef.current
    if (!container) return
    const wrapper = container.querySelector<HTMLDivElement>(".timeline-root")
    if (!wrapper) return

    const justClearedFilter =
      prevSelectedTagRef.current != null && selectedTag == null

    const cleanup = renderTimeline({
      root: container,
      wrapper,
      highlights: highlights,
      selectedTag,
      onTagToggle: (tag: string) =>
        setSelectedTag((prev) => (prev === tag ? null : tag)),
      justClearedFilter,
    })

    return cleanup
  }, [highlights, selectedTag])

  // Track previous tag to animate clear-filter case
  useEffect(() => {
    prevSelectedTagRef.current = selectedTag
  }, [selectedTag])

  const canAdd = useMemo(() => !!activeTimelineId, [activeTimelineId])

  return (
    <div ref={rootRef} className="relative w-full max-w-none px-4 py-6">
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
      <div className="rounded-lg bg-white/5 p-4">
        <div className="timeline-root h-64 w-full md:h-72 lg:h-80" />
      </div>
    </div>
  )
}

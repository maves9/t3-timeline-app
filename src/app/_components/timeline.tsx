/* eslint-disable @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-argument, @typescript-eslint/unbound-method, @typescript-eslint/non-nullable-type-assertion-style, @typescript-eslint/no-unnecessary-type-assertion, @typescript-eslint/no-unsafe-return, react-hooks/exhaustive-deps */
"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/trpc/react";
import { select } from "d3-selection";
import { scaleTime } from "d3-scale";
import { extent } from "d3-array";
import { zoom as d3Zoom, zoomIdentity } from "d3-zoom";

type Highlight = {
  id: string;
  date: string;
  title: string;
  summary?: string | null;
  tags: string[];
};

export default function Timeline(): React.ReactElement {
  const rootRef = useRef<HTMLDivElement | null>(null);

  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const prevSelectedTagRef = useRef<string | null | undefined>(undefined);
  const [activeTimelineId, setActiveTimelineId] = useState<number | null>(null);

  // Load timelines and events
  const { data: timelines } = api.timeline.listTimelines.useQuery();
  const { data: highlights } = api.timeline.getHighlights.useQuery(
    activeTimelineId ? { timelineId: activeTimelineId } : undefined,
  );

  // Mutations
  const utils = api.useUtils();
  const createTimeline = api.timeline.createTimeline.useMutation({
    onSuccess: async (res) => {
      setActiveTimelineId(res.id);
      await utils.timeline.listTimelines.invalidate();
      await utils.timeline.getHighlights.invalidate();
    },
  });
  const seedSkyrim = api.timeline.seedSkyrim.useMutation({
    onSuccess: async (res) => {
      setActiveTimelineId(res.id);
      await utils.timeline.listTimelines.invalidate();
      await utils.timeline.getHighlights.invalidate();
    },
  });

  // Ensure a default timeline exists
  useEffect(() => {
    if (!timelines) return;
    if (timelines.length === 0 && !createTimeline.isPending) {
      createTimeline.mutate({ title: "My First Timeline" });
      return;
    }
    if (timelines.length > 0 && activeTimelineId == null) {
      setActiveTimelineId(timelines[0]!.id);
    }
  }, [timelines]);

  // Draw/Update the SVG timeline
  useEffect(() => {
    const container = rootRef.current;
    if (!container) return;
    const wrapper = container.querySelector(
      ".timeline-root",
    ) as HTMLDivElement | null;
    if (!wrapper) return;

    const padding = 60;

    const draw = () => {
      const width = wrapper.clientWidth || 800;
      const height = Math.max(160, wrapper.clientHeight || 160);

      const svg = select(wrapper)
        .selectAll("svg")
        .data([null])
        .join("svg")
        .attr("width", width)
        .attr("height", height)
        .attr("viewBox", `0 0 ${width} ${height}`)
        .attr("class", "block") as any;

      svg.selectAll("*").remove();

      const data = highlights ?? [];
      const filtered = selectedTag
        ? data.filter((h) => h.tags.includes(selectedTag))
        : data;
      const dates = filtered.map((d) => new Date(d.date));
      const initialDomain = dates.length
        ? (extent(dates) as [Date, Date])
        : ([new Date(Date.now() - 1000 * 60 * 60 * 24 * 30), new Date()] as [
            Date,
            Date,
          ]);
      const x = scaleTime()
        .domain(initialDomain)
        .range([padding, width - padding]);

      const g = svg.append("g");

      // Gridlines group (behind everything else)
      const gridG = g
        .append("g")
        .attr("class", "grid pointer-events-none");
      g.append("line")
        .attr("x1", padding)
        .attr("x2", width - padding)
        .attr("y1", height / 2)
        .attr("y2", height / 2)
        .attr("class", "stroke-2 [stroke:#ffffff66]");

      // Helper to render vertical guide lines and tick labels for a given scale
      const renderGrid = (scaleFn: (d: Date) => number) => {
        const hasTicks = typeof (scaleFn as any).ticks === "function";
        const ticks = hasTicks ? (scaleFn as any).ticks(8) : x.ticks(8);

        // Choose a date formatter based on the current domain span
        const domain: [Date, Date] = (hasTicks && typeof (scaleFn as any).domain === "function")
          ? (scaleFn as any).domain()
          : x.domain();
        const spanMs = Math.abs(+domain[1] - +domain[0]);
        const oneDay = 24 * 60 * 60 * 1000;
        const oneYear = 365 * oneDay;
        const fmt = (d: Date) => {
          // Use Intl.DateTimeFormat to avoid adding deps
          if (spanMs <= 2 * oneDay) {
            // Show time with short month/day
            return new Intl.DateTimeFormat(undefined, {
              month: "short",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            }).format(d);
          }
          if (spanMs <= 60 * oneDay) {
            return new Intl.DateTimeFormat(undefined, {
              month: "short",
              day: "numeric",
            }).format(d);
          }
          if (spanMs <= 2 * oneYear) {
            return new Intl.DateTimeFormat(undefined, {
              month: "short",
              year: "numeric",
            }).format(d);
          }
          return new Intl.DateTimeFormat(undefined, { year: "numeric" }).format(d);
        };

        const lines = (gridG as any)
          .selectAll("line.vtick")
          .data(ticks, (d: any) => d.valueOf());

        lines
          .enter()
          .append("line")
          .attr("class", "vtick")
          .merge(lines as any)
          .attr("x1", (d: Date) => scaleFn(d))
          .attr("x2", (d: Date) => scaleFn(d))
          .attr("y1", 16)
          .attr("y2", height - 16)
          .attr(
            "class",
            "vtick [stroke:#ffffff22] stroke-[1px] [shape-rendering:crispEdges]",
          );

        lines.exit().remove();

        // Labels for ticks
        const labels = (gridG as any)
          .selectAll("text.vtick-label")
          .data(ticks, (d: any) => d.valueOf());

        labels
          .enter()
          .append("text")
          .attr("class", "vtick-label [fill:#ffffffaa] text-[10px] pointer-events-none select-none")
          .attr("text-anchor", "middle")
          .merge(labels as any)
          .attr("x", (d: Date) => scaleFn(d))
          .attr("y", height - 4)
          .text((d: Date) => fmt(d));

        labels.exit().remove();
      };

      const groups = g
        .selectAll("g.point")
        .data(filtered)
        .join("g")
        .classed("point", true)
        .attr(
          "transform",
          (d: Highlight) => `translate(${x(new Date(d.date))}, ${height / 2})`,
        );

      const circles = groups
        .append("circle")
        .attr("r", 9)
        .attr("class", (_d: Highlight, i: number) =>
          [
            i === 1
              ? "fill-[hsl(120,70%,50%)]"
              : "fill-[hsl(220,65%,60%)]",
            "[stroke:#000] stroke-[1px] transition-opacity duration-500 ease-in-out",
          ].join(" ")
        );

      const justClearedFilter =
        prevSelectedTagRef.current != null && selectedTag == null;
      if (justClearedFilter) {
        circles.classed("opacity-0", true);
        setTimeout(() => {
          select(wrapper)
            .selectAll("g.point circle")
            .classed("opacity-0", false);
        }, 20);
      } else {
        circles.classed("opacity-0", false);
      }

      groups
        .append("text")
        .attr("y", -18)
        .attr("text-anchor", "middle")
        .attr("class", "event-label [fill:#fff] text-[12px]")
        .text((d: Highlight) => d.title);

      // Utility: hide overlapping labels based on current scale function
      const applyLabelCollision = (scaleFn: (d: Date) => number) => {
        const paddingPx = 6;
        const labelSel = g.selectAll("g.point text.event-label");
        type Info = { node: SVGTextElement; cx: number; w: number };
        const infos: Info[] = (labelSel.nodes() as Element[])
          .map((nd) => {
            const node = nd as SVGTextElement;
            const s = select(node) as any;
            const d = s.datum() as Highlight;
            const cx = scaleFn(new Date(d.date));
            const w = node.getComputedTextLength();
            return { node, cx, w } as Info;
          })
          .sort((a: Info, b: Info) => a.cx - b.cx);

        let lastRight = -Infinity;
        for (const info of infos) {
          const left = info.cx - info.w / 2;
          const right = info.cx + info.w / 2;
          if (left <= lastRight + paddingPx) {
            select(info.node).attr("display", "none");
          } else {
            select(info.node).attr("display", null);
            lastRight = right;
          }
        }
      };

      const tooltip = select(rootRef.current as HTMLDivElement)
        .selectAll<HTMLDivElement, unknown>(".timeline-tooltip")
        .data([null])
        .join("div")
        .attr(
          "class",
          "timeline-tooltip absolute pointer-events-none bg-black/85 text-white px-2 py-1 rounded text-xs hidden",
        );

      circles
        .on("mouseenter", function (event: any, d: Highlight) {
          const rect = wrapper.getBoundingClientRect();
          tooltip
            .classed("hidden", false)
            .html(
              `<strong>${d.title}</strong><br/><small>${new Date(d.date).toLocaleString()}</small>${d.summary ? `<br/><small>${d.summary}</small>` : ""}<br/><small>tags: ${d.tags.join(", ")}</small>`,
            )
            .style(
              "left",
              `${(event as MouseEvent).clientX - rect.left + 10}px`,
            )
            .style("top", `${(event as MouseEvent).clientY - rect.top + 10}px`);
        })
        .on("mouseleave", function () {
          tooltip.classed("hidden", true);
        });

      groups.each(function (this: any, d: Highlight) {
        const g = select(this as unknown as SVGGElement);
        const tagY = 18;
        const gap = 6;
        let xOffset = -((d.tags.length * 48) / 2);

        d.tags.forEach((tag: string) => {
          const w = Math.max(36, tag.length * 8);
          const tagG = g
            .append("g")
            .attr("transform", `translate(${xOffset}, ${tagY})`);

          tagG
            .append("rect")
            .attr("x", 0)
            .attr("y", -10)
            .attr("rx", 6)
            .attr("ry", 6)
            .attr("width", w)
            .attr("height", 18)
            .attr(
              "class",
              selectedTag === tag
                ? "fill-white/10 [stroke:#ffffff] stroke-[0.8px] cursor-pointer"
                : "fill-white/5 [stroke:#ffffff66] stroke-[0.8px] cursor-pointer",
            )
            .on("click", function (event: any) {
              event.stopPropagation();
              setSelectedTag((prev) => (prev === tag ? null : tag));
            });

          tagG
            .append("text")
            .attr("x", 8)
            .attr("y", 4)
            .attr("class", "[fill:#fff] text-[10px] pointer-events-none")
            .text(tag);

          xOffset += w + gap;
        });
      });

      // Attach zoom after initial draw
      try {
        const svgSel = select(wrapper).select("svg");
        const baseX = x.copy();
        const zoomed = (event: any) => {
          const zx = event.transform.rescaleX(baseX);
          const groupsSel = svgSel.selectAll<SVGGElement, Highlight>("g.point");
          groupsSel.attr(
            "transform",
            (d: Highlight) =>
              `translate(${zx(new Date(d.date))}, ${height / 2})`,
          );
          applyLabelCollision((d: Date) => zx(d));

          // Update gridlines according to zoomed scale
          renderGrid((d: Date) => zx(d));
        };
        const zoom = d3Zoom().scaleExtent([0.5, 20]).on("zoom", zoomed);
        svgSel.call(zoom as any).on("dblclick.zoom", null);
        svgSel.call(zoom.transform as any, zoomIdentity);
      } catch {}

      // Initial label collision pass
      applyLabelCollision((d: Date) => x(d));

      // Initial gridlines render
      renderGrid((d: Date) => x(d));
    };

    draw();
    const ro = new ResizeObserver(() => draw());
    ro.observe(wrapper);

    return () => {
      ro.disconnect();
      select(rootRef.current as HTMLDivElement)
        .selectAll(".timeline-tooltip")
        .remove();
    };
  }, [highlights, selectedTag]);

  // Track previous tag to animate clear-filter case
  useEffect(() => {
    prevSelectedTagRef.current = selectedTag;
  }, [selectedTag]);

  const canAdd = useMemo(() => !!activeTimelineId, [activeTimelineId]);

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
                await seedSkyrim.mutateAsync();
              }}
              className="rounded bg-white/10 px-3 py-1 text-sm hover:bg-white/20"
            >
              Seed Skyrim timeline
            </button>
            <button
              disabled={!canAdd || !activeTimelineId}
              onClick={() => {
                if (!activeTimelineId) return;
                // Navigate to the dedicated event creation page with the active timeline preselected
                const url = new URL(
                  "/events/new",
                  typeof window !== "undefined" ? window.location.origin : "http://localhost",
                );
                url.searchParams.set("timelineId", String(activeTimelineId));
                window.location.assign(url.toString());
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
              const active = t.id === activeTimelineId;
              return (
                <button
                  key={t.id}
                  onClick={() => setActiveTimelineId(t.id)}
                  role="tab"
                  aria-selected={active}
                  tabIndex={active ? 0 : -1}
                  className={[
                    "rounded-full px-3 py-1 text-sm whitespace-nowrap border",
                    active
                      ? "bg-white/20 border-white/50"
                      : "bg-white/10 hover:bg-white/15 border-white/20",
                  ].join(" ")}
                  title={t.description ?? undefined}
                >
                  {t.title}
                </button>
              );
            })}
            <button
              onClick={() => {
                const nextIndex = (timelines?.length ?? 0) + 1;
                const title = prompt("New timeline title", `Timeline ${nextIndex}`)?.trim();
                if (!title) return;
                createTimeline.mutate({ title });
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
                {timelines[0]!.title}
              </span>
            ) : null}
            <button
              onClick={() => {
                const nextIndex = (timelines?.length ?? 0) + 1;
                const title = prompt("New timeline title", `Timeline ${nextIndex}`)?.trim();
                if (!title) return;
                createTimeline.mutate({ title });
              }}
              className="rounded-full bg-white/10 px-3 py-1 text-sm hover:bg-white/20"
            >
              + New timeline
            </button>
          </div>
        )}
      </div>
      <div className="rounded-lg bg-white/5 p-4">
        <div className="timeline-root w-full h-64 md:h-72 lg:h-80" />
      </div>
    </div>
  );
}

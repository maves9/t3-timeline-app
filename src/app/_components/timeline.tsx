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
  const createEvent = api.timeline.createEvent.useMutation({
    onSuccess: async () => {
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

    const height = 160;
    const padding = 60;

    const draw = () => {
      const width = wrapper.clientWidth || 800;

      const svg = select(wrapper)
        .selectAll("svg")
        .data([null])
        .join("svg")
        .attr("width", width)
        .attr("height", height)
        .attr("viewBox", `0 0 ${width} ${height}`)
        .style("display", "block") as any;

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
      g.append("line")
        .attr("x1", padding)
        .attr("x2", width - padding)
        .attr("y1", height / 2)
        .attr("y2", height / 2)
        .attr("stroke", "#ffffff66")
        .attr("stroke-width", 2);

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
        .attr("fill", (_d: Highlight, i: number) =>
          i === 1 ? "hsl(120,70%,50%)" : "hsl(220,65%,60%)",
        )
        .attr("stroke", "#000")
        .attr("stroke-width", 1);

      const justClearedFilter =
        prevSelectedTagRef.current != null && selectedTag == null;
      if (justClearedFilter) {
        circles.style("opacity", 0).style("transition", "opacity 500ms ease");
        setTimeout(() => {
          select(wrapper).selectAll("g.point circle").style("opacity", 1);
        }, 20);
      } else {
        circles.style("opacity", 1).style("transition", "none");
      }

      groups
        .append("text")
        .attr("y", -18)
        .attr("text-anchor", "middle")
        .attr("fill", "#fff")
        .attr("font-size", 12)
        .text((d: Highlight) => d.title);

      // Utility: hide overlapping labels based on current scale function
      const applyLabelCollision = (scaleFn: (d: Date) => number) => {
        const paddingPx = 6;
        const labelSel = g.selectAll("g.point text");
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
        .attr("class", "timeline-tooltip")
        .style("position", "absolute")
        .style("pointer-events", "none")
        .style("background", "rgba(0,0,0,0.85)")
        .style("color", "#fff")
        .style("padding", "6px 8px")
        .style("border-radius", "6px")
        .style("font-size", "12px")
        .style("display", "none");

      circles
        .on("mouseenter", function (event: any, d: Highlight) {
          const rect = wrapper.getBoundingClientRect();
          tooltip
            .style("display", "block")
            .html(
              `<strong>${d.title}</strong><br/><small>${new Date(d.date).toLocaleString()}</small><br/><small>${d.tags.join(", ")}</small>`,
            )
            .style(
              "left",
              `${(event as MouseEvent).clientX - rect.left + 10}px`,
            )
            .style("top", `${(event as MouseEvent).clientY - rect.top + 10}px`);
        })
        .on("mouseleave", function () {
          tooltip.style("display", "none");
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
            .attr("fill", selectedTag === tag ? "#ffffff22" : "#ffffff12")
            .attr("stroke", selectedTag === tag ? "#fff" : "#ffffff66")
            .attr("stroke-width", 0.8)
            .style("cursor", "pointer")
            .on("click", function (event: any) {
              event.stopPropagation();
              setSelectedTag((prev) => (prev === tag ? null : tag));
            });

          tagG
            .append("text")
            .attr("x", 8)
            .attr("y", 4)
            .attr("fill", "#fff")
            .attr("font-size", 10)
            .text(tag)
            .style("pointer-events", "none");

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
        };
        const zoom = d3Zoom().scaleExtent([0.5, 20]).on("zoom", zoomed);
        svgSel.call(zoom as any).on("dblclick.zoom", null);
        svgSel.call(zoom.transform as any, zoomIdentity);
      } catch {}

      // Initial label collision pass
      applyLabelCollision((d: Date) => x(d));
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
    <div ref={rootRef} className="relative w-full max-w-4xl px-4 py-6">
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
              const now = new Date();
              createEvent.mutate({
                timelineId: activeTimelineId,
                title: `New Event ${now.toLocaleTimeString()}`,
                date: now,
                tags: ["demo"],
              });
            }}
            className="rounded bg-white/10 px-3 py-1 text-sm hover:bg-white/20 disabled:opacity-50"
          >
            Add demo event
          </button>
        </div>
      </div>
      <div className="rounded-lg bg-white/5 p-4">
        <div className="timeline-root w-full" />
      </div>
    </div>
  );
}

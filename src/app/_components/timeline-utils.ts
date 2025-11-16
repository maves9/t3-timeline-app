import { select, type Selection } from "d3-selection";
import { scaleTime, type ScaleTime } from "d3-scale";
import { extent } from "d3-array";
import { zoom as d3Zoom, zoomIdentity } from "d3-zoom";

export type Highlight = {
  id: string;
  date: string; // ISO string
  title: string;
  summary?: string | null;
  tags: string[];
};

export function filterHighlightsByTag(
  data: Highlight[] | undefined,
  selectedTag: string | null,
): Highlight[] {
  const list = data ?? [];
  if (!selectedTag) return list;
  return list.filter((h) => h.tags.includes(selectedTag));
}

export function computeInitialDomain(highlights: Highlight[]): [Date, Date] {
  const dates = highlights.map((d) => new Date(d.date));
  if (!dates.length) {
    return [
      new Date(Date.now() - 1000 * 60 * 60 * 24 * 30),
      new Date(),
    ];
  }
  const [min, max] = extent(dates);
  // extent may return (Date | undefined); we know at least one date exists.
  const first = dates[0]!;
  const last = dates[dates.length - 1]!;
  return [min ?? first, max ?? last];
}

function dateLabelFormatterForSpan(spanMs: number): (d: Date) => string {
  const oneDay = 24 * 60 * 60 * 1000;
  const oneYear = 365 * oneDay;
  return (d: Date) => {
    if (spanMs <= 2 * oneDay) {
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
}

export function renderTimeline(args: {
  root: HTMLDivElement;
  wrapper: HTMLDivElement;
  highlights: Highlight[] | undefined;
  selectedTag: string | null;
  onTagToggle: (tag: string) => void;
  justClearedFilter: boolean;
}): () => void {
  const { root, wrapper, highlights, selectedTag, onTagToggle, justClearedFilter } = args;

  const padding = 60;

  // draw function (re-created for each call to render)
  const draw = () => {
    const width = wrapper.clientWidth || 800;
    const height = Math.max(160, wrapper.clientHeight || 160);

    const svgSel = select(wrapper)
      .selectAll<SVGSVGElement, unknown>("svg")
      .data([null])
      .join("svg")
      .attr("width", width)
      .attr("height", height)
      .attr("viewBox", `0 0 ${width} ${height}`)
      .attr("class", "block");

    svgSel.selectAll("*").remove();

    const filtered = filterHighlightsByTag(highlights, selectedTag);
    const domain = computeInitialDomain(filtered);
    const x: ScaleTime<number, number, never> = scaleTime()
      .domain(domain)
      .range([padding, width - padding]);

    const g = svgSel.append("g");

    // Grid layer
    const gridG = g.append("g").attr("class", "grid pointer-events-none");

    // mid baseline
    g.append("line")
      .attr("x1", padding)
      .attr("x2", width - padding)
      .attr("y1", height / 2)
      .attr("y2", height / 2)
      .attr("class", "stroke-2 [stroke:#ffffff66]");

    // Render grid and tick labels for a given time scale
    const renderGrid = (scale: ScaleTime<number, number, never>) => {
      const ticks: Date[] = scale.ticks(8);
      const domain2 = scale.domain();
      const spanMs = Math.abs(+domain2[1]! - +domain2[0]!);
      const fmt = dateLabelFormatterForSpan(spanMs);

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
        );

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
        .text((d) => fmt(d));
    };

    const groups = g
      .selectAll<SVGGElement, Highlight>("g.point")
      .data(filtered, (d) => d.id)
      .join("g")
      .classed("point", true)
      .attr("transform", (d) => `translate(${x(new Date(d.date))}, ${height / 2})`);

    const circles = groups
      .append("circle")
      .attr("r", 9)
      .attr("class", (_d, i) =>
        [
          i === 1 ? "fill-[hsl(120,70%,50%)]" : "fill-[hsl(220,65%,60%)]",
          "[stroke:#000] stroke-[1px] transition-opacity duration-500 ease-in-out",
        ].join(" "),
      );

    if (justClearedFilter) {
      circles.classed("opacity-0", true);
      setTimeout(() => {
        select(wrapper).selectAll("g.point circle").classed("opacity-0", false);
      }, 20);
    } else {
      circles.classed("opacity-0", false);
    }

    groups
      .append("text")
      .attr("y", -18)
      .attr("text-anchor", "middle")
      .attr("class", "event-label [fill:#fff] text-[12px]")
      .text((d) => d.title);

    // Label collision detection
    const applyLabelCollision = (scaleFn: (d: Date) => number) => {
      const paddingPx = 6;
      const labelSel = g.selectAll<SVGTextElement, Highlight>(
        "g.point text.event-label",
      );
      type Info = { node: SVGTextElement; cx: number; w: number };
      const infos: Info[] = [];
      labelSel.each(function (d) {
        const cx = scaleFn(new Date(d.date));
        const w = this.getComputedTextLength();
        infos.push({ node: this, cx, w });
      });
      infos.sort((a, b) => a.cx - b.cx);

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

    // Tooltip in the root container
    const tooltip = select(root)
      .selectAll<HTMLDivElement, unknown>(".timeline-tooltip")
      .data([null])
      .join("div")
      .attr(
        "class",
        "timeline-tooltip absolute pointer-events-none bg-black/85 text-white px-2 py-1 rounded text-xs hidden",
      );

    circles
      .on("mouseenter", function (event: MouseEvent, d: Highlight) {
        const rect = wrapper.getBoundingClientRect();
        tooltip
          .classed("hidden", false)
          .html(
            `<strong>${d.title}</strong><br/><small>${new Date(d.date).toLocaleString()}</small>${d.summary ? `<br/><small>${d.summary}</small>` : ""}<br/><small>tags: ${d.tags.join(", ")}</small>`,
          )
          .style("left", `${event.clientX - rect.left + 10}px`)
          .style("top", `${event.clientY - rect.top + 10}px`);
      })
      .on("mouseleave", function () {
        tooltip.classed("hidden", true);
      });

    groups.each(function (d) {
      const gSel = select(this);
      const tagY = 18;
      const gap = 6;
      let xOffset = -((d.tags.length * 48) / 2);

      d.tags.forEach((tag) => {
        const w = Math.max(36, tag.length * 8);
        const tagG = gSel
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
          .on("click", function (event: MouseEvent) {
            event.stopPropagation();
            onTagToggle(tag);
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

    // Zoom behavior
    const svgSelRef = select(wrapper).select<SVGSVGElement>("svg");
    const baseX = x.copy();
    const zoomed = (event: { transform: { rescaleX: (scale: ScaleTime<number, number, never>) => ScaleTime<number, number, never> } }) => {
      const zx = event.transform.rescaleX(baseX);
      const groupsSel = svgSelRef.selectAll<SVGGElement, Highlight>("g.point");
      groupsSel.attr(
        "transform",
        (d) => `translate(${zx(new Date(d.date))}, ${height / 2})`,
      );
      applyLabelCollision((d: Date) => zx(d));
      renderGrid(zx);
    };
    const zoom = d3Zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.5, 20])
      .on("zoom", zoomed);
    svgSelRef.call(zoom).on("dblclick.zoom", null);
    const applyInitialTransform = (
      sel: Selection<SVGSVGElement, unknown, null, undefined>,
    ) => {
      zoom.transform(sel, zoomIdentity);
    };
    svgSelRef.call(applyInitialTransform);

    // Initial state
  applyLabelCollision((d: Date) => x(d));
  renderGrid(x);
  };

  // Initial draw
  draw();

  const ro = new ResizeObserver(() => draw());
  ro.observe(wrapper);

  // Cleanup
  return () => {
    ro.disconnect();
    select(root).selectAll(".timeline-tooltip").remove();
  };
}

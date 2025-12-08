"use client"

import React from "react"
import type { ScaleTime } from "d3-scale"
import type { Highlight } from "./timeline-data"
import { EventPoint } from "./EventPoint"
import { TIMELINE_PADDING } from "./timeline-constants"

interface TimelineSVGProps {
  selectedTag: string | null
  onTagToggle: (tag: string) => void
  width: number
  height: number
  scale: ScaleTime<number, number, never>
  ticks: Date[]
  formatter: (d: Date) => string
  points: Array<Highlight & { x: number; y: number }>
}

export const TimelineSVG = React.memo(function TimelineSVG({
  selectedTag,
  onTagToggle,
  width,
  height,
  scale,
  ticks,
  formatter,
  points,
}: TimelineSVGProps) {

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="block"
    >
      {/* Grid layer */}
      <g className="grid pointer-events-none">
        {/* Grid ticks */}
        {ticks.map((tick, i) => {
          const x = scale(tick)
          return (
            <g key={i}>
              <line
                x1={x}
                x2={x}
                y1={16}
                y2={height - 16}
                className="[stroke:#ffffff22] stroke-[1px] [shape-rendering:crispEdges]"
              />
              <text
                x={x}
                y={height - 4}
                textAnchor="middle"
                className="[fill:#ffffffaa] text-[10px] pointer-events-none select-none"
              >
                {formatter(tick)}
              </text>
            </g>
          )
        })}
      </g>

      {/* Baseline */}
      <line
        x1={TIMELINE_PADDING}
        x2={width - TIMELINE_PADDING}
        y1={height / 2}
        y2={height / 2}
        className="stroke-2 [stroke:#ffffff66]"
      />

      {/* Events */}
      {points.map((point, i) => (
        <EventPoint
          key={point.id}
          point={point}
          selectedTag={selectedTag}
          onTagToggle={onTagToggle}
          colorIndex={i}
        />
      ))}
    </svg>
  )
})

"use client"

import React from "react"
import type { Highlight } from "./timeline-data"
import {
  CIRCLE_RADIUS,
  TAG_HEIGHT,
  TAG_MIN_WIDTH,
  TAG_CHAR_WIDTH,
  TAG_GAP,
} from "./timeline-constants"

interface EventPointProps {
  point: Highlight & { x: number; y: number }
  selectedTag: string | null
  onTagToggle: (tag: string) => void
  colorIndex: number
}

export function EventPoint({
  point,
  selectedTag,
  onTagToggle,
  colorIndex,
}: EventPointProps) {
  const color =
    colorIndex === 1 ? "hsl(120,70%,50%)" : "hsl(220,65%,60%)"

  const estimatedTagWidth = TAG_MIN_WIDTH + TAG_CHAR_WIDTH
  let xOffset = -((point.tags.length * estimatedTagWidth) / 2)

  return (
    <g transform={`translate(${point.x}, ${point.y})`} className="point">
      {/* Circle */}
      <circle
        r={CIRCLE_RADIUS}
        fill={color}
        stroke="#000"
        strokeWidth={1}
        className="transition-opacity duration-500 ease-in-out"
      />

      {/* Title */}
      <text
        y={-18}
        textAnchor="middle"
        className="event-label [fill:#fff] text-[12px] select-none"
      >
        {point.title}
      </text>

      {/* Tags */}
      {point.tags.map((tag) => {
        const w = Math.max(TAG_MIN_WIDTH, tag.length * TAG_CHAR_WIDTH)
        const tagElement = (
          <g key={tag} transform={`translate(${xOffset}, ${TAG_HEIGHT})`}>
            <rect
              x={0}
              y={-10}
              rx={6}
              ry={6}
              width={w}
              height={TAG_HEIGHT}
              className={
                selectedTag === tag
                  ? "fill-white/10 [stroke:#ffffff] stroke-[0.8px] cursor-pointer"
                  : "fill-white/5 [stroke:#ffffff66] stroke-[0.8px] cursor-pointer"
              }
              onClick={(e) => {
                e.stopPropagation()
                onTagToggle(tag)
              }}
            />
            <text
              x={8}
              y={4}
              className="[fill:#fff] text-[10px] pointer-events-none select-none"
            >
              {tag}
            </text>
          </g>
        )
        xOffset += w + TAG_GAP
        return tagElement
      })}
    </g>
  )
}

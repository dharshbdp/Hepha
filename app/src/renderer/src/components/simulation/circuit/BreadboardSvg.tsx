/**
 * BreadboardSvg — Interactive Half-Size 400-Point Breadboard
 * Phase 2 Circuit Builder (v0.5)
 *
 * Renders:
 * - 30 terminal rows with columns A-E and F-J separated by center trough.
 * - Top and bottom dual power rails (+ / -).
 * - Internal continuity highlight: hovering over any hole reveals its connected metal clip strip.
 * - Interactive click-to-wire terminal targets.
 */

import React, { useState } from 'react'
import {
  BREADBOARD_ROWS,
  BREADBOARD_COLS_TOP,
  BREADBOARD_COLS_BOTTOM
} from '@simulator'

export interface BreadboardSvgProps {
  x: number
  y: number
  activeTerminalId?: string | null
  onTerminalClick?: (terminalId: string, clientX: number, clientY: number) => void
  onTerminalHover?: (terminalId: string | null) => void
}

export const BreadboardSvg: React.FC<BreadboardSvgProps> = ({
  x,
  y,
  activeTerminalId,
  onTerminalClick,
  onTerminalHover
}) => {
  const [hoveredStrip, setHoveredStrip] = useState<string | null>(null)

  // Layout parameters
  const colPitch = 15
  const rowPitch = 13
  const startX = 35
  const boardWidth = 30 * colPitch + 70 // approx 520px
  const boardHeight = 220

  const handleHoleEnter = (termId: string): void => {
    onTerminalHover?.(termId)
    // Identify strip
    if (termId.startsWith('bb:top_+')) setHoveredStrip('top_+')
    else if (termId.startsWith('bb:top_-')) setHoveredStrip('top_-')
    else if (termId.startsWith('bb:bottom_+')) setHoveredStrip('bottom_+')
    else if (termId.startsWith('bb:bottom_-')) setHoveredStrip('bottom_-')
    else {
      // Row strip e.g. "bb:10a" -> row 10 top
      const match = termId.match(/bb:(\d+)([a-j])/)
      if (match) {
        const row = match[1]
        const col = match[2]
        const isTop = ['a', 'b', 'c', 'd', 'e'].includes(col)
        setHoveredStrip(`row_${row}_${isTop ? 'top' : 'bottom'}`)
      }
    }
  }

  const handleHoleLeave = (): void => {
    onTerminalHover?.(null)
    setHoveredStrip(null)
  }

  return (
    <g transform={`translate(${x}, ${y})`} className="circuit-breadboard">
      {/* Outer Breadboard Drop Shadow */}
      <rect
        x="2"
        y="4"
        width={boardWidth}
        height={boardHeight}
        rx="8"
        fill="rgba(0, 0, 0, 0.45)"
        filter="blur(4px)"
      />

      {/* Main Breadboard Casing (Subtle Tech Texture) */}
      <rect
        x="0"
        y="0"
        width={boardWidth}
        height={boardHeight}
        rx="6"
        fill="#27272a"
        stroke="#3f3f46"
        strokeWidth="1.5"
      />

      {/* Center Divider Trough */}
      <rect
        x="15"
        y="106"
        width={boardWidth - 30}
        height="12"
        rx="2"
        fill="#18181b"
        stroke="#27272a"
        strokeWidth="1"
      />

      {/* ------------------------------------------------------------------ */}
      {/* Power Rail Stripes (+ Red, - Blue)                                 */}
      {/* ------------------------------------------------------------------ */}
      {/* Top Rails */}
      <line x1="28" y1="18" x2={boardWidth - 28} y2="18" stroke="#ef4444" strokeWidth="1" opacity="0.7" />
      <text x="18" y="21" fill="#ef4444" fontSize="10" fontWeight="bold" fontFamily="sans-serif">+</text>
      <line x1="28" y1="36" x2={boardWidth - 28} y2="36" stroke="#3b82f6" strokeWidth="1" opacity="0.7" />
      <text x="18" y="39" fill="#3b82f6" fontSize="11" fontWeight="bold" fontFamily="sans-serif">-</text>

      {/* Bottom Rails */}
      <line x1="28" y1="186" x2={boardWidth - 28} y2="186" stroke="#ef4444" strokeWidth="1" opacity="0.7" />
      <text x="18" y="189" fill="#ef4444" fontSize="10" fontWeight="bold" fontFamily="sans-serif">+</text>
      <line x1="28" y1="204" x2={boardWidth - 28} y2="204" stroke="#3b82f6" strokeWidth="1" opacity="0.7" />
      <text x="18" y="207" fill="#3b82f6" fontSize="11" fontWeight="bold" fontFamily="sans-serif">-</text>

      {/* Column Row Numbers (1, 5, 10, 15, 20, 25, 30) */}
      {Array.from({ length: BREADBOARD_ROWS }).map((_, idx) => {
        const row = idx + 1
        const cx = startX + idx * colPitch
        const showLabel = row === 1 || row % 5 === 0

        return (
          <React.Fragment key={`lbl-${row}`}>
            {showLabel && (
              <>
                <text x={cx} y="49" fill="#71717a" fontSize="7.5" fontFamily="monospace" textAnchor="middle">
                  {row}
                </text>
                <text x={cx} y="179" fill="#71717a" fontSize="7.5" fontFamily="monospace" textAnchor="middle">
                  {row}
                </text>
              </>
            )}
          </React.Fragment>
        )
      })}

      {/* Row Letters: A, B, C, D, E (Top) and F, G, H, I, J (Bottom) */}
      {BREADBOARD_COLS_TOP.map((letter, i) => (
        <text key={`l-top-${letter}`} x="26" y={58 + i * rowPitch + 4} fill="#71717a" fontSize="7.5" fontFamily="monospace" textAnchor="middle">
          {letter.toUpperCase()}
        </text>
      ))}
      {BREADBOARD_COLS_BOTTOM.map((letter, i) => (
        <text key={`l-bot-${letter}`} x="26" y={124 + i * rowPitch + 4} fill="#71717a" fontSize="7.5" fontFamily="monospace" textAnchor="middle">
          {letter.toUpperCase()}
        </text>
      ))}

      {/* ------------------------------------------------------------------ */}
      {/* 30 Terminal Rows (Top: a-e, Bottom: f-j)                           */}
      {/* ------------------------------------------------------------------ */}
      {Array.from({ length: BREADBOARD_ROWS }).map((_, rIdx) => {
        const row = rIdx + 1
        const cx = startX + rIdx * colPitch
        const isTopStripHovered = hoveredStrip === `row_${row}_top`
        const isBotStripHovered = hoveredStrip === `row_${row}_bottom`

        return (
          <g key={`row-${row}`}>
            {/* Top Strip Highlight (a - e) */}
            {isTopStripHovered && (
              <rect
                x={cx - 5}
                y="52"
                width="10"
                height={5 * rowPitch}
                rx="3"
                fill="rgba(59, 130, 246, 0.2)"
                stroke="#3b82f6"
                strokeWidth="0.8"
                strokeDasharray="2,2"
              />
            )}

            {/* Bottom Strip Highlight (f - j) */}
            {isBotStripHovered && (
              <rect
                x={cx - 5}
                y="118"
                width="10"
                height={5 * rowPitch}
                rx="3"
                fill="rgba(59, 130, 246, 0.2)"
                stroke="#3b82f6"
                strokeWidth="0.8"
                strokeDasharray="2,2"
              />
            )}

            {/* Top Holes: a, b, c, d, e */}
            {BREADBOARD_COLS_TOP.map((col, cIdx) => {
              const termId = `bb:${row}${col}`
              const cy = 58 + cIdx * rowPitch
              const isSelected = activeTerminalId === termId

              return (
                <g
                  key={termId}
                  className="bb-hole"
                  onClick={(e) => onTerminalClick?.(termId, e.clientX, e.clientY)}
                  onMouseEnter={() => handleHoleEnter(termId)}
                  onMouseLeave={handleHoleLeave}
                  style={{ cursor: 'pointer' }}
                >
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isSelected ? 4.5 : 3}
                    fill={isSelected ? '#3b82f6' : isTopStripHovered ? '#3f3f46' : '#18181b'}
                    stroke={isSelected ? '#60a5fa' : '#52525b'}
                    strokeWidth={isSelected ? 1.5 : 0.75}
                  />
                  <circle cx={cx} cy={cy} r="1.2" fill="#09090b" />
                </g>
              )
            })}

            {/* Bottom Holes: f, g, h, i, j */}
            {BREADBOARD_COLS_BOTTOM.map((col, cIdx) => {
              const termId = `bb:${row}${col}`
              const cy = 124 + cIdx * rowPitch
              const isSelected = activeTerminalId === termId

              return (
                <g
                  key={termId}
                  className="bb-hole"
                  onClick={(e) => onTerminalClick?.(termId, e.clientX, e.clientY)}
                  onMouseEnter={() => handleHoleEnter(termId)}
                  onMouseLeave={handleHoleLeave}
                  style={{ cursor: 'pointer' }}
                >
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isSelected ? 4.5 : 3}
                    fill={isSelected ? '#3b82f6' : isBotStripHovered ? '#3f3f46' : '#18181b'}
                    stroke={isSelected ? '#60a5fa' : '#52525b'}
                    strokeWidth={isSelected ? 1.5 : 0.75}
                  />
                  <circle cx={cx} cy={cy} r="1.2" fill="#09090b" />
                </g>
              )
            })}

            {/* Top Power Rail Holes: + and - */}
            <g
              className="bb-hole"
              onClick={(e) => onTerminalClick?.(`bb:top_+_${row}`, e.clientX, e.clientY)}
              onMouseEnter={() => handleHoleEnter(`bb:top_+_${row}`)}
              onMouseLeave={handleHoleLeave}
              style={{ cursor: 'pointer' }}
            >
              <circle
                cx={cx}
                cy="18"
                r={activeTerminalId === `bb:top_+_${row}` ? 4.5 : 3}
                fill={activeTerminalId === `bb:top_+_${row}` ? '#ef4444' : hoveredStrip === 'top_+' ? '#450a0a' : '#18181b'}
                stroke={hoveredStrip === 'top_+' ? '#ef4444' : '#52525b'}
                strokeWidth={hoveredStrip === 'top_+' ? 1 : 0.75}
              />
              <circle cx={cx} cy="18" r="1.2" fill="#09090b" />
            </g>

            <g
              className="bb-hole"
              onClick={(e) => onTerminalClick?.(`bb:top_-_${row}`, e.clientX, e.clientY)}
              onMouseEnter={() => handleHoleEnter(`bb:top_-_${row}`)}
              onMouseLeave={handleHoleLeave}
              style={{ cursor: 'pointer' }}
            >
              <circle
                cx={cx}
                cy="36"
                r={activeTerminalId === `bb:top_-_${row}` ? 4.5 : 3}
                fill={activeTerminalId === `bb:top_-_${row}` ? '#3b82f6' : hoveredStrip === 'top_-' ? '#172554' : '#18181b'}
                stroke={hoveredStrip === 'top_-' ? '#3b82f6' : '#52525b'}
                strokeWidth={hoveredStrip === 'top_-' ? 1 : 0.75}
              />
              <circle cx={cx} cy="36" r="1.2" fill="#09090b" />
            </g>

            {/* Bottom Power Rail Holes: + and - */}
            <g
              className="bb-hole"
              onClick={(e) => onTerminalClick?.(`bb:bottom_+_${row}`, e.clientX, e.clientY)}
              onMouseEnter={() => handleHoleEnter(`bb:bottom_+_${row}`)}
              onMouseLeave={handleHoleLeave}
              style={{ cursor: 'pointer' }}
            >
              <circle
                cx={cx}
                cy="186"
                r={activeTerminalId === `bb:bottom_+_${row}` ? 4.5 : 3}
                fill={activeTerminalId === `bb:bottom_+_${row}` ? '#ef4444' : hoveredStrip === 'bottom_+' ? '#450a0a' : '#18181b'}
                stroke={hoveredStrip === 'bottom_+' ? '#ef4444' : '#52525b'}
                strokeWidth={hoveredStrip === 'bottom_+' ? 1 : 0.75}
              />
              <circle cx={cx} cy="186" r="1.2" fill="#09090b" />
            </g>

            <g
              className="bb-hole"
              onClick={(e) => onTerminalClick?.(`bb:bottom_-_${row}`, e.clientX, e.clientY)}
              onMouseEnter={() => handleHoleEnter(`bb:bottom_-_${row}`)}
              onMouseLeave={handleHoleLeave}
              style={{ cursor: 'pointer' }}
            >
              <circle
                cx={cx}
                cy="204"
                r={activeTerminalId === `bb:bottom_-_${row}` ? 4.5 : 3}
                fill={activeTerminalId === `bb:bottom_-_${row}` ? '#3b82f6' : hoveredStrip === 'bottom_-' ? '#172554' : '#18181b'}
                stroke={hoveredStrip === 'bottom_-' ? '#3b82f6' : '#52525b'}
                strokeWidth={hoveredStrip === 'bottom_-' ? 1 : 0.75}
              />
              <circle cx={cx} cy="204" r="1.2" fill="#09090b" />
            </g>
          </g>
        )
      })}
    </g>
  )
}


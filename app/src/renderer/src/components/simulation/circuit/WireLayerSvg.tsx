/**
 * WireLayerSvg — Interactive Jumper Wire Routing & Active Voltage Renderer
 * Phase 2 Circuit Builder (v0.5)
 *
 * Renders:
 * - Cubic Bezier curved jumper wires with realistic catenary slack.
 * - Wire terminal boot caps and solder connections.
 * - Interactive wire selection and hover effects.
 * - Active electrical signal animation (flowing dashes / glow for HIGH/PWM energized nets).
 * - Real-time drafting wire while the user connects two terminals.
 */

import React from 'react'
import type { CircuitWire } from '@simulator'

export interface WireLayerSvgProps {
  wires: readonly CircuitWire[]
  terminalCoordinates: Map<string, { x: number; y: number }>
  selectedWireId?: string | null
  energizedTerminals?: Set<string>
  draftWire?: {
    fromTerminal: string
    fromX: number
    fromY: number
    currentX: number
    currentY: number
    color: string
  } | null
  onSelectWire?: (wireId: string) => void
}

/**
 * Computes a natural sagging or arching Bezier curve path between two endpoints.
 */
export function computeWirePath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = x2 - x1
  const dy = y2 - y1
  const dist = Math.hypot(dx, dy)

  // Catenary sag depth proportional to distance (mimics physical jumper wire)
  const sag = Math.max(25, Math.min(90, dist * 0.25))

  // Determine control point offsets (sag downward if mostly horizontal, or lateral if vertical)
  const cx1 = x1 + dx * 0.25
  const cy1 = y1 + dy * 0.25 + sag
  const cx2 = x1 + dx * 0.75
  const cy2 = y1 + dy * 0.75 + sag

  return `M ${x1} ${y1} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${x2} ${y2}`
}

export const WireLayerSvg: React.FC<WireLayerSvgProps> = ({
  wires,
  terminalCoordinates,
  selectedWireId,
  energizedTerminals,
  draftWire,
  onSelectWire
}) => {
  return (
    <g className="circuit-wires-layer">
      {/* ---------------------------------------------------------------- */}
      {/* Established Jumper Wires                                         */}
      {/* ---------------------------------------------------------------- */}
      {wires.map((wire) => {
        const fromCoord = terminalCoordinates.get(wire.fromTerminal)
        const toCoord = terminalCoordinates.get(wire.toTerminal)
        if (!fromCoord || !toCoord) return null

        const isSelected = selectedWireId === wire.id
        const isEnergized =
          energizedTerminals?.has(wire.fromTerminal) || energizedTerminals?.has(wire.toTerminal)

        const pathData = computeWirePath(fromCoord.x, fromCoord.y, toCoord.x, toCoord.y)

        return (
          <g
            key={wire.id}
            className={`circuit-wire ${isSelected ? 'selected' : ''} ${isEnergized ? 'energized' : ''}`}
            onClick={(e) => {
              e.stopPropagation()
              onSelectWire?.(wire.id)
            }}
            style={{ cursor: 'pointer' }}
          >
            {/* Wire Shadow for 3D Depth */}
            <path
              d={pathData}
              fill="none"
              stroke="rgba(0, 0, 0, 0.4)"
              strokeWidth="5"
              transform="translate(1, 4)"
              filter="blur(2px)"
            />

            {/* Wire Selection Halo */}
            {isSelected && (
              <path
                d={pathData}
                fill="none"
                stroke="#60a5fa"
                strokeWidth="7"
                strokeLinecap="round"
                opacity="0.8"
              />
            )}

            {/* Main Colored Jumper Wire */}
            <path
              d={pathData}
              fill="none"
              stroke={wire.color}
              strokeWidth="3.2"
              strokeLinecap="round"
              style={{
                transition: 'stroke-width 0.1s ease'
              }}
            />

            {/* Specular Highlight along wire top */}
            <path
              d={pathData}
              fill="none"
              stroke="rgba(255, 255, 255, 0.35)"
              strokeWidth="1"
              strokeLinecap="round"
            />

            {/* Active Voltage Current Animation (Moving Dashes when HIGH / PWM) */}
            {isEnergized && (
              <path
                d={pathData}
                fill="none"
                stroke="#fef08a"
                strokeWidth="2.2"
                strokeDasharray="6,8"
                className="wire-active-flow"
                style={{
                  animation: 'sim-wire-pulse 0.8s linear infinite'
                }}
              />
            )}

            {/* Terminal End Pin Caps */}
            <circle cx={fromCoord.x} cy={fromCoord.y} r="3" fill="#18181b" stroke="#71717a" strokeWidth="0.8" />
            <circle cx={toCoord.x} cy={toCoord.y} r="3" fill="#18181b" stroke="#71717a" strokeWidth="0.8" />
          </g>
        )
      })}

      {/* ---------------------------------------------------------------- */}
      {/* Draft Wire (Follows cursor while connecting)                     */}
      {/* ---------------------------------------------------------------- */}
      {draftWire && (
        <g className="draft-wire" pointerEvents="none">
          <path
            d={computeWirePath(
              draftWire.fromX,
              draftWire.fromY,
              draftWire.currentX,
              draftWire.currentY
            )}
            fill="none"
            stroke={draftWire.color}
            strokeWidth="3"
            strokeDasharray="4,4"
            opacity="0.85"
          />
          <circle cx={draftWire.fromX} cy={draftWire.fromY} r="4" fill={draftWire.color} />
          <circle cx={draftWire.currentX} cy={draftWire.currentY} r="4" fill="#ffffff" stroke={draftWire.color} strokeWidth="1.5" />
        </g>
      )}
    </g>
  )
}

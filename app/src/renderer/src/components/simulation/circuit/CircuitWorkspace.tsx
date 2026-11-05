/**
 * CircuitWorkspace — Interactive 2D Circuit Builder Canvas
 * Phase 2 Circuit Builder & Breadboard Wiring (v0.5)
 *
 * Provides:
 * - Arduino Uno R3 board with interactive pin sockets.
 * - 400 tie-points breadboard with internal continuity visualization.
 * - Drag-and-drop circuit components (LED, Button, Pot, Ultrasonic, etc.).
 * - Click-to-connect jumper wiring with customizable colors and physics slack.
 * - Netlist engine running real-time short-circuit detection, missing resistor warnings,
 *   and automatic pin mapping back into the simulation engine.
 */

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import type {
  SimulationEngine,
  VirtualComponentConfig,
  VirtualPin,
  CircuitWire,
  WireColor,
  SimulationDiagnostic
} from '@simulator'
import {
  CircuitNetlistEngine,
  BREADBOARD_ROWS,
  BREADBOARD_COLS_TOP,
  BREADBOARD_COLS_BOTTOM
} from '@simulator'
import { ArduinoUnoSvg } from './ArduinoUnoSvg'
import { BreadboardSvg } from './BreadboardSvg'
import { CircuitComponentSvg } from './CircuitComponentsSvg'
import { WireLayerSvg } from './WireLayerSvg'

export interface CircuitWorkspaceProps {
  engine: SimulationEngine
  components: VirtualComponentConfig[]
  pins: VirtualPin[]
  wires?: CircuitWire[]
  onUpdateComponent: (updated: VirtualComponentConfig) => void
  onRemoveComponent: (id: string) => void
  onAddComponent: (type: VirtualComponentConfig['type']) => void
  onWiresChange?: (wires: CircuitWire[]) => void
  onAddDiagnostic?: (diag: SimulationDiagnostic) => void
  setIsAddModalOpen: (open: boolean) => void
}

const WIRE_COLORS: { label: string; color: WireColor; description: string }[] = [
  { label: '5V', color: '#ef4444', description: 'Red (5V Power)' },
  { label: 'GND', color: '#18181b', description: 'Black (Ground)' },
  { label: 'SIG', color: '#3b82f6', description: 'Blue (Digital / PWM)' },
  { label: 'SIG', color: '#eab308', description: 'Yellow (Analog / Clock)' },
  { label: 'SIG', color: '#22c55e', description: 'Green (Data / Echo)' },
  { label: '3.3V', color: '#f97316', description: 'Orange (3.3V)' },
  { label: 'AUX', color: '#a855f7', description: 'Purple' },
  { label: 'WHT', color: '#f4f4f5', description: 'White' }
]

export const CircuitWorkspace: React.FC<CircuitWorkspaceProps> = ({
  engine,
  components,
  pins,
  wires: initialWires = [],
  onUpdateComponent,
  onWiresChange,
  onAddDiagnostic,
  setIsAddModalOpen
}) => {
  // Local wires state
  const [wires, setWires] = useState<CircuitWire[]>(() => {
    if (initialWires.length > 0) return initialWires
    // Default initial wire for blink LED (Pin 13 to Breadboard)
    return [
      { id: 'w_init_1', fromTerminal: 'board:13', toTerminal: 'bb:15a', color: '#3b82f6' },
      { id: 'w_init_2', fromTerminal: 'bb:16a', toTerminal: 'board:GND_1', color: '#18181b' }
    ]
  })

  // Component positions on canvas
  const [componentPositions, setComponentPositions] = useState<Record<string, { x: number; y: number }>>(() => {
    const pos: Record<string, { x: number; y: number }> = {}
    components.forEach((c, idx) => {
      if (c.type === 'led') {
        // Place LED directly across row 15 and 16 on the breadboard
        pos[c.id] = { x: 645, y: 195 }
      } else {
        pos[c.id] = { x: 450 + (idx % 3) * 110, y: 440 + Math.floor(idx / 3) * 100 }
      }
    })
    return pos
  })

  // Selected tool and active state
  const [selectedWireColor, setSelectedWireColor] = useState<WireColor>('#3b82f6')
  const [selectedWireId, setSelectedWireId] = useState<string | null>(null)
  const [activeTerminalId, setActiveTerminalId] = useState<string | null>(null)
  const [hoveredTerminalId, setHoveredTerminalId] = useState<string | null>(null)
  const [draftWire, setDraftWire] = useState<{
    fromTerminal: string
    fromX: number
    fromY: number
    currentX: number
    currentY: number
    color: string
  } | null>(null)

  // Dragging state for components
  const [draggingCompId, setDraggingCompId] = useState<string | null>(null)
  const dragOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 })
  const svgRef = useRef<SVGSVGElement | null>(null)

  // Netlist solver instance
  const netlist = useMemo(() => {
    const n = new CircuitNetlistEngine(components, wires)
    // Register default LED placement on breadboard row 15 (anode) and row 16 (cathode)
    components.forEach((c) => {
      if (c.type === 'led') {
        n.attachTerminal(c.id, 'anode', 'bb:15b')
        n.attachTerminal(c.id, 'cathode', 'bb:16b')
      }
    })
    return n
  }, [components, wires])

  // Board and Breadboard Fixed Positions
  const boardPos = { x: 40, y: 150 }
  const breadboardPos = { x: 420, y: 155 }

  // -------------------------------------------------------------------------
  // Terminal Coordinates Calculator
  // -------------------------------------------------------------------------
  const terminalCoords = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>()

    // 1. Arduino Uno Pin Terminals
    // Digital Pins 0 - 13
    const digitalPinIds = [
      'board:0', 'board:1', 'board:2', 'board:3', 'board:4', 'board:5',
      'board:6', 'board:7', 'board:8', 'board:9', 'board:10', 'board:11',
      'board:12', 'board:13', 'board:GND_3', 'board:AREF'
    ]
    digitalPinIds.forEach((id, idx) => {
      const hasGap = idx >= 8
      const px = boardPos.x + 314 - idx * 14.5 - (hasGap ? 6 : 0)
      const py = boardPos.y + 15
      map.set(id, { x: px, y: py })
    })

    // Power Pins
    const powerPinIds = [
      'board:IOREF', 'board:RESET', 'board:3.3V', 'board:5V',
      'board:GND_1', 'board:GND_2', 'board:VIN'
    ]
    powerPinIds.forEach((id, idx) => {
      map.set(id, { x: boardPos.x + 88 + idx * 14.5, y: boardPos.y + 215 })
    })
    // Map generic board:GND to GND_1
    map.set('board:GND', { x: boardPos.x + 88 + 4 * 14.5, y: boardPos.y + 215 })

    // Analog Pins
    const analogPinIds = ['board:A0', 'board:A1', 'board:A2', 'board:A3', 'board:A4', 'board:A5']
    analogPinIds.forEach((id, idx) => {
      map.set(id, { x: boardPos.x + 230 + idx * 14.5, y: boardPos.y + 215 })
    })

    // 2. Breadboard Holes
    const bbStartX = breadboardPos.x + 35
    const colPitch = 15
    const rowPitch = 13

    for (let r = 1; r <= BREADBOARD_ROWS; r++) {
      const cx = bbStartX + (r - 1) * colPitch

      // Top Rails
      map.set(`bb:top_+_${r}`, { x: cx, y: breadboardPos.y + 18 })
      map.set(`bb:top_-_${r}`, { x: cx, y: breadboardPos.y + 36 })

      // Top Rows a - e
      BREADBOARD_COLS_TOP.forEach((col, idx) => {
        map.set(`bb:${r}${col}`, { x: cx, y: breadboardPos.y + 58 + idx * rowPitch })
      })

      // Bottom Rows f - j
      BREADBOARD_COLS_BOTTOM.forEach((col, idx) => {
        map.set(`bb:${r}${col}`, { x: cx, y: breadboardPos.y + 124 + idx * rowPitch })
      })

      // Bottom Rails
      map.set(`bb:bottom_+_${r}`, { x: cx, y: breadboardPos.y + 186 })
      map.set(`bb:bottom_-_${r}`, { x: cx, y: breadboardPos.y + 204 })
    }

    // 3. Component Terminals
    components.forEach((c) => {
      const pos = componentPositions[c.id] || { x: 500, y: 440 }

      if (c.type === 'led') {
        map.set(`comp:${c.id}:anode`, { x: pos.x - 12, y: pos.y + 40 })
        map.set(`comp:${c.id}:cathode`, { x: pos.x + 12, y: pos.y + 40 })
      } else if (c.type === 'button') {
        map.set(`comp:${c.id}:t1a`, { x: pos.x - 26, y: pos.y - 10 })
        map.set(`comp:${c.id}:t1b`, { x: pos.x + 26, y: pos.y - 10 })
        map.set(`comp:${c.id}:t2a`, { x: pos.x - 26, y: pos.y + 10 })
        map.set(`comp:${c.id}:t2b`, { x: pos.x + 26, y: pos.y + 10 })
      } else if (c.type === 'potentiometer') {
        map.set(`comp:${c.id}:vcc`, { x: pos.x - 18, y: pos.y + 30 })
        map.set(`comp:${c.id}:sig`, { x: pos.x, y: pos.y + 30 })
        map.set(`comp:${c.id}:gnd`, { x: pos.x + 18, y: pos.y + 30 })
      } else if (c.type === 'ultrasonic') {
        map.set(`comp:${c.id}:vcc`, { x: pos.x - 22, y: pos.y + 28 })
        map.set(`comp:${c.id}:trig`, { x: pos.x - 7, y: pos.y + 28 })
        map.set(`comp:${c.id}:echo`, { x: pos.x + 8, y: pos.y + 28 })
        map.set(`comp:${c.id}:gnd`, { x: pos.x + 23, y: pos.y + 28 })
      } else if (c.type === 'pir') {
        map.set(`comp:${c.id}:vcc`, { x: pos.x - 16, y: pos.y + 32 })
        map.set(`comp:${c.id}:out`, { x: pos.x, y: pos.y + 32 })
        map.set(`comp:${c.id}:gnd`, { x: pos.x + 16, y: pos.y + 32 })
      } else if (c.type === 'servo') {
        map.set(`comp:${c.id}:gnd`, { x: pos.x - 15, y: pos.y + 38 })
        map.set(`comp:${c.id}:vcc`, { x: pos.x, y: pos.y + 38 })
        map.set(`comp:${c.id}:pwm`, { x: pos.x + 15, y: pos.y + 38 })
      } else if (c.type === 'relay') {
        map.set(`comp:${c.id}:vcc`, { x: pos.x - 18, y: pos.y + 36 })
        map.set(`comp:${c.id}:gnd`, { x: pos.x, y: pos.y + 36 })
        map.set(`comp:${c.id}:in`, { x: pos.x + 18, y: pos.y + 36 })
      } else if (c.type === 'rgb_led') {
        map.set(`comp:${c.id}:r`, { x: pos.x - 21, y: pos.y + 28 })
        map.set(`comp:${c.id}:common`, { x: pos.x - 7, y: pos.y + 28 })
        map.set(`comp:${c.id}:g`, { x: pos.x + 7, y: pos.y + 28 })
        map.set(`comp:${c.id}:b`, { x: pos.x + 21, y: pos.y + 28 })
      } else if (c.type === 'buzzer') {
        map.set(`comp:${c.id}:pos`, { x: pos.x - 10, y: pos.y + 26 })
        map.set(`comp:${c.id}:neg`, { x: pos.x + 10, y: pos.y + 26 })
      } else if (c.type === 'dc_motor') {
        map.set(`comp:${c.id}:enable`, { x: pos.x - 18, y: pos.y + 30 })
        map.set(`comp:${c.id}:in1`, { x: pos.x - 6, y: pos.y + 30 })
        map.set(`comp:${c.id}:in2`, { x: pos.x + 6, y: pos.y + 30 })
        map.set(`comp:${c.id}:gnd`, { x: pos.x + 18, y: pos.y + 30 })
      }
    })

    return map
  }, [boardPos, breadboardPos, components, componentPositions])

  // -------------------------------------------------------------------------
  // Live Energized Nets & Voltage Feedback
  // -------------------------------------------------------------------------
  const { solvedNets, energizedTerminals, validationIssues } = useMemo(() => {
    netlist.setComponents(components)
    netlist.setWires(wires)
    const nets = netlist.resolveNets(engine.board)
    const issues = netlist.validateCircuit()

    const energized = new Set<string>()
    nets.forEach((net) => {
      if (net.isEnergized) {
        net.terminals.forEach((t) => energized.add(t))
      }
    })

    return {
      solvedNets: nets,
      energizedTerminals: energized,
      validationIssues: issues
    }
  }, [netlist, components, wires, engine.board, pins])

  // Auto-Pin Mapping synchronization
  useEffect(() => {
    const updatedComps = netlist.autoMapComponentPins(solvedNets)
    let hasChanges = false
    updatedComps.forEach((uc) => {
      const orig = components.find((c) => c.id === uc.id)
      if (orig && JSON.stringify(orig) !== JSON.stringify(uc)) {
        hasChanges = true
        onUpdateComponent(uc)
      }
    })
    if (hasChanges) {
      onWiresChange?.(wires)
    }
  }, [wires, solvedNets, netlist, components, onUpdateComponent, onWiresChange])

  // Report validation issues to diagnostics
  useEffect(() => {
    validationIssues.forEach((issue) => {
      onAddDiagnostic?.({
        severity: issue.severity,
        message: `${issue.title}: ${issue.message}`
      })
    })
  }, [validationIssues, onAddDiagnostic])

  // -------------------------------------------------------------------------
  // Terminal Click Handling (Click Terminal A -> Click Terminal B -> Create Wire)
  // -------------------------------------------------------------------------
  const handleTerminalClick = (terminalId: string): void => {
    setSelectedWireId(null)
    const coord = terminalCoords.get(terminalId)
    if (!coord) return

    if (!activeTerminalId) {
      // Start wire
      setActiveTerminalId(terminalId)
      setDraftWire({
        fromTerminal: terminalId,
        fromX: coord.x,
        fromY: coord.y,
        currentX: coord.x,
        currentY: coord.y,
        color: selectedWireColor
      })
    } else {
      // End wire (if clicking a different terminal)
      if (activeTerminalId !== terminalId) {
        const newWire = netlist.addWire(activeTerminalId, terminalId, selectedWireColor)
        const updated = [...wires, newWire]
        setWires(updated)
        onWiresChange?.(updated)
      }
      setActiveTerminalId(null)
      setDraftWire(null)
    }
  }

  // -------------------------------------------------------------------------
  // Canvas Mouse Move (Draft wire tracking & component dragging)
  // -------------------------------------------------------------------------
  const handleSvgMouseMove = useCallback(
    (e: React.MouseEvent<SVGSVGElement>): void => {
      const svg = svgRef.current
      if (!svg) return
      const rect = svg.getBoundingClientRect()
      const mouseX = e.clientX - rect.left
      const mouseY = e.clientY - rect.top

      // Update draft wire end position
      if (draftWire) {
        setDraftWire((prev) => (prev ? { ...prev, currentX: mouseX, currentY: mouseY } : null))
      }

      // Drag component
      if (draggingCompId) {
        setComponentPositions((prev) => ({
          ...prev,
          [draggingCompId]: {
            x: Math.max(40, Math.min(1000, mouseX - dragOffsetRef.current.x)),
            y: Math.max(40, Math.min(650, mouseY - dragOffsetRef.current.y))
          }
        }))
      }
    },
    [draftWire, draggingCompId]
  )

  const handleSvgMouseUp = (): void => {
    setDraggingCompId(null)
  }

  const handleComponentDragStart = (id: string, e: React.MouseEvent): void => {
    e.stopPropagation()
    const svg = svgRef.current
    if (!svg) return
    const rect = svg.getBoundingClientRect()
    const mouseX = e.clientX - rect.left
    const mouseY = e.clientY - rect.top
    const curPos = componentPositions[id] || { x: 500, y: 440 }

    dragOffsetRef.current = {
      x: mouseX - curPos.x,
      y: mouseY - curPos.y
    }
    setDraggingCompId(id)
  }

  // Delete selected wire
  const handleDeleteWire = (): void => {
    if (!selectedWireId) return
    const updated = wires.filter((w) => w.id !== selectedWireId)
    setWires(updated)
    setSelectedWireId(null)
    onWiresChange?.(updated)
  }

  // Clear all wires
  const handleClearWires = (): void => {
    setWires([])
    setSelectedWireId(null)
    setDraftWire(null)
    setActiveTerminalId(null)
    onWiresChange?.([])
  }

  // Keyboard Delete listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedWireId) {
          handleDeleteWire()
        }
      } else if (e.key === 'Escape') {
        setActiveTerminalId(null)
        setDraftWire(null)
        setSelectedWireId(null)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedWireId, wires])

  const hasShortCircuit = validationIssues.some((i) => i.id.startsWith('short_circuit'))

  return (
    <div className="sim-circuit-workspace">
      {/* ------------------------------------------------------------------ */}
      {/* Top Circuit Builder Toolbar                                        */}
      {/* ------------------------------------------------------------------ */}
      <div className="sim-circuit-toolbar">
        <div className="sim-wire-palette">
          <span className="sim-palette-title">WIRE:</span>
          {WIRE_COLORS.map((wc) => (
            <button
              key={wc.color}
              type="button"
              className={`sim-wire-color-btn ${selectedWireColor === wc.color ? 'active' : ''}`}
              style={{ backgroundColor: wc.color }}
              onClick={() => setSelectedWireColor(wc.color)}
              title={wc.description}
            >
              <span className="sim-color-tag">{wc.label}</span>
            </button>
          ))}
        </div>

        <div className="sim-circuit-actions">
          <button
            type="button"
            className="sim-btn-sm"
            onClick={() => setIsAddModalOpen(true)}
            title="Place component into circuit"
          >
            <span>+ Add Component</span>
          </button>

          {selectedWireId && (
            <button
              type="button"
              className="sim-btn-sm sim-btn-danger"
              onClick={handleDeleteWire}
              title="Delete selected wire (Del key)"
            >
              <span>Delete Wire</span>
            </button>
          )}

          <button
            type="button"
            className="sim-btn-sm"
            onClick={handleClearWires}
            title="Remove all jumper wires"
          >
            <span>Clear Wires</span>
          </button>
        </div>

        {/* Short Circuit Warning Banner */}
        {hasShortCircuit && (
          <div className="sim-circuit-alert error">
            <span className="alert-icon">⚠️</span>
            <span>SHORT CIRCUIT DETECTED: 5V directly connected to Ground!</span>
          </div>
        )}
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* Circuit SVG Workspace Canvas                                       */}
      {/* ------------------------------------------------------------------ */}
      <div className="sim-canvas-container">
        <svg
          ref={svgRef}
          className="sim-circuit-canvas"
          viewBox="0 0 1060 620"
          onMouseMove={handleSvgMouseMove}
          onMouseUp={handleSvgMouseUp}
          onClick={() => {
            setSelectedWireId(null)
            if (activeTerminalId) {
              setActiveTerminalId(null)
              setDraftWire(null)
            }
          }}
        >
          {/* Subtle Canvas Dot Grid Pattern */}
          <defs>
            <pattern id="circuit-dot-grid" x="0" y="0" width="15" height="15" patternUnits="userSpaceOnUse">
              <circle cx="1.5" cy="1.5" r="0.75" fill="#3f3f46" opacity="0.4" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="#18181b" />
          <rect width="100%" height="100%" fill="url(#circuit-dot-grid)" />

          {/* 1. Arduino Uno R3 Board */}
          <ArduinoUnoSvg
            x={boardPos.x}
            y={boardPos.y}
            pins={pins}
            activeTerminalId={activeTerminalId}
            onTerminalClick={handleTerminalClick}
            onTerminalHover={setHoveredTerminalId}
          />

          {/* 2. Half-Size 400-Point Breadboard */}
          <BreadboardSvg
            x={breadboardPos.x}
            y={breadboardPos.y}
            activeTerminalId={activeTerminalId}
            onTerminalClick={handleTerminalClick}
            onTerminalHover={setHoveredTerminalId}
          />

          {/* 3. Placed Circuit Components */}
          {components.map((c) => {
            const pos = componentPositions[c.id] || { x: 500, y: 440 }
            return (
              <CircuitComponentSvg
                key={c.id}
                config={c}
                x={pos.x}
                y={pos.y}
                activeTerminalId={activeTerminalId}
                onTerminalClick={handleTerminalClick}
                onTerminalHover={setHoveredTerminalId}
                onDragStart={handleComponentDragStart}
              />
            )
          })}

          {/* 4. Jumper Wires Layer (Drawn over components and board) */}
          <WireLayerSvg
            wires={wires}
            terminalCoordinates={terminalCoords}
            selectedWireId={selectedWireId}
            energizedTerminals={energizedTerminals}
            draftWire={draftWire}
            onSelectWire={setSelectedWireId}
          />
        </svg>

        {/* Hover Terminal Tooltip Badge */}
        {hoveredTerminalId && (
          <div className="sim-terminal-tooltip">
            <span>Terminal: {hoveredTerminalId}</span>
          </div>
        )}
      </div>
    </div>
  )
}

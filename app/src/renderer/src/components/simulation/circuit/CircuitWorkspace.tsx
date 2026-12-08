/**
 * CircuitWorkspace — Interactive 2D Circuit Builder Canvas
 * Phase 2 Circuit Builder & Breadboard Wiring (v0.5)
 * Phase 3 Circuit Intelligence & Electrical Validation (v0.6)
 *
 * Provides:
 * - Microcontroller board (Uno R3 / ESP32 / Pi Pico) with interactive pin sockets.
 * - 400 tie-points breadboard with automatic terminal-to-hole electrical snapping.
 * - Drag-and-drop circuit components (LED, 4-band Resistor, Button, Pot, Sensors, Actuators).
 * - Click-to-connect jumper wiring with customizable colors and physics slack.
 * - Modified Nodal Analysis (MNA) DC solver + Phase 3 Electrical Intelligence:
 *   pin contention, short-circuit detection, missing ground, 5V/3.3V compatibility,
 *   reverse polarity, missing LED resistor, timer collisions, and unconnected pins.
 */

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import {
  type SimulationEngine,
  type VirtualComponentConfig,
  type VirtualResistorConfig,
  type VirtualPotentiometerConfig,
  type VirtualPin,
  type CircuitWire,
  type WireColor,
  type CircuitValidationIssue,
  type MnaSolveResult,
  CircuitNetlistEngine,
  BREADBOARD_ROWS,
  BREADBOARD_COLS_TOP,
  BREADBOARD_COLS_BOTTOM,
  formatResistanceOhms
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
  hasSerialPrint?: boolean
  pwmActivePins?: string[]
  selectedComponentId?: string | null
  onSelectComponent?: (id: string | null) => void
  onUpdateComponent: (updated: VirtualComponentConfig) => void
  onRemoveComponent: (id: string) => void
  onAddComponent: (type: VirtualComponentConfig['type']) => void
  onWiresChange?: (wires: CircuitWire[]) => void
  onCircuitAnalysis?: (issues: CircuitValidationIssue[], mna: MnaSolveResult) => void
  onOpenDiagnosticsTab?: () => void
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

const RESISTOR_PRESET_OHMS = [220, 330, 1000, 4700, 10000]

function computeDefaultPosition(
  comp: VirtualComponentConfig,
  idx: number
): { x: number; y: number } {
  if (comp.type === 'led' && idx === 0) {
    // Align LED leads (-7.5 / +7.5, +40) directly into bb:15b (665,226) and bb:16b (680,226)
    return { x: 672.5, y: 186 }
  }
  if (comp.type === 'resistor') {
    const col = idx % 4
    return { x: 470 + col * 90, y: 450 }
  }
  return { x: 450 + (idx % 4) * 125, y: 465 + Math.floor(idx / 4) * 105 }
}

export const CircuitWorkspace: React.FC<CircuitWorkspaceProps> = ({
  engine,
  components,
  pins,
  wires: initialWires = [],
  hasSerialPrint = false,
  pwmActivePins = [],
  selectedComponentId: externalSelectedCompId,
  onSelectComponent,
  onUpdateComponent,
  onRemoveComponent,
  onWiresChange,
  onCircuitAnalysis,
  onOpenDiagnosticsTab,
  setIsAddModalOpen
}) => {
  // Local wires state (synced when initialWires changes externally on demo switch)
  const [wires, setWires] = useState<CircuitWire[]>(() => {
    if (initialWires.length > 0) return initialWires
    return [
      { id: 'w_init_1', fromTerminal: 'board:13', toTerminal: 'bb:15a', color: '#3b82f6' },
      { id: 'w_init_2', fromTerminal: 'bb:16a', toTerminal: 'board:GND_1', color: '#18181b' }
    ]
  })

  // Component positions on canvas (new components fall back to computeDefaultPosition)
  const [componentPositions, setComponentPositions] = useState<
    Record<string, { x: number; y: number }>
  >(() => {
    const pos: Record<string, { x: number; y: number }> = {}
    components.forEach((c, idx) => {
      pos[c.id] = computeDefaultPosition(c, idx)
    })
    return pos
  })

  // Selected tool and active state
  const [selectedWireColor, setSelectedWireColor] = useState<WireColor>('#3b82f6')
  const [selectedWireId, setSelectedWireId] = useState<string | null>(null)
  const [internalSelectedCompId, setInternalSelectedCompId] = useState<string | null>(null)
  const selectedCompId = externalSelectedCompId ?? internalSelectedCompId

  const setSelectedComp = (id: string | null): void => {
    setInternalSelectedCompId(id)
    onSelectComponent?.(id)
  }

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

  // Board and Breadboard Fixed Positions
  const boardPos = useMemo(() => ({ x: 40, y: 150 }), [])
  const breadboardPos = useMemo(() => ({ x: 420, y: 155 }), [])

  // -------------------------------------------------------------------------
  // Terminal Coordinates & Breadboard Hole Snap Calculator
  // -------------------------------------------------------------------------
  const { terminalCoords, breadboardHoleList, autoAttachments } = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>()
    const bbHoles: { id: string; x: number; y: number }[] = []

    // 1. Arduino Uno / ESP32 / Pico Pin Terminals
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

    const powerPinIds = [
      'board:IOREF', 'board:RESET', 'board:3.3V', 'board:5V',
      'board:GND_1', 'board:GND_2', 'board:VIN'
    ]
    powerPinIds.forEach((id, idx) => {
      map.set(id, { x: boardPos.x + 88 + idx * 14.5, y: boardPos.y + 215 })
    })
    map.set('board:GND', { x: boardPos.x + 88 + 4 * 14.5, y: boardPos.y + 215 })

    const analogPinIds = ['board:A0', 'board:A1', 'board:A2', 'board:A3', 'board:A4', 'board:A5']
    analogPinIds.forEach((id, idx) => {
      map.set(id, { x: boardPos.x + 230 + idx * 14.5, y: boardPos.y + 215 })
    })

    // 2. Breadboard Holes
    const bbStartX = breadboardPos.x + 35
    const colPitch = 15
    const rowPitch = 13

    const registerHole = (id: string, hx: number, hy: number): void => {
      map.set(id, { x: hx, y: hy })
      bbHoles.push({ id, x: hx, y: hy })
    }

    for (let r = 1; r <= BREADBOARD_ROWS; r++) {
      const cx = bbStartX + (r - 1) * colPitch
      registerHole(`bb:top_+_${r}`, cx, breadboardPos.y + 18)
      registerHole(`bb:top_-_${r}`, cx, breadboardPos.y + 36)

      BREADBOARD_COLS_TOP.forEach((col, idx) => {
        registerHole(`bb:${r}${col}`, cx, breadboardPos.y + 58 + idx * rowPitch)
      })

      BREADBOARD_COLS_BOTTOM.forEach((col, idx) => {
        registerHole(`bb:${r}${col}`, cx, breadboardPos.y + 124 + idx * rowPitch)
      })

      registerHole(`bb:bottom_+_${r}`, cx, breadboardPos.y + 186)
      registerHole(`bb:bottom_-_${r}`, cx, breadboardPos.y + 204)
    }

    // 3. Component Terminals + Proximity Breadboard Hole Snap
    const attachments: { compId: string; termName: string; holeId: string }[] = []

    const addCompTerminal = (
      compId: string,
      termName: string,
      tx: number,
      ty: number
    ): void => {
      map.set(`comp:${compId}:${termName}`, { x: tx, y: ty })
      // Snap electrically into nearest breadboard socket if within 8.5px radius
      let bestHole: string | null = null
      let bestDist = 8.5
      for (const h of bbHoles) {
        const d = Math.hypot(tx - h.x, ty - h.y)
        if (d <= bestDist) {
          bestDist = d
          bestHole = h.id
        }
      }
      if (bestHole) {
        attachments.push({ compId, termName, holeId: bestHole })
      }
    }

    components.forEach((c, idx) => {
      const pos = componentPositions[c.id] || computeDefaultPosition(c, idx)

      if (c.type === 'resistor') {
        addCompTerminal(c.id, 't1', pos.x - 15, pos.y + 25)
        addCompTerminal(c.id, 't2', pos.x + 15, pos.y + 25)
      } else if (c.type === 'led') {
        addCompTerminal(c.id, 'anode', pos.x - 7.5, pos.y + 40)
        addCompTerminal(c.id, 'cathode', pos.x + 7.5, pos.y + 40)
      } else if (c.type === 'button') {
        addCompTerminal(c.id, 't1a', pos.x - 26, pos.y - 10)
        addCompTerminal(c.id, 't1b', pos.x + 26, pos.y - 10)
        addCompTerminal(c.id, 't2a', pos.x - 26, pos.y + 10)
        addCompTerminal(c.id, 't2b', pos.x + 26, pos.y + 10)
      } else if (c.type === 'potentiometer') {
        addCompTerminal(c.id, 'vcc', pos.x - 18, pos.y + 30)
        addCompTerminal(c.id, 'sig', pos.x, pos.y + 30)
        addCompTerminal(c.id, 'gnd', pos.x + 18, pos.y + 30)
      } else if (c.type === 'ultrasonic') {
        addCompTerminal(c.id, 'vcc', pos.x - 22, pos.y + 28)
        addCompTerminal(c.id, 'trig', pos.x - 7, pos.y + 28)
        addCompTerminal(c.id, 'echo', pos.x + 8, pos.y + 28)
        addCompTerminal(c.id, 'gnd', pos.x + 23, pos.y + 28)
      } else if (c.type === 'pir') {
        addCompTerminal(c.id, 'vcc', pos.x - 16, pos.y + 32)
        addCompTerminal(c.id, 'out', pos.x, pos.y + 32)
        addCompTerminal(c.id, 'gnd', pos.x + 16, pos.y + 32)
      } else if (c.type === 'servo') {
        addCompTerminal(c.id, 'gnd', pos.x - 15, pos.y + 38)
        addCompTerminal(c.id, 'vcc', pos.x, pos.y + 38)
        addCompTerminal(c.id, 'pwm', pos.x + 15, pos.y + 38)
      } else if (c.type === 'relay') {
        addCompTerminal(c.id, 'vcc', pos.x - 18, pos.y + 36)
        addCompTerminal(c.id, 'gnd', pos.x, pos.y + 36)
        addCompTerminal(c.id, 'in', pos.x + 18, pos.y + 36)
      } else if (c.type === 'rgb_led') {
        addCompTerminal(c.id, 'r', pos.x - 21, pos.y + 28)
        addCompTerminal(c.id, 'common', pos.x - 7, pos.y + 28)
        addCompTerminal(c.id, 'g', pos.x + 7, pos.y + 28)
        addCompTerminal(c.id, 'b', pos.x + 21, pos.y + 28)
      } else if (c.type === 'buzzer') {
        addCompTerminal(c.id, 'pos', pos.x - 10, pos.y + 26)
        addCompTerminal(c.id, 'neg', pos.x + 10, pos.y + 26)
      } else if (c.type === 'dc_motor') {
        addCompTerminal(c.id, 'enable', pos.x - 18, pos.y + 30)
        addCompTerminal(c.id, 'in1', pos.x - 6, pos.y + 30)
        addCompTerminal(c.id, 'in2', pos.x + 6, pos.y + 30)
        addCompTerminal(c.id, 'gnd', pos.x + 18, pos.y + 30)
      }
    })

    return { terminalCoords: map, breadboardHoleList: bbHoles, autoAttachments: attachments }
  }, [boardPos, breadboardPos, components, componentPositions])

  void breadboardHoleList

  // Build fresh Netlist instance for current topology
  const netlist = useMemo(() => {
    const n = new CircuitNetlistEngine(components, wires)
    for (const att of autoAttachments) {
      n.attachTerminal(att.compId, att.termName, att.holeId)
    }
    return n
  }, [components, wires, autoAttachments])

  // -------------------------------------------------------------------------
  // Live MNA Solve, Energized Nets, & Phase 3 Validation Diagnostics
  // -------------------------------------------------------------------------
  const { solvedNets, energizedTerminals, validationIssues, mnaResult } = useMemo(() => {
    const stateProvider = {
      isButtonPressed: (id: string) => engine.components.isButtonPressed(id),
      getPotentiometerValue: (id: string) => engine.components.getPotentiometerValue(id),
      getLdrLux: (id: string) => engine.components.getLdrLux(id),
      getResistorOhms: (id: string) => engine.components.getResistorState(id).resistanceOhms
    }

    const nets = netlist.resolveNets(engine.board)
    const mna = netlist.solveMna(engine.board, stateProvider)
    const issues = netlist.validateCircuit(engine.board, {
      hasSerialPrint,
      pwmActivePins,
      stateProvider
    })

    const energized = new Set<string>()
    nets.forEach((net) => {
      if (net.isEnergized) {
        net.terminals.forEach((t) => energized.add(t))
      }
    })

    return {
      solvedNets: nets,
      energizedTerminals: energized,
      validationIssues: issues,
      mnaResult: mna
    }
  }, [netlist, engine.board, engine.components, pins, hasSerialPrint, pwmActivePins])

  // Sync live Circuit Intelligence analysis back to SimulationWorkspace
  useEffect(() => {
    onCircuitAnalysis?.(validationIssues, mnaResult)
  }, [validationIssues, mnaResult, onCircuitAnalysis])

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

  // -------------------------------------------------------------------------
  // Terminal Click Handling (Click Terminal A -> Click Terminal B -> Create Wire)
  // -------------------------------------------------------------------------
  const handleTerminalClick = (terminalId: string): void => {
    setSelectedWireId(null)
    const coord = terminalCoords.get(terminalId)
    if (!coord) return

    if (!activeTerminalId) {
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

      if (draftWire) {
        setDraftWire((prev) => (prev ? { ...prev, currentX: mouseX, currentY: mouseY } : null))
      }

      if (draggingCompId) {
        setComponentPositions((prev) => ({
          ...prev,
          [draggingCompId]: {
            x: Math.max(40, Math.min(1000, mouseX - dragOffsetRef.current.x)),
            y: Math.max(40, Math.min(590, mouseY - dragOffsetRef.current.y))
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
    setSelectedComp(id)
    const svg = svgRef.current
    if (!svg) return
    const rect = svg.getBoundingClientRect()
    const mouseX = e.clientX - rect.left
    const mouseY = e.clientY - rect.top
    const compIdx = components.findIndex((c) => c.id === id)
    const fallbackPos =
      compIdx !== -1 ? computeDefaultPosition(components[compIdx], compIdx) : { x: 500, y: 440 }
    const curPos = componentPositions[id] || fallbackPos

    dragOffsetRef.current = {
      x: mouseX - curPos.x,
      y: mouseY - curPos.y
    }
    setDraggingCompId(id)
  }

  const handleDeleteWire = useCallback((): void => {
    if (!selectedWireId) return
    const updated = wires.filter((w) => w.id !== selectedWireId)
    setWires(updated)
    setSelectedWireId(null)
    onWiresChange?.(updated)
  }, [selectedWireId, wires, onWiresChange])

  const handleClearWires = (): void => {
    setWires([])
    setSelectedWireId(null)
    setDraftWire(null)
    setActiveTerminalId(null)
    onWiresChange?.([])
  }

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
        setSelectedComp(null)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedWireId, handleDeleteWire])

  // Statistics & hovered telemetry
  const errCount = validationIssues.filter((i) => i.severity === 'error').length
  const warnCount = validationIssues.filter((i) => i.severity === 'warning').length
  const shortCircuitIssue = validationIssues.find((i) => i.category === 'short_circuit')

  const hoveredVoltage = hoveredTerminalId ? mnaResult.terminalVoltages.get(hoveredTerminalId) : undefined
  const hoveredFloating = hoveredTerminalId ? mnaResult.floatingTerminals.has(hoveredTerminalId) : false
  const hoveredNet = hoveredTerminalId ? netlist.getNetForTerminal(hoveredTerminalId, solvedNets) : undefined

  const selectedComp = components.find((c) => c.id === selectedCompId)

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

          {/* Circuit Intelligence Status Pill */}
          <button
            type="button"
            className={`sim-audit-chip ${errCount > 0 ? 'has-error' : warnCount > 0 ? 'has-warn' : 'clean'}`}
            onClick={() => onOpenDiagnosticsTab?.()}
            title="Inspect live Circuit Intelligence & MNA Electrical Validation report"
          >
            {errCount > 0
              ? `✕ ${errCount} Fault${errCount > 1 ? 's' : ''}${warnCount > 0 ? ` • ${warnCount} Warn` : ''}`
              : warnCount > 0
                ? `⚠ ${warnCount} Warning${warnCount > 1 ? 's' : ''}`
                : '✓ Circuit Verified'}
          </button>
        </div>

        {/* Fatal Short Circuit Banner */}
        {shortCircuitIssue && (
          <div className="sim-circuit-alert error">
            <span className="alert-icon">⚠️</span>
            <span>{shortCircuitIssue.title}: {shortCircuitIssue.suggestedFix || shortCircuitIssue.message}</span>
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
            setSelectedComp(null)
            if (activeTerminalId) {
              setActiveTerminalId(null)
              setDraftWire(null)
            }
          }}
        >
          <defs>
            <pattern id="circuit-dot-grid" x="0" y="0" width="15" height="15" patternUnits="userSpaceOnUse">
              <circle cx="1.5" cy="1.5" r="0.75" fill="#3f3f46" opacity="0.4" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="#18181b" />
          <rect width="100%" height="100%" fill="url(#circuit-dot-grid)" />

          {/* 1. Microcontroller Board (Uno / ESP32 / Pico) */}
          <ArduinoUnoSvg
            x={boardPos.x}
            y={boardPos.y}
            pins={pins}
            boardName={engine.board.capabilities.name}
            logicVoltage={engine.board.capabilities.voltage}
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
          {components.map((c, idx) => {
            const pos = componentPositions[c.id] || computeDefaultPosition(c, idx)
            const compIssues = validationIssues.filter((i) => i.componentId === c.id)
            const issueSeverity = compIssues.some((i) => i.severity === 'error')
              ? 'error'
              : compIssues.some((i) => i.severity === 'warning')
                ? 'warning'
                : undefined
            const solvedCurrent = mnaResult.componentCurrents.get(c.id)
            const isLedLit =
              c.type === 'led'
                ? engine.components.getLedState(c.id).isOn ||
                  ((solvedCurrent?.currentMa ?? 0) > 1.0 && !solvedCurrent?.isReverseBiased)
                : false

            return (
              <CircuitComponentSvg
                key={c.id}
                config={c}
                x={pos.x}
                y={pos.y}
                isSelected={selectedCompId === c.id}
                isLit={isLedLit}
                issueSeverity={issueSeverity}
                currentMa={solvedCurrent?.currentMa}
                activeTerminalId={activeTerminalId}
                onTerminalClick={handleTerminalClick}
                onTerminalHover={setHoveredTerminalId}
                onSelectComponent={setSelectedComp}
                onDragStart={handleComponentDragStart}
              />
            )
          })}

          {/* 4. Jumper Wires Layer */}
          <WireLayerSvg
            wires={wires}
            terminalCoordinates={terminalCoords}
            selectedWireId={selectedWireId}
            energizedTerminals={energizedTerminals}
            draftWire={draftWire}
            onSelectWire={setSelectedWireId}
          />
        </svg>

        {/* Hover Terminal Tooltip with Live MNA Electrical Readout */}
        {hoveredTerminalId && (
          <div className="sim-terminal-tooltip">
            <span>{hoveredTerminalId}</span>
            {hoveredNet && (
              <span className="sim-tt-sep">
                | {hoveredNet.mcuPin ? `Pin ${hoveredNet.mcuPin}` : hoveredNet.type}
              </span>
            )}
            <span className="sim-tt-sep">
              | {hoveredFloating ? 'FLOATING' : `${(hoveredVoltage ?? 0).toFixed(2)}V`}
            </span>
          </div>
        )}

        {/* Selected Component Quick-Inspector Overlay */}
        {selectedComp && (
          <div className="sim-circuit-quick-inspector" onClick={(e) => e.stopPropagation()}>
            <div className="sim-qi-header">
              <strong>{selectedComp.name}</strong>
              <span className="sim-qi-type">{selectedComp.type.toUpperCase()}</span>
              <button
                type="button"
                className="sim-qi-remove"
                onClick={() => {
                  onRemoveComponent(selectedComp.id)
                  setSelectedComp(null)
                }}
                title="Remove component from circuit"
              >
                Remove
              </button>
            </div>

            {selectedComp.type === 'resistor' && (
              <div className="sim-qi-controls">
                <span>Resistance: {formatResistanceOhms((selectedComp as VirtualResistorConfig).resistanceOhms)}</span>
                <div className="sim-qi-presets">
                  {RESISTOR_PRESET_OHMS.map((ohms) => (
                    <button
                      key={ohms}
                      type="button"
                      className={`sim-btn-xs ${(selectedComp as VirtualResistorConfig).resistanceOhms === ohms ? 'active' : ''}`}
                      onClick={() => {
                        engine.components.setResistorOhms(selectedComp.id, ohms)
                        onUpdateComponent({ ...selectedComp, resistanceOhms: ohms })
                      }}
                    >
                      {formatResistanceOhms(ohms)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {selectedComp.type === 'button' && (
              <div className="sim-qi-controls">
                <button
                  type="button"
                  className={`sim-btn-xs ${engine.components.isButtonPressed(selectedComp.id) ? 'active' : ''}`}
                  onMouseDown={() => engine.components.setButtonPressed(selectedComp.id, true)}
                  onMouseUp={() => engine.components.setButtonPressed(selectedComp.id, false)}
                  onMouseLeave={() => {
                    if (engine.components.isButtonPressed(selectedComp.id) && !selectedComp.isLatched) {
                      engine.components.setButtonPressed(selectedComp.id, false)
                    }
                  }}
                >
                  Hold to Press
                </button>
                <button
                  type="button"
                  className="sim-btn-xs"
                  onClick={() => {
                    const next = !engine.components.isButtonPressed(selectedComp.id)
                    engine.components.setButtonPressed(selectedComp.id, next)
                    onUpdateComponent({ ...selectedComp, isLatched: next })
                  }}
                >
                  {engine.components.isButtonPressed(selectedComp.id) ? 'Release Latch' : 'Toggle Latch'}
                </button>
              </div>
            )}

            {selectedComp.type === 'potentiometer' && (
              <div className="sim-qi-controls">
                <label>ADC: {engine.components.getPotentiometerValue(selectedComp.id)}</label>
                <input
                  type="range"
                  min="0"
                  max="1023"
                  value={engine.components.getPotentiometerValue(selectedComp.id)}
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10)
                    engine.components.setPotentiometerValue(selectedComp.id, v)
                    onUpdateComponent({ ...(selectedComp as VirtualPotentiometerConfig), currentValue: v })
                  }}
                  className="sim-slider"
                />
              </div>
            )}

            {mnaResult.componentCurrents.get(selectedComp.id) && (
              <div className="sim-qi-telemetry">
                <span>
                  I: {mnaResult.componentCurrents.get(selectedComp.id)!.currentMa} mA • ΔV:{' '}
                  {mnaResult.componentCurrents.get(selectedComp.id)!.voltageDrop} V
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

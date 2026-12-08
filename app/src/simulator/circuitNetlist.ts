/**
 * CircuitNetlistEngine — Electrical Connectivity, Netlist Solver & Circuit Intelligence
 * Phase 2 (v0.5) Virtual Breadboard & Circuit Wiring
 * Phase 3 (v0.6) Electrical Validation & Circuit Diagnostics
 *
 * Provides:
 * 1. Breadboard internal continuity model (30 rows x 10 cols, dual power rails).
 * 2. Microcontroller header socket mapping and internal ground planes (Uno, ESP32, Pico).
 * 3. Component terminal pinout declarations (including Resistor, LED, Sensors, Actuators).
 * 4. Graph-based Connected Component / Netlist Solver + MNA DC Solver integration.
 * 5. Automatic Pin Mapping: dynamically binds physical wiring to virtual component configs.
 * 6. Comprehensive Electrical Validation:
 *    - Pin conflicts & active output contention & hardware timer collisions
 *    - Short-circuit detection (rail shorts, GPIO shorts, pressed-button shorts)
 *    - Missing ground & unpowered breadboard rails & floating nodes
 *    - Voltage compatibility checks (5V vs 3.3V overvoltage & undervoltage)
 *    - Incorrect polarity detection (LEDs, RGB common, buzzers, module VCC/GND swaps)
 *    - Missing current-limiting resistor checks on LEDs (topological + MNA current)
 *    - Unsupported component combinations & unconnected sensor pins
 */

import type {
  CircuitWire,
  VirtualComponentConfig,
  VirtualButtonConfig,
  VirtualResistorConfig,
  ElectricalNet,
  CircuitValidationIssue,
  MnaSolveResult
} from './types'
import type { VirtualBoard } from './virtualBoard'
import { solveCircuitMna, type MnaComponentStateProvider } from './circuitSolver'

// ---------------------------------------------------------------------------
// Standard Breadboard Physical Continuity Model (Half-Size 400 Tie-Points)
// ---------------------------------------------------------------------------

export const BREADBOARD_ROWS = 30
export const BREADBOARD_COLS_TOP = ['a', 'b', 'c', 'd', 'e'] as const
export const BREADBOARD_COLS_BOTTOM = ['f', 'g', 'h', 'i', 'j'] as const

const NON_GPIO_BOARD_TERMINALS = new Set([
  '5V',
  '3.3V',
  '3V3',
  'VIN',
  'RESET',
  'IOREF',
  'AREF',
  'GND_REF'
])

/**
 * Returns all internal electrical connections inside a standard breadboard:
 * - Holes a, b, c, d, e in row R are connected together (top strip).
 * - Holes f, g, h, i, j in row R are connected together (bottom strip).
 * - Holes in top (+) rail are connected together (top VCC bus).
 * - Holes in top (-) rail are connected together (top GND bus).
 * - Holes in bottom (+) rail are connected together (bottom VCC bus).
 * - Holes in bottom (-) rail are connected together (bottom GND bus).
 */
export function getBreadboardInternalEdges(): [string, string][] {
  const edges: [string, string][] = []

  // 1. Terminal Rows (1 to 30)
  for (let r = 1; r <= BREADBOARD_ROWS; r++) {
    // Top section: a - e
    for (let i = 0; i < BREADBOARD_COLS_TOP.length - 1; i++) {
      edges.push([`bb:${r}${BREADBOARD_COLS_TOP[i]}`, `bb:${r}${BREADBOARD_COLS_TOP[i + 1]}`])
    }
    // Bottom section: f - j
    for (let i = 0; i < BREADBOARD_COLS_BOTTOM.length - 1; i++) {
      edges.push([`bb:${r}${BREADBOARD_COLS_BOTTOM[i]}`, `bb:${r}${BREADBOARD_COLS_BOTTOM[i + 1]}`])
    }
  }

  // 2. Power Rails (continuous horizontal buses)
  for (let c = 1; c < BREADBOARD_ROWS; c++) {
    edges.push([`bb:top_+_${c}`, `bb:top_+_${c + 1}`])
    edges.push([`bb:top_-_${c}`, `bb:top_-_${c + 1}`])
    edges.push([`bb:bottom_+_${c}`, `bb:bottom_+_${c + 1}`])
    edges.push([`bb:bottom_-_${c}`, `bb:bottom_-_${c + 1}`])
  }

  return edges
}

/**
 * Returns all internal board connections (e.g. multiple GND pins on Arduino Uno are joined).
 */
export function getBoardInternalEdges(): [string, string][] {
  return [
    ['board:GND_1', 'board:GND_2'],
    ['board:GND_2', 'board:GND_3'],
    ['board:GND_1', 'board:GND']
  ]
}

// ---------------------------------------------------------------------------
// Component Terminal Definitions
// ---------------------------------------------------------------------------

export interface ComponentTerminalDef {
  name: string
  label: string
  role: 'power' | 'ground' | 'signal' | 'passive'
  description: string
}

export function getComponentTerminals(comp: VirtualComponentConfig): ComponentTerminalDef[] {
  switch (comp.type) {
    case 'led':
      return [
        { name: 'anode', label: 'Anode (+)', role: 'signal', description: 'Positive lead (longer pin)' },
        { name: 'cathode', label: 'Cathode (-)', role: 'ground', description: 'Negative lead (flat side)' }
      ]
    case 'resistor':
      return [
        { name: 't1', label: 'Lead 1', role: 'passive', description: 'Resistor Terminal 1' },
        { name: 't2', label: 'Lead 2', role: 'passive', description: 'Resistor Terminal 2' }
      ]
    case 'button':
      return [
        { name: 't1a', label: '1A', role: 'signal', description: 'Terminal 1A' },
        { name: 't1b', label: '1B', role: 'signal', description: 'Terminal 1B (connected to 1A)' },
        { name: 't2a', label: '2A', role: 'signal', description: 'Terminal 2A' },
        { name: 't2b', label: '2B', role: 'signal', description: 'Terminal 2B (connected to 2A)' }
      ]
    case 'potentiometer':
      return [
        { name: 'vcc', label: 'VCC', role: 'power', description: 'Terminal 1 (VCC)' },
        { name: 'sig', label: 'SIG', role: 'signal', description: 'Wiper terminal (Analog input)' },
        { name: 'gnd', label: 'GND', role: 'ground', description: 'Terminal 3 (GND)' }
      ]
    case 'ultrasonic':
      return [
        { name: 'vcc', label: 'VCC', role: 'power', description: '5V Power' },
        { name: 'trig', label: 'TRIG', role: 'signal', description: 'Trigger pin' },
        { name: 'echo', label: 'ECHO', role: 'signal', description: 'Echo pin' },
        { name: 'gnd', label: 'GND', role: 'ground', description: 'Ground' }
      ]
    case 'pir':
      return [
        { name: 'vcc', label: 'VCC', role: 'power', description: '5V Power' },
        { name: 'out', label: 'OUT', role: 'signal', description: 'Digital Motion Output' },
        { name: 'gnd', label: 'GND', role: 'ground', description: 'Ground' }
      ]
    case 'servo':
      return [
        { name: 'gnd', label: 'GND', role: 'ground', description: 'Ground (Brown / Black)' },
        { name: 'vcc', label: 'VCC', role: 'power', description: '5V Power (Red)' },
        { name: 'pwm', label: 'SIG', role: 'signal', description: 'PWM Signal (Orange / Yellow)' }
      ]
    case 'relay':
      return [
        { name: 'vcc', label: 'VCC', role: 'power', description: '5V Coil Supply' },
        { name: 'gnd', label: 'GND', role: 'ground', description: 'Coil Ground' },
        { name: 'in', label: 'IN', role: 'signal', description: 'Coil Trigger Input' },
        { name: 'com', label: 'COM', role: 'passive', description: 'Common Terminal' },
        { name: 'no', label: 'NO', role: 'passive', description: 'Normally Open Contact' },
        { name: 'nc', label: 'NC', role: 'passive', description: 'Normally Closed Contact' }
      ]
    case 'rgb_led':
      return [
        { name: 'r', label: 'R', role: 'signal', description: 'Red Channel' },
        {
          name: 'common',
          label: comp.commonAnode ? 'VCC' : 'GND',
          role: comp.commonAnode ? 'power' : 'ground',
          description: comp.commonAnode ? 'Common Anode (+)' : 'Common Cathode (-)'
        },
        { name: 'g', label: 'G', role: 'signal', description: 'Green Channel' },
        { name: 'b', label: 'B', role: 'signal', description: 'Blue Channel' }
      ]
    case 'buzzer':
      return [
        { name: 'pos', label: '+', role: 'signal', description: 'Positive / Signal Pin' },
        { name: 'neg', label: '-', role: 'ground', description: 'Ground Pin' }
      ]
    case 'dc_motor':
      return [
        { name: 'enable', label: 'EN', role: 'signal', description: 'PWM Speed Enable' },
        { name: 'in1', label: 'IN1', role: 'signal', description: 'Direction 1' },
        { name: 'in2', label: 'IN2', role: 'signal', description: 'Direction 2' },
        { name: 'gnd', label: 'GND', role: 'ground', description: 'Power Ground' }
      ]
    case 'dht':
      return [
        { name: 'vcc', label: 'VCC', role: 'power', description: '5V / 3.3V Power' },
        { name: 'data', label: 'DATA', role: 'signal', description: 'Digital One-Wire Data' },
        { name: 'gnd', label: 'GND', role: 'ground', description: 'Ground' }
      ]
    case 'ldr':
      return [
        { name: 'lead1', label: 'Lead 1', role: 'passive', description: 'Photocell Lead 1' },
        { name: 'lead2', label: 'Lead 2', role: 'passive', description: 'Photocell Lead 2' }
      ]
    default:
      return [{ name: 'pin', label: 'SIG', role: 'signal', description: 'Main Signal Pin' }]
  }
}

export interface CircuitValidationOptions {
  hasSerialPrint?: boolean
  stateProvider?: MnaComponentStateProvider
  pwmActivePins?: string[]
  checkUnconnectedPins?: boolean
}

// ---------------------------------------------------------------------------
// CircuitNetlistEngine Class
// ---------------------------------------------------------------------------

export class CircuitNetlistEngine {
  private wires: CircuitWire[] = []
  private components: VirtualComponentConfig[] = []
  private breadboardPlacements: Map<string, Record<string, string>> = new Map() // compId -> terminalName -> breadboardHole
  private seriesResistors: Map<string, { lead1: string; lead2: string; ohms: number }> = new Map()

  constructor(components: VirtualComponentConfig[] = [], wires: CircuitWire[] = []) {
    this.components = [...components]
    this.wires = [...wires]
  }

  public setComponents(components: VirtualComponentConfig[]): void {
    this.components = [...components]
  }

  public setWires(wires: CircuitWire[]): void {
    this.wires = [...wires]
  }

  public getWires(): readonly CircuitWire[] {
    return this.wires
  }

  public addWire(from: string, to: string, color: CircuitWire['color'] = '#3b82f6'): CircuitWire {
    const wire: CircuitWire = {
      id: `w_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      fromTerminal: from,
      toTerminal: to,
      color
    }
    this.wires.push(wire)
    return wire
  }

  public removeWire(wireId: string): boolean {
    const idx = this.wires.findIndex((w) => w.id === wireId)
    if (idx !== -1) {
      this.wires.splice(idx, 1)
      return true
    }
    return false
  }

  public clearWires(): void {
    this.wires = []
  }

  /**
   * Connect a component terminal directly to a breadboard hole or pin.
   */
  public attachTerminal(componentId: string, terminalName: string, holeOrPin: string): void {
    let mapping = this.breadboardPlacements.get(componentId)
    if (!mapping) {
      mapping = {}
      this.breadboardPlacements.set(componentId, mapping)
    }
    mapping[terminalName] = holeOrPin
  }

  /**
   * Add a virtual series resistor between two terminal holes (e.g. 220 Ohm for LED).
   */
  public addSeriesResistor(id: string, lead1: string, lead2: string, ohms = 220): void {
    this.seriesResistors.set(id, { lead1, lead2, ohms })
  }

  public removeSeriesResistor(id: string): void {
    this.seriesResistors.delete(id)
  }

  private collectIdealEdges(): [string, string][] {
    const edges: [string, string][] = [
      ...getBreadboardInternalEdges(),
      ...getBoardInternalEdges()
    ]

    for (const [compId, mapping] of this.breadboardPlacements.entries()) {
      for (const [tName, hole] of Object.entries(mapping)) {
        edges.push([`comp:${compId}:${tName}`, hole])
      }
    }

    return edges
  }

  /**
   * Runs the Modified Nodal Analysis (MNA) DC solver on the current circuit.
   */
  public solveMna(board?: VirtualBoard, stateProvider?: MnaComponentStateProvider): MnaSolveResult {
    const idealEdges = this.collectIdealEdges()
    return solveCircuitMna({
      idealEdges,
      wires: this.wires,
      components: this.components,
      board,
      stateProvider,
      seriesResistors: this.seriesResistors
    })
  }

  // -------------------------------------------------------------------------
  // Graph Solver: Partition all terminals into disjoint Electrical Nets
  // -------------------------------------------------------------------------

  public resolveNets(board?: VirtualBoard): ElectricalNet[] {
    const adj: Map<string, Set<string>> = new Map()
    const boardVoltage = board?.capabilities.voltage ?? 5.0

    const addEdge = (u: string, v: string): void => {
      if (!adj.has(u)) adj.set(u, new Set())
      if (!adj.has(v)) adj.set(v, new Set())
      adj.get(u)!.add(v)
      adj.get(v)!.add(u)
    }

    // 1. Internal Breadboard Continuity
    for (const [u, v] of getBreadboardInternalEdges()) {
      addEdge(u, v)
    }

    // 2. Internal Board Ground Continuity
    for (const [u, v] of getBoardInternalEdges()) {
      addEdge(u, v)
    }

    // 3. User Jumper Wires
    for (const wire of this.wires) {
      addEdge(wire.fromTerminal, wire.toTerminal)
    }

    // 4. Component Placements / Direct Terminal Plugs
    for (const [compId, mapping] of this.breadboardPlacements.entries()) {
      for (const [tName, hole] of Object.entries(mapping)) {
        addEdge(`comp:${compId}:${tName}`, hole)
      }
    }

    // 5. Button internal pair bridges (1A-1B and 2A-2B are continuous)
    for (const comp of this.components) {
      if (comp.type === 'button') {
        addEdge(`comp:${comp.id}:t1a`, `comp:${comp.id}:t1b`)
        addEdge(`comp:${comp.id}:t2a`, `comp:${comp.id}:t2b`)
      }
    }

    // 6. Connected Component Traversal (BFS)
    const visited = new Set<string>()
    const nets: ElectricalNet[] = []
    let netCounter = 1

    for (const startNode of adj.keys()) {
      if (visited.has(startNode)) continue

      const netTerminals = new Set<string>()
      const queue = [startNode]
      visited.add(startNode)

      while (queue.length > 0) {
        const curr = queue.shift()!
        netTerminals.add(curr)

        const neighbors = adj.get(curr)
        if (neighbors) {
          for (const neighbor of neighbors) {
            if (!visited.has(neighbor)) {
              visited.add(neighbor)
              queue.push(neighbor)
            }
          }
        }
      }

      // Analyze Net Type and Pin Associations
      let isVcc5V = false
      let isVcc3V3 = false
      let isGnd = false
      let mcuPin: string | undefined

      for (const node of netTerminals) {
        if (node === 'board:5V') isVcc5V = true
        if (node === 'board:3.3V' || node === 'board:3V3') isVcc3V3 = true
        if (node.startsWith('board:GND') || node === 'board:GND') isGnd = true

        // Any board GPIO / ADC pin across Arduino Uno, ESP32, or Pi Pico
        if (node.startsWith('board:')) {
          const rawPin = node.replace('board:', '')
          if (!NON_GPIO_BOARD_TERMINALS.has(rawPin) && !rawPin.startsWith('GND')) {
            mcuPin = rawPin
          }
        }
      }

      let netType: ElectricalNet['type'] = 'FLOATING'
      if (isVcc5V) netType = 'VCC_5V'
      else if (isVcc3V3) netType = 'VCC_3V3'
      else if (isGnd) netType = 'GND'
      else if (mcuPin) {
        const isAnalog = board ? Boolean(board.getPin(mcuPin)?.isAnalogCapable) : mcuPin.startsWith('A')
        netType = isAnalog ? 'ANALOG' : 'GPIO'
      }

      // Live energized state evaluation
      let isEnergized = false
      let voltage = 0

      if (netType === 'VCC_5V') {
        isEnergized = true
        voltage = 5.0
      } else if (netType === 'VCC_3V3') {
        isEnergized = true
        voltage = 3.3
      } else if (netType === 'GND') {
        isEnergized = false
        voltage = 0.0
      } else if (mcuPin && board) {
        const pinObj = board.getPin(mcuPin)
        if (pinObj) {
          if (pinObj.digitalValue === 1 || pinObj.pwmValue > 0) {
            isEnergized = true
            voltage =
              pinObj.pwmValue > 0
                ? Number(((pinObj.pwmValue / 255) * boardVoltage).toFixed(2))
                : boardVoltage
          } else {
            voltage = 0.0
          }
        }
      }

      nets.push({
        id: `net_${netCounter++}`,
        type: netType,
        terminals: netTerminals,
        mcuPin,
        voltage,
        isEnergized
      })
    }

    return nets
  }

  /**
   * Find which electrical net contains a specific terminal.
   */
  public getNetForTerminal(terminalId: string, nets?: ElectricalNet[]): ElectricalNet | undefined {
    const list = nets ?? this.resolveNets()
    return list.find((net) => net.terminals.has(terminalId))
  }

  /**
   * Checks whether a terminal has an actual external wire or peer connection beyond an empty breadboard strip.
   */
  private isTerminalWired(termId: string, nets: ElectricalNet[]): boolean {
    const net = this.getNetForTerminal(termId, nets)
    if (!net) return false

    // If a wire directly connects to the terminal, or any non-breadboard terminal shares this net
    for (const t of net.terminals) {
      if (t !== termId && !t.startsWith('bb:')) {
        return true
      }
    }

    // Or if a user wire enters/leaves this breadboard strip net
    return this.wires.some(
      (w) => net.terminals.has(w.fromTerminal) || net.terminals.has(w.toTerminal)
    )
  }

  /**
   * Returns all MCU pins attached to a given electrical net.
   */
  private getMcuPinsOnNet(net: ElectricalNet): string[] {
    const pins: string[] = []
    for (const t of net.terminals) {
      if (t.startsWith('board:')) {
        const raw = t.replace('board:', '')
        if (!NON_GPIO_BOARD_TERMINALS.has(raw) && !raw.startsWith('GND')) {
          pins.push(raw)
        }
      }
    }
    return pins
  }

  // -------------------------------------------------------------------------
  // Auto-Pin Mapping: Update VirtualComponentConfig pins based on Wiring
  // -------------------------------------------------------------------------

  /**
   * Infers and updates component pin assignments from the electrical wiring.
   * Enables the Blockly program execution to respond to real circuit wiring.
   */
  public autoMapComponentPins(nets?: ElectricalNet[]): VirtualComponentConfig[] {
    const solvedNets = nets ?? this.resolveNets()
    const updatedComponents: VirtualComponentConfig[] = []

    for (const comp of this.components) {
      switch (comp.type) {
        case 'led': {
          const updated = { ...comp }
          const anodeNet = this.getNetForTerminal(`comp:${comp.id}:anode`, solvedNets)
          if (anodeNet?.mcuPin) {
            updated.pin = anodeNet.mcuPin
          }
          updatedComponents.push(updated)
          break
        }

        case 'button': {
          const updated = { ...comp }
          const t1Net = this.getNetForTerminal(`comp:${comp.id}:t1a`, solvedNets)
          const t2Net = this.getNetForTerminal(`comp:${comp.id}:t2a`, solvedNets)

          if (t1Net?.mcuPin) {
            updated.pin = t1Net.mcuPin
            if (t2Net?.type === 'GND') {
              updated.pullMode = 'pullup'
              updated.activeLow = true
            } else if (t2Net?.type === 'VCC_5V' || t2Net?.type === 'VCC_3V3') {
              updated.pullMode = 'pulldown'
              updated.activeLow = false
            }
          } else if (t2Net?.mcuPin) {
            updated.pin = t2Net.mcuPin
            if (t1Net?.type === 'GND') {
              updated.pullMode = 'pullup'
              updated.activeLow = true
            } else if (t1Net?.type === 'VCC_5V' || t1Net?.type === 'VCC_3V3') {
              updated.pullMode = 'pulldown'
              updated.activeLow = false
            }
          }
          updatedComponents.push(updated)
          break
        }

        case 'potentiometer': {
          const updated = { ...comp }
          const sigNet = this.getNetForTerminal(`comp:${comp.id}:sig`, solvedNets)
          if (sigNet?.mcuPin) {
            updated.pin = sigNet.mcuPin
          }
          updatedComponents.push(updated)
          break
        }

        case 'ultrasonic': {
          const updated = { ...comp }
          const trigNet = this.getNetForTerminal(`comp:${comp.id}:trig`, solvedNets)
          const echoNet = this.getNetForTerminal(`comp:${comp.id}:echo`, solvedNets)
          if (trigNet?.mcuPin) updated.trigPin = trigNet.mcuPin
          if (echoNet?.mcuPin) updated.echoPin = echoNet.mcuPin
          updatedComponents.push(updated)
          break
        }

        case 'pir': {
          const updated = { ...comp }
          const outNet = this.getNetForTerminal(`comp:${comp.id}:out`, solvedNets)
          if (outNet?.mcuPin) updated.pin = outNet.mcuPin
          updatedComponents.push(updated)
          break
        }

        case 'dht': {
          const updated = { ...comp }
          const dataNet = this.getNetForTerminal(`comp:${comp.id}:data`, solvedNets)
          if (dataNet?.mcuPin) updated.pin = dataNet.mcuPin
          updatedComponents.push(updated)
          break
        }

        case 'servo': {
          const updated = { ...comp }
          const pwmNet = this.getNetForTerminal(`comp:${comp.id}:pwm`, solvedNets)
          if (pwmNet?.mcuPin) updated.pin = pwmNet.mcuPin
          updatedComponents.push(updated)
          break
        }

        case 'relay': {
          const updated = { ...comp }
          const inNet = this.getNetForTerminal(`comp:${comp.id}:in`, solvedNets)
          if (inNet?.mcuPin) updated.pin = inNet.mcuPin
          updatedComponents.push(updated)
          break
        }

        case 'rgb_led': {
          const updated = { ...comp }
          const rNet = this.getNetForTerminal(`comp:${comp.id}:r`, solvedNets)
          const gNet = this.getNetForTerminal(`comp:${comp.id}:g`, solvedNets)
          const bNet = this.getNetForTerminal(`comp:${comp.id}:b`, solvedNets)
          if (rNet?.mcuPin) updated.redPin = rNet.mcuPin
          if (gNet?.mcuPin) updated.greenPin = gNet.mcuPin
          if (bNet?.mcuPin) updated.bluePin = bNet.mcuPin
          updatedComponents.push(updated)
          break
        }

        case 'buzzer': {
          const updated = { ...comp }
          const posNet = this.getNetForTerminal(`comp:${comp.id}:pos`, solvedNets)
          if (posNet?.mcuPin) updated.pin = posNet.mcuPin
          updatedComponents.push(updated)
          break
        }

        case 'dc_motor': {
          const updated = { ...comp }
          const enNet = this.getNetForTerminal(`comp:${comp.id}:enable`, solvedNets)
          const in1Net = this.getNetForTerminal(`comp:${comp.id}:in1`, solvedNets)
          const in2Net = this.getNetForTerminal(`comp:${comp.id}:in2`, solvedNets)
          if (enNet?.mcuPin) updated.enablePin = enNet.mcuPin
          if (in1Net?.mcuPin) updated.in1Pin = in1Net.mcuPin
          if (in2Net?.mcuPin) updated.in2Pin = in2Net.mcuPin
          updatedComponents.push(updated)
          break
        }

        default:
          updatedComponents.push({ ...comp })
          break
      }
    }

    return updatedComponents
  }

  // -------------------------------------------------------------------------
  // Passive Series Resistance Path Solver (for LED & Voltage Divider Audit)
  // -------------------------------------------------------------------------

  /**
   * Computes minimum total resistance (in Ohms) along passive resistor paths
   * from `startNetId` to any net matching `targetPredicate`, without crossing diodes/ICs.
   */
  private findMinSeriesResistance(
    startNetId: string,
    nets: ElectricalNet[],
    targetPredicate: (net: ElectricalNet) => boolean
  ): { reachable: boolean; minOhms: number; targetNet?: ElectricalNet } {
    const startNet = nets.find((n) => n.id === startNetId)
    if (!startNet) return { reachable: false, minOhms: Infinity }
    if (targetPredicate(startNet)) {
      return { reachable: true, minOhms: 0, targetNet: startNet }
    }

    // Build passive resistor adjacency between ElectricalNet IDs
    const adj = new Map<string, { to: string; ohms: number }[]>()
    const addEdge = (u: string, v: string, ohms: number): void => {
      if (!adj.has(u)) adj.set(u, [])
      if (!adj.has(v)) adj.set(v, [])
      adj.get(u)!.push({ to: v, ohms })
      adj.get(v)!.push({ to: u, ohms })
    }

    for (const r of this.seriesResistors.values()) {
      const n1 = this.getNetForTerminal(r.lead1, nets)
      const n2 = this.getNetForTerminal(r.lead2, nets)
      if (n1 && n2 && n1.id !== n2.id) {
        addEdge(n1.id, n2.id, Math.max(1, r.ohms))
      }
    }

    for (const comp of this.components) {
      if (comp.type === 'resistor') {
        const res = comp as VirtualResistorConfig
        const n1 = this.getNetForTerminal(`comp:${comp.id}:t1`, nets)
        const n2 = this.getNetForTerminal(`comp:${comp.id}:t2`, nets)
        if (n1 && n2 && n1.id !== n2.id) {
          addEdge(n1.id, n2.id, Math.max(1, res.resistanceOhms || 220))
        }
      } else if (comp.type === 'potentiometer') {
        const nVcc = this.getNetForTerminal(`comp:${comp.id}:vcc`, nets)
        const nSig = this.getNetForTerminal(`comp:${comp.id}:sig`, nets)
        const nGnd = this.getNetForTerminal(`comp:${comp.id}:gnd`, nets)
        if (nVcc && nSig && nVcc.id !== nSig.id) addEdge(nVcc.id, nSig.id, 5000)
        if (nSig && nGnd && nSig.id !== nGnd.id) addEdge(nSig.id, nGnd.id, 5000)
      }
    }

    // Dijkstra shortest resistance path
    const dist = new Map<string, number>([[startNetId, 0]])
    const visited = new Set<string>()

    while (true) {
      let bestId: string | null = null
      let bestCost = Infinity
      for (const [id, d] of dist.entries()) {
        if (!visited.has(id) && d < bestCost) {
          bestCost = d
          bestId = id
        }
      }
      if (!bestId) break

      visited.add(bestId)
      const net = nets.find((n) => n.id === bestId)
      if (net && targetPredicate(net)) {
        return { reachable: true, minOhms: bestCost, targetNet: net }
      }

      for (const edge of adj.get(bestId) || []) {
        if (visited.has(edge.to)) continue
        const alt = bestCost + edge.ohms
        if (alt < (dist.get(edge.to) ?? Infinity)) {
          dist.set(edge.to, alt)
        }
      }
    }

    return { reachable: false, minOhms: Infinity }
  }

  // -------------------------------------------------------------------------
  // Phase 3 Electrical Validation & Circuit Intelligence
  // -------------------------------------------------------------------------

  public validateCircuit(
    board?: VirtualBoard,
    options?: CircuitValidationOptions
  ): CircuitValidationIssue[] {
    const issues: CircuitValidationIssue[] = []
    const nets = this.resolveNets(board)
    const mna = this.solveMna(board, options?.stateProvider)

    const is3v3Board = board ? board.capabilities.voltage <= 3.5 : false
    const isUnoBoard = board ? board.capabilities.id.toLowerCase().includes('uno') : true
    const hasWiring = this.wires.length > 0 || this.breadboardPlacements.size > 0

    // -----------------------------------------------------------------------
    // 1. Short Circuit Detection
    // -----------------------------------------------------------------------
    for (const net of nets) {
      const has5V = net.terminals.has('board:5V')
      const has3V3 = net.terminals.has('board:3.3V') || net.terminals.has('board:3V3')
      const hasGnd = Array.from(net.terminals).some((t) => t.startsWith('board:GND'))
      const hasTopPos = Array.from(net.terminals).some((t) => t.startsWith('bb:top_+'))
      const hasTopNeg = Array.from(net.terminals).some((t) => t.startsWith('bb:top_-'))
      const hasBotPos = Array.from(net.terminals).some((t) => t.startsWith('bb:bottom_+'))
      const hasBotNeg = Array.from(net.terminals).some((t) => t.startsWith('bb:bottom_-'))

      // 1a. Power rail shorted to Ground
      if ((has5V || has3V3) && hasGnd) {
        issues.push({
          id: `short_circuit_${net.id}`,
          severity: 'error',
          category: 'short_circuit',
          title: 'Direct Short Circuit Detected',
          message: `Fatal circuit fault: Power rail (${has5V ? '5V' : '3.3V'}) is connected directly to Ground without any load. In physical hardware, this causes excessive current, thermal runaway, or regulator shutdown.`,
          suggestedFix: 'Remove the jumper connecting the power rail to GND.',
          terminals: Array.from(net.terminals)
        })
      }

      // 1b. Dual-voltage rail short (5V shorted to 3.3V)
      if (has5V && has3V3) {
        issues.push({
          id: `short_circuit_rail_${net.id}`,
          severity: 'error',
          category: 'short_circuit',
          title: '5V to 3.3V Rail Short Circuit',
          message: 'Power rails 5V and 3.3V are shorted together, back-feeding 5V into the 3.3V LDO regulator.',
          suggestedFix: 'Keep 5V and 3.3V distribution rails strictly separate.',
          terminals: Array.from(net.terminals)
        })
      }

      // 1c. Breadboard (+) and (-) buses shorted to each other directly
      if ((hasTopPos && hasTopNeg) || (hasBotPos && hasBotNeg)) {
        issues.push({
          id: `short_circuit_bb_bus_${net.id}`,
          severity: 'error',
          category: 'short_circuit',
          title: 'Breadboard Power Bus Shorted',
          message: 'A breadboard positive (+) power rail is jumpered directly to its negative (-) ground rail.',
          suggestedFix: 'Remove the jumper connecting the + and - breadboard rails.',
          terminals: Array.from(net.terminals)
        })
      }

      // 1d. MCU GPIO OUTPUT pin shorted directly to 5V, 3.3V, or GND
      const mcuPins = this.getMcuPinsOnNet(net)
      if (board && (has5V || has3V3 || hasGnd)) {
        for (const pinId of mcuPins) {
          const pinObj = board.getPin(pinId)
          if (pinObj && pinObj.mode === 'OUTPUT') {
            issues.push({
              id: `short_circuit_gpio_${pinId}`,
              severity: 'error',
              category: 'short_circuit',
              title: `GPIO Output Pin ${pinObj.name} Shorted to ${hasGnd ? 'GND' : 'Power Rail'}`,
              message: `Pin ${pinObj.name} is configured as OUTPUT and wired directly to ${hasGnd ? 'GND' : has5V ? '5V' : '3.3V'} without a current-limiting resistor.`,
              suggestedFix: `Insert a resistor (e.g. 220Ω - 1kΩ) or move wire off the ${hasGnd ? 'GND' : 'power'} rail.`,
              pins: [pinId]
            })
          }
        }
      }

      // 1e. Pin Conflict: Multiple MCU Pins wired together on same net
      if (mcuPins.length > 1) {
        issues.push({
          id: `pin_conflict_net_${net.id}`,
          severity: 'error',
          category: 'pin_conflict',
          title: 'Pin Conflict: Multiple MCU Pins Shorted',
          message: `MCU pins [${mcuPins.join(', ')}] are wired onto the same electrical net, creating potential output bus contention.`,
          suggestedFix: 'Separate signals onto isolated breadboard rows so each MCU pin drives an independent net.',
          pins: mcuPins,
          terminals: Array.from(net.terminals)
        })
      }

      // 1f. Voltage Domain Mismatch: 5V wired onto a 3.3V MCU pin
      if (is3v3Board && has5V && mcuPins.length > 0) {
        issues.push({
          id: `voltage_5v_on_3v3_gpio_${mcuPins.join('_')}`,
          severity: 'error',
          category: 'voltage_mismatch',
          title: `5V Overvoltage Hazard on 3.3V GPIO (${mcuPins.join(', ')})`,
          message: `The 5V supply rail is wired directly to 3.3V-tolerant GPIO/ADC pin(s) ${mcuPins.join(', ')} on ${board?.capabilities.name}. Max GPIO voltage rating (~3.6V) is exceeded.`,
          suggestedFix: 'Use the 3.3V rail or add a resistor voltage divider / bidirectional level shifter.',
          pins: mcuPins
        })
      }

      // 1g. Unconnected Breadboard Ground Rail (-) used by wires/components
      const hasAnyUserUsage = this.wires.some(
        (w) => net.terminals.has(w.fromTerminal) || net.terminals.has(w.toTerminal)
      )
      if ((hasTopNeg || hasBotNeg) && !hasGnd && hasAnyUserUsage && !(hasTopPos || hasBotPos)) {
        issues.push({
          id: `missing_gnd_bb_${hasTopNeg ? 'top' : 'bottom'}`,
          severity: 'warning',
          category: 'missing_ground',
          title: 'Unconnected Breadboard Ground Rail (-)',
          message: `The ${hasTopNeg ? 'top' : 'bottom'} breadboard (-) ground rail has active wires or components attached, but is never jumpered to a microcontroller GND pin.`,
          suggestedFix: 'Add a black jumper wire from the breadboard (-) rail to board GND.',
          terminals: Array.from(net.terminals)
        })
      }

      // 1h. Unpowered Breadboard Power Rail (+) used by wires/components
      if ((hasTopPos || hasBotPos) && !has5V && !has3V3 && hasAnyUserUsage && !(hasTopNeg || hasBotNeg)) {
        issues.push({
          id: `floating_bb_power_${hasTopPos ? 'top' : 'bottom'}`,
          severity: 'warning',
          category: 'floating_node',
          title: 'Unpowered Breadboard Power Rail (+)',
          message: `The ${hasTopPos ? 'top' : 'bottom'} breadboard (+) power rail has wires attached, but is not connected to 5V or 3.3V.`,
          suggestedFix: `Connect the breadboard (+) rail to ${is3v3Board ? '3.3V' : '5V'} on the controller board.`
        })
      }
    }

    // 1i. MNA Solver Detected Active Short Circuit (e.g., pressed button shorting 5V to GND)
    if (mna.hasShortCircuit && !issues.some((i) => i.category === 'short_circuit')) {
      issues.push({
        id: 'short_circuit_active_fault',
        severity: 'error',
        category: 'short_circuit',
        title: 'Active Short Circuit Through Closed Switch/Path',
        message: 'Circuit solver detected excessive rail current (> 2.0 A) through a closed low-resistance path between VCC and GND.',
        suggestedFix: 'Ensure push buttons include a pull-up or pull-down resistor rather than directly shorting VCC to GND.'
      })
    }

    // -----------------------------------------------------------------------
    // 2. Overvoltage Check from Solved MNA Terminal Voltages on 3.3V Boards
    // -----------------------------------------------------------------------
    if (board && is3v3Board) {
      for (const pin of board.getAllPins()) {
        const vSolved = mna.terminalVoltages.get(`board:${pin.id}`)
        if (vSolved !== undefined && vSolved > 3.65) {
          const alreadyFlagged = issues.some(
            (i) => i.category === 'voltage_mismatch' && i.pins?.includes(pin.id)
          )
          if (!alreadyFlagged) {
            issues.push({
              id: `voltage_mna_over_${pin.id}`,
              severity: 'error',
              category: 'voltage_mismatch',
              title: `Overvoltage (${vSolved.toFixed(2)}V) on 3.3V Pin ${pin.name}`,
              message: `Nodal circuit analysis computed ${vSolved.toFixed(2)}V on pin ${pin.name}, exceeding the 3.6V absolute maximum on ${board.capabilities.name}.`,
              suggestedFix: 'Insert a resistor divider (e.g. 1kΩ / 2kΩ) or switch source to 3.3V.',
              pins: [pin.id]
            })
          }
        }
      }
    }

    // -----------------------------------------------------------------------
    // 3. Component-Level Electrical, Polarity, Resistor, & Pin Checks
    // -----------------------------------------------------------------------
    const netToOutputComponents = new Map<string, { compId: string; name: string }[]>()
    const netToAnalogComponents = new Map<string, { compId: string; name: string }[]>()

    const recordNetRole = (
      map: Map<string, { compId: string; name: string }[]>,
      net: ElectricalNet | undefined,
      comp: VirtualComponentConfig
    ): void => {
      if (!net) return
      const arr = map.get(net.id) || []
      arr.push({ compId: comp.id, name: comp.name })
      map.set(net.id, arr)
    }

    const isSourceLikeNet = (n: ElectricalNet): boolean =>
      n.type === 'VCC_5V' || n.type === 'VCC_3V3' || n.type === 'GPIO' || n.type === 'ANALOG'

    const isSinkOrReturnNet = (n: ElectricalNet): boolean => n.type === 'GND' || n.type === 'GPIO'

    for (const comp of this.components) {
      // Skip passive resistors in sensor/polarity checks
      if (comp.type === 'resistor') continue

      // Check LED: Polarity, Missing Ground, Missing Series Resistor, Capabilities
      if (comp.type === 'led') {
        const anodeTerm = `comp:${comp.id}:anode`
        const cathodeTerm = `comp:${comp.id}:cathode`
        const anodeNet = this.getNetForTerminal(anodeTerm, nets)
        const cathodeNet = this.getNetForTerminal(cathodeTerm, nets)
        const anodeWired = this.isTerminalWired(anodeTerm, nets)
        const cathodeWired = this.isTerminalWired(cathodeTerm, nets)
        const mnaLed = mna.componentCurrents.get(comp.id)

        if (anodeWired) {
          recordNetRole(netToOutputComponents, anodeNet, comp)

          // Missing Ground / Open Cathode check
          if (!cathodeWired || !cathodeNet || cathodeNet.type === 'FLOATING') {
            const rSink = cathodeNet
              ? this.findMinSeriesResistance(cathodeNet.id, nets, isSinkOrReturnNet)
              : { reachable: false, minOhms: Infinity }
            if (!rSink.reachable) {
              issues.push({
                id: `missing_gnd_${comp.id}`,
                severity: 'warning',
                category: 'missing_ground',
                title: 'Missing Circuit Ground on LED',
                message: `${comp.name} Anode is connected, but its Cathode has no return path to Ground.`,
                suggestedFix: 'Connect the LED cathode through a 220Ω resistor to GND.',
                componentId: comp.id
              })
            }
          }
        }

        if (anodeNet && cathodeNet && anodeWired && cathodeWired) {
          // Reverse Polarity Check (supports GND on anode + VCC/GPIO/ANALOG on cathode, or MNA reverse bias)
          const anodeToGnd = this.findMinSeriesResistance(anodeNet.id, nets, (n) => n.type === 'GND')
          const cathodeToSource = this.findMinSeriesResistance(
            cathodeNet.id,
            nets,
            (n) => n.type === 'VCC_5V' || n.type === 'VCC_3V3' || n.type === 'GPIO' || n.type === 'ANALOG'
          )

          if (
            (anodeToGnd.reachable && cathodeToSource.reachable) ||
            (anodeNet.type === 'GND' && isSourceLikeNet(cathodeNet)) ||
            mnaLed?.isReverseBiased
          ) {
            issues.push({
              id: `led_reverse_${comp.id}`,
              severity: 'warning',
              category: 'reverse_polarity',
              title: 'LED Reverse Polarity',
              message: `${comp.name} is connected backwards (Anode is at lower potential than Cathode). Diodes block reverse current and will not light up.`,
              suggestedFix: 'Swap the LED Anode (+) and Cathode (-) connections.',
              componentId: comp.id
            })
          } else {
            // Missing Series Resistor Check (handles both 5V/3.3V-GND and GPIO-GND via Dijkstra + MNA)
            const rSourcePath = this.findMinSeriesResistance(
              anodeNet.id,
              nets,
              (n) => n.type === 'VCC_5V' || n.type === 'VCC_3V3' || n.type === 'GPIO'
            )
            const rSinkPath = this.findMinSeriesResistance(
              cathodeNet.id,
              nets,
              (n) => n.type === 'GND' || (n.type === 'GPIO' && n.id !== anodeNet.id)
            )

            const directLegacy5vGnd = anodeNet.type === 'VCC_5V' && cathodeNet.type === 'GND'
            const totalSeriesOhms = rSourcePath.minOhms + rSinkPath.minOhms

            if (
              (rSourcePath.reachable && rSinkPath.reachable && totalSeriesOhms < 47) ||
              (directLegacy5vGnd && totalSeriesOhms < 47) ||
              mnaLed?.isOvercurrent
            ) {
              const currentNote = mnaLed?.isOvercurrent
                ? ` Calculated current (~${mnaLed.currentMa} mA) exceeds safe 20 mA continuous rating.`
                : ''
              issues.push({
                id: `led_no_resistor_${comp.id}`,
                severity: 'warning',
                category: 'missing_resistor',
                title: 'Missing Current-Limiting Resistor',
                message: `${comp.name} lacks a sufficient series current-limiting resistor (${totalSeriesOhms === 0 ? '0Ω direct path' : `${totalSeriesOhms}Ω`}).${currentNote} Without a 220Ω-330Ω resistor, forward current can damage the LED or MCU pin.`,
                suggestedFix: 'Place a 220Ω or 330Ω resistor in series between the LED and its source/GND.',
                componentId: comp.id
              })
            }
          }
        }
      }

      // Check RGB LED: Polarity, Missing Ground, Missing Series Resistor
      if (comp.type === 'rgb_led') {
        const commonTerm = `comp:${comp.id}:common`
        const commonNet = this.getNetForTerminal(commonTerm, nets)
        const commonWired = this.isTerminalWired(commonTerm, nets)
        const channels = ['r', 'g', 'b']
        const anyChannelWired = channels.some((ch) => this.isTerminalWired(`comp:${comp.id}:${ch}`, nets))

        if (anyChannelWired && !commonWired) {
          issues.push({
            id: `missing_gnd_${comp.id}`,
            severity: 'warning',
            category: 'missing_ground',
            title: `RGB LED Missing ${comp.commonAnode ? 'Common VCC (+)' : 'Common Ground (-)'}`,
            message: `${comp.name} color channels are wired, but its Common pin is unconnected.`,
            suggestedFix: `Connect RGB Common pin to ${comp.commonAnode ? 'VCC' : 'GND'}.`,
            componentId: comp.id
          })
        } else if (commonNet) {
          if (comp.commonAnode && commonNet.type === 'GND') {
            issues.push({
              id: `rgb_polarity_${comp.id}`,
              severity: 'error',
              category: 'reverse_polarity',
              title: 'RGB LED Common Anode Polarity Reversed',
              message: `${comp.name} is configured as Common Anode (+), but its Common pin is wired to Ground.`,
              suggestedFix: 'Connect the Common Anode pin to 5V/3.3V or switch component to Common Cathode.',
              componentId: comp.id
            })
          } else if (!comp.commonAnode && (commonNet.type === 'VCC_5V' || commonNet.type === 'VCC_3V3')) {
            issues.push({
              id: `rgb_polarity_${comp.id}`,
              severity: 'error',
              category: 'reverse_polarity',
              title: 'RGB LED Common Cathode Polarity Reversed',
              message: `${comp.name} is configured as Common Cathode (-), but its Common pin is wired to power.`,
              suggestedFix: 'Connect the Common Cathode pin to GND.',
              componentId: comp.id
            })
          }
        }

        for (const ch of channels) {
          const chTerm = `comp:${comp.id}:${ch}`
          const chNet = this.getNetForTerminal(chTerm, nets)
          if (this.isTerminalWired(chTerm, nets)) {
            recordNetRole(netToOutputComponents, chNet, comp)
            if (chNet && commonNet) {
              const rCh = this.findMinSeriesResistance(chNet.id, nets, (n) => isSourceLikeNet(n) || n.type === 'GND')
              const rCom = this.findMinSeriesResistance(commonNet.id, nets, (n) => isSourceLikeNet(n) || n.type === 'GND')
              if (rCh.reachable && rCom.reachable && rCh.minOhms + rCom.minOhms < 47) {
                issues.push({
                  id: `led_no_resistor_${comp.id}_${ch}`,
                  severity: 'warning',
                  category: 'missing_resistor',
                  title: `RGB LED Missing Series Resistor (${ch.toUpperCase()} channel)`,
                  message: `${comp.name} ${ch.toUpperCase()} channel has no current-limiting resistor.`,
                  suggestedFix: 'Add a 220Ω resistor on each RGB channel leg.',
                  componentId: comp.id
                })
              }
            }
          }
        }
      }

      // Check Power Modules (Ultrasonic, PIR, Servo, DHT, Relay, Potentiometer)
      if (
        comp.type === 'ultrasonic' ||
        comp.type === 'pir' ||
        comp.type === 'servo' ||
        comp.type === 'dht' ||
        comp.type === 'relay' ||
        comp.type === 'potentiometer'
      ) {
        const vccTerm = `comp:${comp.id}:vcc`
        const gndTerm = `comp:${comp.id}:gnd`
        const vccNet = this.getNetForTerminal(vccTerm, nets)
        const gndNet = this.getNetForTerminal(gndTerm, nets)
        const vccWired = this.isTerminalWired(vccTerm, nets)
        const gndWired = this.isTerminalWired(gndTerm, nets)

        // Reverse Power Polarity Check
        if ((vccWired && vccNet?.type === 'GND') || (gndWired && (gndNet?.type === 'VCC_5V' || gndNet?.type === 'VCC_3V3'))) {
          issues.push({
            id: `reverse_power_${comp.id}`,
            severity: 'error',
            category: 'reverse_polarity',
            title: 'Reversed Power Supply Polarity',
            message: `${comp.name} power pins are reversed (${vccNet?.type === 'GND' ? 'VCC connected to GND' : 'GND connected to positive voltage rail'}). This can permanently destroy module circuitry.`,
            suggestedFix: 'Swap the VCC and GND connections immediately.',
            componentId: comp.id
          })
        }

        // Missing Ground Check
        if (vccWired && (!gndWired || !gndNet || gndNet.type !== 'GND')) {
          issues.push({
            id: `missing_gnd_${comp.id}`,
            severity: 'warning',
            category: 'missing_ground',
            title: 'Missing Circuit Ground',
            message: `${comp.name} power pin is connected but Ground is ungrounded or floating. Peripherals require a common ground reference to function.`,
            suggestedFix: 'Connect module GND terminal to a board GND pin.',
            componentId: comp.id
          })
        }

        // 5V Peripheral Undervoltage Check (Relay, Ultrasonic, Servo on 3.3V)
        if (
          vccWired &&
          vccNet?.type === 'VCC_3V3' &&
          (comp.type === 'ultrasonic' || comp.type === 'relay' || comp.type === 'servo')
        ) {
          issues.push({
            id: `voltage_undervoltage_${comp.id}`,
            severity: 'warning',
            category: 'voltage_mismatch',
            title: `3.3V Rail Insufficient for 5V ${comp.name}`,
            message: `${comp.name} is rated for 5V operation. Powering it from 3.3V can cause unreliable readings, brownouts, or failed coil/motor actuation.`,
            suggestedFix: 'Connect VCC to the 5V / VBUS power pin (using level shifting on signal pins for 3.3V MCUs).',
            componentId: comp.id
          })
        }

        // Relay coil powered straight from GPIO pin (>70mA exceeds safe MCU GPIO current)
        if (comp.type === 'relay' && vccWired && vccNet?.type === 'GPIO') {
          issues.push({
            id: `overcurrent_relay_vcc_${comp.id}`,
            severity: 'warning',
            category: 'overcurrent',
            title: 'Relay Coil Powered Directly from GPIO Pin',
            message: `${comp.name} VCC draws ~70 mA during switching, exceeding safe GPIO current limits (${is3v3Board ? '12-20 mA' : '20-40 mA'}).`,
            suggestedFix: 'Power Relay VCC from the 5V supply rail and control only the IN pin via GPIO.',
            componentId: comp.id
          })
        }

        // Voltage compatibility check for Ultrasonic HC-SR04 Echo on 3.3V MCU
        if (comp.type === 'ultrasonic') {
          const trigNet = this.getNetForTerminal(`comp:${comp.id}:trig`, nets)
          const echoNet = this.getNetForTerminal(`comp:${comp.id}:echo`, nets)
          recordNetRole(netToOutputComponents, trigNet, comp)
          recordNetRole(netToOutputComponents, echoNet, comp)

          if (trigNet && echoNet && trigNet.id === echoNet.id) {
            issues.push({
              id: `pin_conflict_us_self_${comp.id}`,
              severity: 'error',
              category: 'pin_conflict',
              title: 'Ultrasonic TRIG and ECHO Shorted Together',
              message: `${comp.name} TRIG and ECHO leads are wired onto the same electrical net.`,
              suggestedFix: 'Wire TRIG and ECHO to two separate digital GPIO pins.',
              componentId: comp.id
            })
          }

          if (is3v3Board && echoNet?.mcuPin && (!vccNet || vccNet.type !== 'VCC_3V3')) {
            const rEcho = this.findMinSeriesResistance(echoNet.id, nets, (n) => n.terminals.has(`comp:${comp.id}:echo`))
            if (rEcho.minOhms < 470) {
              issues.push({
                id: `voltage_echo_5v_on_3v3_${comp.id}`,
                severity: 'warning',
                category: 'voltage_mismatch',
                title: `5V Echo Logic Signal on 3.3V Pin (${echoNet.mcuPin})`,
                message: `HC-SR04 Echo outputs 5V pulses. Connecting directly to ${board?.capabilities.name} pin ${echoNet.mcuPin} without a voltage divider exceeds 3.3V tolerance.`,
                suggestedFix: 'Add a 1kΩ / 2kΩ resistor divider between Echo and the GPIO input pin.',
                componentId: comp.id,
                pins: [echoNet.mcuPin]
              })
            }
          }
        }

        if (comp.type === 'potentiometer') {
          const sigNet = this.getNetForTerminal(`comp:${comp.id}:sig`, nets)
          if (this.isTerminalWired(`comp:${comp.id}:sig`, nets)) {
            recordNetRole(netToAnalogComponents, sigNet, comp)
          }
        }
        if (comp.type === 'pir') {
          const outNet = this.getNetForTerminal(`comp:${comp.id}:out`, nets)
          if (this.isTerminalWired(`comp:${comp.id}:out`, nets)) {
            recordNetRole(netToOutputComponents, outNet, comp)
          }
        }
      }

      // Check Buzzer polarity & missing ground
      if (comp.type === 'buzzer') {
        const posTerm = `comp:${comp.id}:pos`
        const negTerm = `comp:${comp.id}:neg`
        const posNet = this.getNetForTerminal(posTerm, nets)
        const negNet = this.getNetForTerminal(negTerm, nets)
        const posWired = this.isTerminalWired(posTerm, nets)
        const negWired = this.isTerminalWired(negTerm, nets)

        if (posWired) recordNetRole(netToOutputComponents, posNet, comp)

        if (posWired && (!negWired || !negNet || negNet.type === 'FLOATING')) {
          issues.push({
            id: `missing_gnd_${comp.id}`,
            severity: 'warning',
            category: 'missing_ground',
            title: 'Buzzer Missing Return / Ground',
            message: `${comp.name} positive pin is wired, but negative (-) terminal has no ground return.`,
            suggestedFix: 'Connect the negative (-) terminal to GND.',
            componentId: comp.id
          })
        } else if (posNet?.type === 'GND' && negNet && isSourceLikeNet(negNet)) {
          issues.push({
            id: `buzzer_reverse_${comp.id}`,
            severity: 'warning',
            category: 'reverse_polarity',
            title: 'Piezo Buzzer Reverse Polarity',
            message: `${comp.name} positive (+) pin is connected to GND while negative (-) receives voltage.`,
            suggestedFix: 'Connect (+) to the GPIO pin and (-) to GND.',
            componentId: comp.id
          })
        }
      }

      // Check DC Motor missing ground / overcurrent GPIO drive
      if (comp.type === 'dc_motor') {
        const enTerm = `comp:${comp.id}:enable`
        const gndTerm = `comp:${comp.id}:gnd`
        const enNet = this.getNetForTerminal(enTerm, nets)
        const gndNet = this.getNetForTerminal(gndTerm, nets)
        const enWired = this.isTerminalWired(enTerm, nets)
        const gndWired = this.isTerminalWired(gndTerm, nets)

        if (enWired) {
          recordNetRole(netToOutputComponents, enNet, comp)
          if (!gndWired || !gndNet || gndNet.type !== 'GND') {
            issues.push({
              id: `missing_gnd_${comp.id}`,
              severity: 'warning',
              category: 'missing_ground',
              title: 'DC Motor Missing Ground Reference',
              message: `${comp.name} enable/signal pin is connected, but Motor GND is missing.`,
              suggestedFix: 'Connect DC Motor GND to common system ground.',
              componentId: comp.id
            })
          }
          if (!this.isTerminalWired(`comp:${comp.id}:in1`, nets) && !this.isTerminalWired(`comp:${comp.id}:in2`, nets)) {
            issues.push({
              id: `overcurrent_motor_direct_${comp.id}`,
              severity: 'warning',
              category: 'unsupported_combination',
              title: 'DC Motor Without H-Bridge Driver Connections',
              message: `${comp.name} has Enable wired without H-Bridge IN1/IN2 driver signals. Driving inductive motors directly from an MCU GPIO risks inductive flyback spikes and overcurrent damage.`,
              suggestedFix: 'Wire IN1 and IN2 to digital outputs or use an L298N/MOSFET driver stage.',
              componentId: comp.id
            })
          }
        }
      }

      // Check Push Button pull resistor / short hazard
      if (comp.type === 'button') {
        const btn = comp as VirtualButtonConfig
        const t1Net = this.getNetForTerminal(`comp:${comp.id}:t1a`, nets)
        const t2Net = this.getNetForTerminal(`comp:${comp.id}:t2a`, nets)
        const t1Wired = this.isTerminalWired(`comp:${comp.id}:t1a`, nets)
        const t2Wired = this.isTerminalWired(`comp:${comp.id}:t2a`, nets)

        if (t1Wired && t2Wired && t1Net && t2Net) {
          const t1IsVcc = t1Net.type === 'VCC_5V' || t1Net.type === 'VCC_3V3'
          const t2IsVcc = t2Net.type === 'VCC_5V' || t2Net.type === 'VCC_3V3'
          if ((t1IsVcc && t2Net.type === 'GND') || (t2IsVcc && t1Net.type === 'GND')) {
            issues.push({
              id: `short_circuit_btn_direct_${comp.id}`,
              severity: 'error',
              category: 'unsupported_combination',
              title: 'Push Button Wired Directly Across Power and Ground',
              message: `${comp.name} directly bridges power and GND with no series or pull-down resistor. Pressing the button creates a dead short circuit!`,
              suggestedFix: 'Place a 10kΩ pull-down resistor between one side of the button and GND, connecting that node to an MCU input pin.',
              componentId: comp.id
            })
          }
        } else if (t1Wired !== t2Wired) {
          const singleNet = t1Wired ? t1Net : t2Net
          if (singleNet?.mcuPin && btn.pullMode !== 'internal_pullup') {
            issues.push({
              id: `floating_button_${comp.id}`,
              severity: 'warning',
              category: 'floating_node',
              title: 'Floating Push Button Input',
              message: `${comp.name} has only one side wired. Without connecting the opposite terminal to GND or VCC (or enabling INPUT_PULLUP), readings will float unpredictably.`,
              suggestedFix: 'Wire the second button terminal to GND (for INPUT_PULLUP) or VCC via a pull-down circuit.',
              componentId: comp.id
            })
          }
        }
      }

      // Check LDR analog capability & floating divider
      if (comp.type === 'ldr') {
        const l1Term = `comp:${comp.id}:lead1`
        const l2Term = `comp:${comp.id}:lead2`
        const l1Net = this.getNetForTerminal(l1Term, nets)
        const l2Net = this.getNetForTerminal(l2Term, nets)
        if (this.isTerminalWired(l1Term, nets)) recordNetRole(netToAnalogComponents, l1Net, comp)
        if (this.isTerminalWired(l2Term, nets)) recordNetRole(netToAnalogComponents, l2Net, comp)
      }

      // ---------------------------------------------------------------------
      // Pin Capability Checks for Physically Wired MCU Pins
      // ---------------------------------------------------------------------
      if (board) {
        const terms = getComponentTerminals(comp)
        for (const t of terms) {
          const termId = `comp:${comp.id}:${t.name}`
          if (!this.isTerminalWired(termId, nets)) continue
          const net = this.getNetForTerminal(termId, nets)
          if (!net) continue

          for (const pinId of this.getMcuPinsOnNet(net)) {
            const pinObj = board.getPin(pinId)
            if (!pinObj) continue

            // Analog required check
            const needsAdc =
              (comp.type === 'potentiometer' && t.name === 'sig') || comp.type === 'ldr'
            if (needsAdc && !pinObj.isAnalogCapable) {
              issues.push({
                id: `pin_conflict_no_adc_${comp.id}_${pinId}`,
                severity: 'error',
                category: 'pin_conflict',
                title: `Digital-Only Pin ${pinObj.name} Used for Analog Sensor`,
                message: `${comp.name} (${t.label}) is wired to pin ${pinObj.name}, which lacks an ADC channel on ${board.capabilities.name}.`,
                suggestedFix: `Move wire to an analog-capable pin (${board.capabilities.analogPins.join(', ')}).`,
                componentId: comp.id,
                pins: [pinId]
              })
            }

            // Input-only GPIO driven by output component
            const drivesOutput =
              comp.type === 'led' ||
              comp.type === 'servo' ||
              comp.type === 'relay' ||
              comp.type === 'buzzer' ||
              (comp.type === 'rgb_led' && t.name !== 'common') ||
              comp.type === 'dc_motor' ||
              (comp.type === 'ultrasonic' && t.name === 'trig')
            if (drivesOutput && pinObj.isInputOnly) {
              issues.push({
                id: `pin_conflict_input_only_${comp.id}_${pinId}`,
                severity: 'error',
                category: 'pin_conflict',
                title: `Input-Only Pin ${pinObj.name} Assigned to Output`,
                message: `${comp.name} requires an MCU output driver, but pin ${pinObj.name} is input-only on ${board.capabilities.name}.`,
                suggestedFix: 'Move wire to an output-capable GPIO pin.',
                componentId: comp.id,
                pins: [pinId]
              })
            }

            // PWM required warning
            const prefersPwm =
              (comp.type === 'servo' && t.name === 'pwm') ||
              (comp.type === 'dc_motor' && t.name === 'enable')
            if (prefersPwm && !pinObj.isPwmCapable) {
              issues.push({
                id: `pin_conflict_no_pwm_${comp.id}_${pinId}`,
                severity: 'warning',
                category: 'pin_conflict',
                title: `Non-PWM Pin ${pinObj.name} Used for ${comp.name}`,
                message: `Pin ${pinObj.name} does not support hardware PWM timers on ${board.capabilities.name}.`,
                suggestedFix: `Use a hardware ~PWM pin (${board.capabilities.pwmPins.join(', ')}).`,
                componentId: comp.id,
                pins: [pinId]
              })
            }
          }
        }
      }
    }

    // -----------------------------------------------------------------------
    // 4. Unsupported Component Combinations & Hardware Resource Collisions
    // -----------------------------------------------------------------------
    // 4a. Analog sensor sharing a net with active output components
    for (const [netId, analogComps] of netToAnalogComponents.entries()) {
      const outComps = netToOutputComponents.get(netId)
      if (outComps && outComps.length > 0) {
        issues.push({
          id: `unsupported_combo_analog_output_${netId}`,
          severity: 'error',
          category: 'unsupported_combination',
          title: 'Analog Sensor Shared with Output Load on Same Net',
          message: `Analog sensor (${analogComps.map((c) => c.name).join(', ')}) shares a net with output device (${outComps.map((c) => c.name).join(', ')}), loading down and corrupting ADC voltage readings.`,
          suggestedFix: 'Connect the analog sensor wiper and output actuator to separate pins and breadboard rows.'
        })
      }
    }

    // 4b. Multiple sensor outputs driving the same net (e.g. PIR OUT + Ultrasonic ECHO)
    for (const [netId, list] of netToOutputComponents.entries()) {
      const externalDrivers = list.filter((x) => {
        const c = this.components.find((comp) => comp.id === x.compId)
        return c?.type === 'pir' || c?.type === 'ultrasonic'
      })
      if (list.length > 1 && externalDrivers.length > 0) {
        const net = nets.find((n) => n.id === netId)
        issues.push({
          id: `pin_conflict_multi_driver_${netId}`,
          severity: 'error',
          category: 'pin_conflict',
          title: 'Electrical Bus Contention on Net',
          message: `Multiple active signals (${list.map((l) => l.name).join(' and ')}) drive the same net (${net?.mcuPin ? `Pin ${net.mcuPin}` : netId}).`,
          suggestedFix: 'Assign each sensor/actuator to a dedicated GPIO pin and breadboard row.',
          pins: net?.mcuPin ? [net.mcuPin] : undefined
        })
      }
    }

    // 4c. Arduino Uno Timer1 / Timer2 / UART collisions
    if (isUnoBoard) {
      const hasServo = this.components.some((c) => c.type === 'servo')
      const hasPassiveBuzzer = this.components.some(
        (c) => c.type === 'buzzer' && c.mode !== 'active'
      )
      const pwmPins = new Set<string>(options?.pwmActivePins || [])
      for (const comp of this.components) {
        if (comp.type === 'dc_motor') pwmPins.add(comp.enablePin)
        if (comp.type === 'rgb_led') {
          pwmPins.add(comp.redPin)
          pwmPins.add(comp.greenPin)
          pwmPins.add(comp.bluePin)
        }
      }

      if (hasServo) {
        for (const p of ['9', '10']) {
          if (pwmPins.has(p)) {
            issues.push({
              id: `unsupported_timer1_servo_pwm_${p}`,
              severity: 'warning',
              category: 'unsupported_combination',
              title: `Timer1 Conflict: Servo Disables PWM on D${p}`,
              message: `On Arduino Uno, attaching a Servo library takes over 16-bit Timer1, disabling hardware analogWrite() PWM on pins D9 and D10 (conflict on D${p}).`,
              suggestedFix: `Move PWM output from D${p} to D3, D5, D6, or D11.`,
              pins: [p]
            })
          }
        }
      }

      if (hasPassiveBuzzer) {
        for (const p of ['3', '11']) {
          if (pwmPins.has(p)) {
            issues.push({
              id: `unsupported_timer2_tone_pwm_${p}`,
              severity: 'warning',
              category: 'unsupported_combination',
              title: `Timer2 Conflict: Buzzer tone() Disables PWM on D${p}`,
              message: `On Arduino Uno, generating tones on a passive buzzer consumes Timer2, disabling analogWrite() PWM on D3 and D11 (conflict on D${p}).`,
              suggestedFix: `Move PWM output from D${p} to D5 or D6.`,
              pins: [p]
            })
          }
        }
      }

      if (options?.hasSerialPrint) {
        for (const net of nets) {
          const uartPins = this.getMcuPinsOnNet(net).filter((p) => p === '0' || p === '1')
          if (uartPins.length > 0 && hasWiring) {
            issues.push({
              id: `unsupported_uart_collision_${uartPins.join('_')}`,
              severity: 'warning',
              category: 'unsupported_combination',
              title: `UART Serial Pin Collision on D${uartPins.join('/D')}`,
              message: 'Program uses Serial Monitor printing while circuit wiring occupies hardware UART pin(s) D0 (RX) / D1 (TX).',
              suggestedFix: 'Move circuit wires from D0/D1 to D2-D13.',
              pins: uartPins
            })
          }
        }
      }
    }

    // -----------------------------------------------------------------------
    // 5. Floating Subcircuits (No DC Ground Path) & Unconnected Sensor Pins
    // -----------------------------------------------------------------------
    const checkUnconnected = options?.checkUnconnectedPins ?? hasWiring
    if (checkUnconnected) {
      for (const comp of this.components) {
        if (comp.type === 'resistor') continue
        const requiredTerms = getComponentTerminals(comp).filter((t) => {
          // Only flag core functional leads (skip optional relay contacts NO/NC/COM & button redundant pairs)
          if (comp.type === 'relay' && (t.name === 'com' || t.name === 'no' || t.name === 'nc')) {
            return false
          }
          if (comp.type === 'button' && (t.name === 't1b' || t.name === 't2b')) {
            return false
          }
          if (comp.type === 'dc_motor' && (t.name === 'in1' || t.name === 'in2')) {
            return false
          }
          return true
        })

        // Determine if component is participating in wiring (has any wired terminal, or user is wiring circuit)
        const wiredList = requiredTerms.map((t) => ({
          def: t,
          wired: this.isTerminalWired(`comp:${comp.id}:${t.name}`, nets)
        }))
        const wiredCount = wiredList.filter((x) => x.wired).length

        if (wiredCount > 0 && wiredCount < requiredTerms.length) {
          const missingLabels = wiredList.filter((x) => !x.wired).map((x) => x.def.label)
          issues.push({
            id: `unconnected_pin_${comp.id}`,
            severity: 'warning',
            category: 'unconnected_pin',
            title: `Unconnected Terminal(s) on ${comp.name}`,
            message: `${comp.name} is partially wired, leaving required pin(s) [${missingLabels.join(', ')}] disconnected.`,
            suggestedFix: `Complete wiring for ${missingLabels.join(', ')} on ${comp.name}.`,
            componentId: comp.id
          })
        } else if (wiredCount === 0 && hasWiring) {
          issues.push({
            id: `unconnected_pin_all_${comp.id}`,
            severity: 'info',
            category: 'unconnected_pin',
            title: `${comp.name} Not Wired to Circuit`,
            message: `${comp.name} is placed in the workspace but none of its terminals are connected to the breadboard or controller.`,
            suggestedFix: `Route jumper wires to connect ${comp.name} into your circuit.`,
            componentId: comp.id
          })
        }
      }
    }

    // Report true floating nodes from MNA (wired components isolated from GND reference)
    for (const comp of this.components) {
      if (comp.type === 'resistor' || comp.type === 'ldr') continue
      const terms = getComponentTerminals(comp)
      const hasFloatingWiredTerm = terms.some((t) => {
        const tid = `comp:${comp.id}:${t.name}`
        return this.isTerminalWired(tid, nets) && mna.floatingTerminals.has(tid)
      })
      const alreadyReportedMissingGnd = issues.some(
        (i) => i.componentId === comp.id && i.category === 'missing_ground'
      )
      if (hasFloatingWiredTerm && !alreadyReportedMissingGnd) {
        issues.push({
          id: `floating_node_${comp.id}`,
          severity: 'warning',
          category: 'floating_node',
          title: `Floating Circuit Subgraph at ${comp.name}`,
          message: `${comp.name} is wired to components or breadboard strips with no electrical reference path back to system Ground (GND).`,
          suggestedFix: 'Verify your circuit forms a closed DC loop back to board GND.',
          componentId: comp.id
        })
      }
    }

    return issues
  }
}

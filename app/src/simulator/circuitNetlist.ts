/**
 * CircuitNetlistEngine — Electrical Connectivity & Netlist Solver
 * Phase 2 (v0.5) Virtual Breadboard & Circuit Wiring
 *
 * Provides:
 * 1. Breadboard internal continuity model (30 rows x 10 cols, dual power rails).
 * 2. Arduino Uno R3 header socket mapping and internal ground planes.
 * 3. Component terminal pinout declarations.
 * 4. Graph-based Connected Component / Netlist Solver.
 * 5. Automatic Pin Mapping: dynamically binds physical wiring to virtual component configs.
 * 6. Electrical Validation: Short-circuit detection, reverse polarity, missing resistors, floating pins.
 * 7. Live Voltage State: Identifies energized nets during simulation execution.
 */

import type {
  CircuitWire,
  VirtualComponentConfig,
  ElectricalNet,
  CircuitValidationIssue
} from './types'
import type { VirtualBoard } from './virtualBoard'

// ---------------------------------------------------------------------------
// Standard Breadboard Physical Continuity Model (Half-Size 400 Tie-Points)
// ---------------------------------------------------------------------------

export const BREADBOARD_ROWS = 30
export const BREADBOARD_COLS_TOP = ['a', 'b', 'c', 'd', 'e'] as const
export const BREADBOARD_COLS_BOTTOM = ['f', 'g', 'h', 'i', 'j'] as const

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

  // 2. Power Rails (every 5 holes or continuous bus)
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
    case 'button':
      return [
        { name: 't1a', label: '1A', role: 'signal', description: 'Terminal 1A' },
        { name: 't1b', label: '1B', role: 'signal', description: 'Terminal 1B (connected to 1A)' },
        { name: 't2a', label: '2A', role: 'signal', description: 'Terminal 2A' },
        { name: 't2b', label: '2B', role: 'signal', description: 'Terminal 2B (connected to 2A)' }
      ]
    case 'potentiometer':
      return [
        { name: 'vcc', label: 'VCC', role: 'power', description: 'Terminal 1 (5V)' },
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
        { name: 'common', label: comp.commonAnode ? 'VCC' : 'GND', role: comp.commonAnode ? 'power' : 'ground', description: comp.commonAnode ? 'Common Anode (+5V)' : 'Common Cathode (GND)' },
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
      return [
        { name: 'pin', label: 'SIG', role: 'signal', description: 'Main Signal Pin' }
      ]
  }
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

  // -------------------------------------------------------------------------
  // Graph Solver: Partition all terminals into disjoint Electrical Nets
  // -------------------------------------------------------------------------

  public resolveNets(board?: VirtualBoard): ElectricalNet[] {
    // Build adjacency graph of electrical connections
    const adj: Map<string, Set<string>> = new Map()

    const addEdge = (u: string, v: string): void => {
      if (!adj.has(u)) adj.set(u, new Set())
      if (!adj.has(v)) adj.set(v, new Set())
      adj.get(u)!.add(v)
      adj.get(v)!.add(u)
    }

    // 1. Internal Breadboard Continuity
    const bbEdges = getBreadboardInternalEdges()
    for (const [u, v] of bbEdges) {
      addEdge(u, v)
    }

    // 2. Internal Board Ground Continuity
    const boardEdges = getBoardInternalEdges()
    for (const [u, v] of boardEdges) {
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
        if (node === 'board:5V' || node.includes('top_+') || node.includes('bottom_+')) {
          if (node === 'board:5V') isVcc5V = true
        }
        if (node === 'board:3.3V') isVcc3V3 = true
        if (node.startsWith('board:GND') || node === 'board:GND') isGnd = true

        // Check for Digital pins (0 - 13) or Analog pins (A0 - A5)
        if (node.startsWith('board:')) {
          const rawPin = node.replace('board:', '')
          if (/^([0-9]|1[0-3]|A[0-5])$/.test(rawPin)) {
            mcuPin = rawPin
          }
        }
      }

      let netType: ElectricalNet['type'] = 'FLOATING'
      if (isVcc5V) netType = 'VCC_5V'
      else if (isVcc3V3) netType = 'VCC_3V3'
      else if (isGnd) netType = 'GND'
      else if (mcuPin) {
        netType = mcuPin.startsWith('A') ? 'ANALOG' : 'GPIO'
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
            voltage = pinObj.pwmValue > 0 ? Number(((pinObj.pwmValue / 255) * 5.0).toFixed(2)) : 5.0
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
            } else if (t2Net?.type === 'VCC_5V') {
              updated.pullMode = 'pulldown'
              updated.activeLow = false
            }
          } else if (t2Net?.mcuPin) {
            updated.pin = t2Net.mcuPin
            if (t1Net?.type === 'GND') {
              updated.pullMode = 'pullup'
              updated.activeLow = true
            } else if (t1Net?.type === 'VCC_5V') {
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
  // Electrical Validation Rules
  // -------------------------------------------------------------------------

  public validateCircuit(): CircuitValidationIssue[] {
    const issues: CircuitValidationIssue[] = []
    const nets = this.resolveNets()

    // 1. Short Circuit Detection: Net contains both VCC (5V/3.3V) and GND
    for (const net of nets) {
      const has5V = net.terminals.has('board:5V')
      const has3V3 = net.terminals.has('board:3.3V')
      const hasGnd = Array.from(net.terminals).some((t) => t.startsWith('board:GND'))

      if ((has5V || has3V3) && hasGnd) {
        issues.push({
          id: `short_circuit_${net.id}`,
          severity: 'error',
          title: 'Direct Short Circuit Detected',
          message: `Fatal circuit fault: Power rail (${has5V ? '5V' : '3.3V'}) is connected directly to Ground without any load. In a physical circuit, this would cause excessive current, thermal runaway, or power supply shutdown.`,
          terminals: Array.from(net.terminals)
        })
      }
    }

    // 2. Component-level Electrical Checks
    for (const comp of this.components) {
      if (comp.type === 'led') {
        const anodeNet = this.getNetForTerminal(`comp:${comp.id}:anode`, nets)
        const cathodeNet = this.getNetForTerminal(`comp:${comp.id}:cathode`, nets)

        if (anodeNet && cathodeNet) {
          // Check Reverse Polarity (Anode connected to GND, Cathode connected to VCC or Signal)
          if (anodeNet.type === 'GND' && (cathodeNet.type === 'VCC_5V' || cathodeNet.type === 'GPIO')) {
            issues.push({
              id: `led_reverse_${comp.id}`,
              severity: 'warning',
              title: 'LED Reverse Polarity',
              message: `${comp.name} is connected backwards (Anode is connected to Ground, Cathode to positive voltage). Diodes block reverse current and will not light up.`,
              componentId: comp.id
            })
          }

          // Check Missing Series Resistor if connected directly across 5V and GND
          if (anodeNet.type === 'VCC_5V' && cathodeNet.type === 'GND') {
            const hasResistor = Array.from(this.seriesResistors.values()).some(
              (r) => anodeNet.terminals.has(r.lead1) || cathodeNet.terminals.has(r.lead2)
            )
            if (!hasResistor) {
              issues.push({
                id: `led_no_resistor_${comp.id}`,
                severity: 'warning',
                title: 'Missing Current-Limiting Resistor',
                message: `${comp.name} is connected directly across 5V and GND without a series resistor. In physical hardware, forward current will exceed max ratings (~20mA) and burn out the LED.`,
                componentId: comp.id
              })
            }
          }
        }
      }

      // Check missing Ground on active sensors
      if (comp.type === 'ultrasonic' || comp.type === 'pir' || comp.type === 'servo') {
        const gndNet = this.getNetForTerminal(`comp:${comp.id}:gnd`, nets)
        const vccNet = this.getNetForTerminal(`comp:${comp.id}:vcc`, nets)
        if (vccNet && (!gndNet || gndNet.type !== 'GND')) {
          issues.push({
            id: `missing_gnd_${comp.id}`,
            severity: 'warning',
            title: 'Missing Circuit Ground',
            message: `${comp.name} power pin is connected but Ground is ungrounded or floating. Peripherals require a common ground reference to function.`,
            componentId: comp.id
          })
        }
      }
    }

    return issues
  }
}

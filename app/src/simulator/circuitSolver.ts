/**
 * CircuitSolver — Modified Nodal Analysis (MNA) DC Electrical Solver
 * Phase 3: Circuit Intelligence & Electrical Validation (v0.6)
 *
 * Implements a genuine DC operating-point solver using Modified Nodal Analysis (MNA)
 * with Gaussian elimination + partial pivoting, SPICE-style GMIN convergence shunts,
 * and iterative piecewise-linear diode convergence for LEDs/RGB LEDs.
 *
 * Supports:
 * - Ideal wires & breadboard strip contraction into electrical supernodes
 * - Board voltage rails (5V, 3.3V) with small realistic ESR (0.05 Ohm)
 * - MCU GPIO CMOS output drivers (25 Ohm impedance), INPUT_PULLUP (35 kOhm), INPUT (High-Z)
 * - Passive Resistors (1 Ohm - 10 MOhm)
 * - Potentiometers (dual-branch 10 kOhm divider tracking wiper ratio)
 * - LDR Photoresistors (lux-dependent GL5528 resistance)
 * - Push Buttons (open 100 MOhm / closed 0.1 Ohm dynamic state)
 * - LEDs & RGB LEDs (piecewise-linear forward voltage drop Vf + dynamic resistance Rd)
 * - Active/Passive Buzzers & Relay Coils
 * - Floating node detection (connected components lacking a DC path to GND)
 */

import type {
  CircuitWire,
  VirtualComponentConfig,
  VirtualButtonConfig,
  VirtualPotentiometerConfig,
  VirtualLdrConfig,
  VirtualLedConfig,
  VirtualRgbLedConfig,
  VirtualResistorConfig,
  VirtualBuzzerConfig,
  VirtualRelayConfig,
  MnaSolveResult,
  SolvedComponentCurrent,
  SolvedNodeVoltage
} from './types'
import type { VirtualBoard } from './virtualBoard'

export interface MnaComponentStateProvider {
  isButtonPressed?: (id: string) => boolean
  getPotentiometerValue?: (id: string) => number
  getLdrLux?: (id: string) => number
  getResistorOhms?: (id: string) => number
}

interface BranchElement {
  id: string
  componentId?: string
  kind: 'resistor' | 'vsource' | 'led'
  tA: string
  tB: string
  resistanceOhms?: number
  voltage?: number
  forwardVoltage?: number
  forwardResistance?: number
}

/**
 * Solves dense linear system A * x = b using Gaussian elimination with partial pivoting.
 * Returns null if system is numerically singular.
 */
export function solveLinearSystem(A: number[][], b: number[]): number[] | null {
  const n = b.length
  if (n === 0) return []

  // Build augmented matrix
  const M: number[][] = Array.from({ length: n }, (_, i) => [...A[i], b[i]])

  for (let col = 0; col < n; col++) {
    // Partial pivot selection
    let maxRow = col
    let maxVal = Math.abs(M[col][col])
    for (let row = col + 1; row < n; row++) {
      const val = Math.abs(M[row][col])
      if (val > maxVal) {
        maxVal = val
        maxRow = row
      }
    }

    if (maxVal < 1e-12) {
      return null
    }

    if (maxRow !== col) {
      const tmp = M[col]
      M[col] = M[maxRow]
      M[maxRow] = tmp
    }

    const pivot = M[col][col]
    for (let row = col + 1; row < n; row++) {
      const factor = M[row][col] / pivot
      if (factor === 0) continue
      for (let k = col; k <= n; k++) {
        M[row][k] -= factor * M[col][k]
      }
    }
  }

  // Back substitution
  const x = new Array<number>(n).fill(0)
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i][n]
    for (let j = i + 1; j < n; j++) {
      sum -= M[i][j] * x[j]
    }
    x[i] = sum / M[i][i]
  }

  return x
}

/**
 * Computes realistic LED forward voltage based on diode color.
 */
export function getLedForwardVoltage(color?: string): number {
  const c = (color || '').toLowerCase()
  if (c.includes('3b82f6') || c.includes('blue') || c.includes('white') || c.includes('fff')) {
    return 3.0 // Blue/White GaN LEDs ~3.0V
  }
  if (c.includes('22c55e') || c.includes('green')) {
    return 2.2 // Green LEDs ~2.2V
  }
  if (c.includes('eab308') || c.includes('f59e0b') || c.includes('yellow') || c.includes('amber')) {
    return 2.0
  }
  return 2.0 // Standard Red LEDs ~2.0V
}

/**
 * Evaluates DC steady-state node voltages and component currents using Modified Nodal Analysis.
 */
export function solveCircuitMna(params: {
  idealEdges: [string, string][]
  wires: readonly CircuitWire[]
  components: readonly VirtualComponentConfig[]
  board?: VirtualBoard
  stateProvider?: MnaComponentStateProvider
  seriesResistors?: Map<string, { lead1: string; lead2: string; ohms: number }>
}): MnaSolveResult {
  const { idealEdges, wires, components, board, stateProvider, seriesResistors } = params
  const boardVoltage = board?.capabilities.voltage ?? 5.0

  // -------------------------------------------------------------------------
  // Step 1: Collect all terminals and contract ideal zero-ohm conductors
  // -------------------------------------------------------------------------
  const idealAdj = new Map<string, Set<string>>()
  const ensureTerm = (t: string): void => {
    if (!idealAdj.has(t)) idealAdj.set(t, new Set())
  }
  const addIdealEdge = (u: string, v: string): void => {
    ensureTerm(u)
    ensureTerm(v)
    idealAdj.get(u)!.add(v)
    idealAdj.get(v)!.add(u)
  }

  for (const [u, v] of idealEdges) addIdealEdge(u, v)
  for (const w of wires) addIdealEdge(w.fromTerminal, w.toTerminal)

  // Button internal terminal shorts (t1a-t1b, t2a-t2b)
  for (const comp of components) {
    if (comp.type === 'button') {
      addIdealEdge(`comp:${comp.id}:t1a`, `comp:${comp.id}:t1b`)
      addIdealEdge(`comp:${comp.id}:t2a`, `comp:${comp.id}:t2b`)
    }
  }

  // Known reference & board nodes
  ensureTerm('board:GND_REF')
  addIdealEdge('board:GND_REF', 'board:GND_1')
  addIdealEdge('board:GND_REF', 'board:GND_2')
  addIdealEdge('board:GND_REF', 'board:GND_3')
  addIdealEdge('board:GND_REF', 'board:GND')
  ensureTerm('board:5V')
  ensureTerm('board:3.3V')

  // Assign supernode IDs via BFS over ideal edges (GND supernode is always nodeId = 0)
  const termToSupernode = new Map<string, number>()
  const supernodeTerms = new Map<number, string[]>()

  const buildSupernode = (start: string, id: number): void => {
    const queue = [start]
    termToSupernode.set(start, id)
    const list: string[] = []
    while (queue.length > 0) {
      const curr = queue.shift()!
      list.push(curr)
      const neighbors = idealAdj.get(curr)
      if (neighbors) {
        for (const nb of neighbors) {
          if (!termToSupernode.has(nb)) {
            termToSupernode.set(nb, id)
            queue.push(nb)
          }
        }
      }
    }
    supernodeTerms.set(id, list)
  }

  // Ground supernode = 0
  buildSupernode('board:GND_REF', 0)

  let nextNodeId = 1
  for (const term of idealAdj.keys()) {
    if (!termToSupernode.has(term)) {
      buildSupernode(term, nextNodeId++)
    }
  }

  // -------------------------------------------------------------------------
  // Step 2: Gather Non-Ideal Circuit Elements (Resistors, Sources, LEDs)
  // -------------------------------------------------------------------------
  const branches: BranchElement[] = []

  // Ensure helper for component terminals (adds new supernode if not yet referenced)
  const ensureSupernode = (t: string): number => {
    const existing = termToSupernode.get(t)
    if (existing !== undefined) return existing
    const id = nextNodeId++
    termToSupernode.set(t, id)
    supernodeTerms.set(id, [t])
    return id
  }

  // Board power supply rails relative to GND (small ESR = 0.05 Ohm prevents singularities)
  branches.push({
    id: 'src_5V',
    kind: 'vsource',
    tA: 'board:5V',
    tB: 'board:GND_REF',
    voltage: 5.0,
    resistanceOhms: 0.05
  })
  branches.push({
    id: 'src_3V3',
    kind: 'vsource',
    tA: 'board:3.3V',
    tB: 'board:GND_REF',
    voltage: 3.3,
    resistanceOhms: 0.05
  })

  // MCU GPIO drivers (only for pins present in wiring/supernodes to keep MNA compact)
  if (board) {
    for (const pin of board.getAllPins()) {
      const boardTerm = `board:${pin.id}`
      const nodeIdx = termToSupernode.get(boardTerm)
      // Check if pin is wired to anything beyond itself
      const hasConnection = nodeIdx !== undefined && (supernodeTerms.get(nodeIdx)?.length ?? 0) > 1
      if (!hasConnection) continue

      if (pin.mode === 'OUTPUT') {
        const targetV =
          pin.pwmValue > 0
            ? (pin.pwmValue / 255) * boardVoltage
            : pin.digitalValue === 1
              ? boardVoltage
              : 0
        branches.push({
          id: `mcu_out_${pin.id}`,
          kind: 'vsource',
          tA: boardTerm,
          tB: 'board:GND_REF',
          voltage: targetV,
          resistanceOhms: 25 // ~25 Ohm CMOS GPIO driver impedance
        })
      } else if (pin.mode === 'INPUT_PULLUP' && pin.hasInternalPullup !== false) {
        // Weak internal 35 kOhm pull-up to board VCC
        const vccRail = boardVoltage <= 3.5 ? 'board:3.3V' : 'board:5V'
        branches.push({
          id: `mcu_pullup_${pin.id}`,
          kind: 'resistor',
          tA: boardTerm,
          tB: vccRail,
          resistanceOhms: 35000
        })
      }
    }
  }

  // Explicit helper series resistors from Netlist engine
  if (seriesResistors) {
    for (const [id, r] of seriesResistors.entries()) {
      ensureSupernode(r.lead1)
      ensureSupernode(r.lead2)
      branches.push({
        id: `series_r_${id}`,
        kind: 'resistor',
        tA: r.lead1,
        tB: r.lead2,
        resistanceOhms: Math.max(1, r.ohms)
      })
    }
  }

  // Virtual Components
  for (const comp of components) {
    switch (comp.type) {
      case 'resistor': {
        const res = comp as VirtualResistorConfig
        const t1 = `comp:${comp.id}:t1`
        const t2 = `comp:${comp.id}:t2`
        ensureSupernode(t1)
        ensureSupernode(t2)
        const ohms = stateProvider?.getResistorOhms?.(comp.id) ?? res.resistanceOhms ?? 220
        branches.push({
          id: `res_${comp.id}`,
          componentId: comp.id,
          kind: 'resistor',
          tA: t1,
          tB: t2,
          resistanceOhms: Math.max(1, ohms)
        })
        break
      }

      case 'led': {
        const led = comp as VirtualLedConfig
        const anode = `comp:${comp.id}:anode`
        const cathode = `comp:${comp.id}:cathode`
        ensureSupernode(anode)
        ensureSupernode(cathode)
        branches.push({
          id: `led_${comp.id}`,
          componentId: comp.id,
          kind: 'led',
          tA: anode,
          tB: cathode,
          forwardVoltage: getLedForwardVoltage(led.color),
          forwardResistance: 15
        })
        break
      }

      case 'rgb_led': {
        const rgb = comp as VirtualRgbLedConfig
        const common = `comp:${comp.id}:common`
        const channels: { name: string; color: string }[] = [
          { name: 'r', color: '#ef4444' },
          { name: 'g', color: '#22c55e' },
          { name: 'b', color: '#3b82f6' }
        ]
        for (const ch of channels) {
          const chTerm = `comp:${comp.id}:${ch.name}`
          ensureSupernode(chTerm)
          ensureSupernode(common)
          branches.push({
            id: `rgb_${comp.id}_${ch.name}`,
            componentId: comp.id,
            kind: 'led',
            tA: rgb.commonAnode ? common : chTerm,
            tB: rgb.commonAnode ? chTerm : common,
            forwardVoltage: getLedForwardVoltage(ch.color),
            forwardResistance: 15
          })
        }
        break
      }

      case 'button': {
        const btn = comp as VirtualButtonConfig
        const t1 = `comp:${comp.id}:t1a`
        const t2 = `comp:${comp.id}:t2a`
        ensureSupernode(t1)
        ensureSupernode(t2)
        const isPressed = stateProvider?.isButtonPressed?.(comp.id) ?? false
        branches.push({
          id: `btn_${comp.id}`,
          componentId: comp.id,
          kind: 'resistor',
          tA: t1,
          tB: t2,
          resistanceOhms: isPressed ? 0.1 : 1e8 // 0.1 Ohm closed vs 100 MOhm open
        })
        void btn
        break
      }

      case 'potentiometer': {
        const pot = comp as VirtualPotentiometerConfig
        const vcc = `comp:${comp.id}:vcc`
        const sig = `comp:${comp.id}:sig`
        const gnd = `comp:${comp.id}:gnd`
        ensureSupernode(vcc)
        ensureSupernode(sig)
        ensureSupernode(gnd)

        const raw = stateProvider?.getPotentiometerValue?.(comp.id) ?? pot.currentValue ?? 512
        const alpha = Math.max(0, Math.min(1, raw / 1023))
        const totalR = 10000 // Standard 10 kOhm rotary pot
        const rTop = Math.max(0.01, (1 - alpha) * totalR)
        const rBottom = Math.max(0.01, alpha * totalR)

        branches.push({
          id: `pot_top_${comp.id}`,
          componentId: comp.id,
          kind: 'resistor',
          tA: vcc,
          tB: sig,
          resistanceOhms: rTop
        })
        branches.push({
          id: `pot_bot_${comp.id}`,
          componentId: comp.id,
          kind: 'resistor',
          tA: sig,
          tB: gnd,
          resistanceOhms: rBottom
        })
        break
      }

      case 'ldr': {
        const ldr = comp as VirtualLdrConfig
        const l1 = `comp:${comp.id}:lead1`
        const l2 = `comp:${comp.id}:lead2`
        ensureSupernode(l1)
        ensureSupernode(l2)
        const lux = stateProvider?.getLdrLux?.(comp.id) ?? ldr.lux ?? 300
        const rLdr = lux <= 0 ? 1_000_000 : Math.min(1_000_000, Math.max(100, 10000 * Math.pow(600 / lux, 0.75)))
        branches.push({
          id: `ldr_${comp.id}`,
          componentId: comp.id,
          kind: 'resistor',
          tA: l1,
          tB: l2,
          resistanceOhms: rLdr
        })
        break
      }

      case 'buzzer': {
        const bz = comp as VirtualBuzzerConfig
        const pos = `comp:${comp.id}:pos`
        const neg = `comp:${comp.id}:neg`
        ensureSupernode(pos)
        ensureSupernode(neg)
        // Piezo ~1 kOhm AC-equivalent / active buzzer coil ~180 Ohm
        branches.push({
          id: `bz_${comp.id}`,
          componentId: comp.id,
          kind: 'resistor',
          tA: pos,
          tB: neg,
          resistanceOhms: bz.mode === 'active' ? 180 : 1000
        })
        break
      }

      case 'relay': {
        const relay = comp as VirtualRelayConfig
        const vcc = `comp:${comp.id}:vcc`
        const gnd = `comp:${comp.id}:gnd`
        ensureSupernode(vcc)
        ensureSupernode(gnd)
        // Standard 5V Songle relay coil ~70 Ohm (~71 mA coil draw)
        branches.push({
          id: `relay_coil_${comp.id}`,
          componentId: comp.id,
          kind: 'resistor',
          tA: vcc,
          tB: gnd,
          resistanceOhms: 70
        })
        void relay
        break
      }
    }
  }

  // -------------------------------------------------------------------------
  // Step 3: Connectivity Reachability to Ground (Detect Floating Subcircuits)
  // -------------------------------------------------------------------------
  const branchAdj = new Map<number, Set<number>>()
  for (const br of branches) {
    const nA = termToSupernode.get(br.tA)
    const nB = termToSupernode.get(br.tB)
    if (nA === undefined || nB === undefined) continue
    if (!branchAdj.has(nA)) branchAdj.set(nA, new Set())
    if (!branchAdj.has(nB)) branchAdj.set(nB, new Set())
    branchAdj.get(nA)!.add(nB)
    branchAdj.get(nB)!.add(nA)
  }

  const groundedNodes = new Set<number>([0])
  const reachQueue = [0]
  while (reachQueue.length > 0) {
    const curr = reachQueue.shift()!
    const neighbors = branchAdj.get(curr)
    if (neighbors) {
      for (const nb of neighbors) {
        if (!groundedNodes.has(nb)) {
          groundedNodes.add(nb)
          reachQueue.push(nb)
        }
      }
    }
  }

  const floatingTerminals = new Set<string>()
  for (const [nodeId, terms] of supernodeTerms.entries()) {
    if (!groundedNodes.has(nodeId)) {
      for (const t of terms) floatingTerminals.add(t)
    }
  }

  // -------------------------------------------------------------------------
  // Step 4: Iterative Piecewise-Linear MNA Matrix Solve
  // -------------------------------------------------------------------------
  // Unknown vector: [ V_1 .. V_{N-1}, I_{vs_0} .. I_{vs_{M-1}} ]
  const numNodes = nextNodeId // includes node 0 (ground)
  const nonGroundNodes = numNodes - 1
  const ledBranches = branches.filter((b) => b.kind === 'led')
  const ledConducting = new Map<string, boolean>()
  for (const lb of ledBranches) {
    ledConducting.set(lb.id, false)
  }

  let converged = false
  let iterations = 0
  let finalVoltages = new Array<number>(numNodes).fill(0)
  const vSources = branches.filter((b) => b.kind === 'vsource')

  const maxIterations = 12
  for (let iter = 0; iter < maxIterations; iter++) {
    iterations = iter + 1

    // Conducting LEDs act as (Vf source in series with Rd) -> requires an extra current variable
    const activeLedSources = ledBranches.filter((b) => ledConducting.get(b.id) === true)
    const totalVSources = vSources.length + activeLedSources.length
    const dim = nonGroundNodes + totalVSources

    const A: number[][] = Array.from({ length: dim }, () => new Array<number>(dim).fill(0))
    const z: number[] = new Array<number>(dim).fill(0)

    // SPICE GMIN shunt to GND (1e-9 S = 1 GOhm) keeps isolated floating subcircuits nonsingular
    for (let i = 0; i < nonGroundNodes; i++) {
      A[i][i] += 1e-9
    }

    const stampConductance = (nA: number, nB: number, g: number): void => {
      if (nA > 0) A[nA - 1][nA - 1] += g
      if (nB > 0) A[nB - 1][nB - 1] += g
      if (nA > 0 && nB > 0) {
        A[nA - 1][nB - 1] -= g
        A[nB - 1][nA - 1] -= g
      }
    }

    const stampVoltageSource = (
      vsIdx: number,
      nPos: number,
      nNeg: number,
      voltage: number,
      esrOhms: number
    ): void => {
      const rowCol = nonGroundNodes + vsIdx
      if (nPos > 0) {
        A[nPos - 1][rowCol] += 1
        A[rowCol][nPos - 1] += 1
      }
      if (nNeg > 0) {
        A[nNeg - 1][rowCol] -= 1
        A[rowCol][nNeg - 1] -= 1
      }
      // Realistic small internal ESR prevents singular matrix during short circuits:
      // V_pos - V_neg - R_esr * I = E
      A[rowCol][rowCol] -= esrOhms
      z[rowCol] = voltage
    }

    // Stamp linear resistors
    for (const br of branches) {
      if (br.kind !== 'resistor') continue
      const nA = termToSupernode.get(br.tA) ?? 0
      const nB = termToSupernode.get(br.tB) ?? 0
      const r = Math.max(0.01, br.resistanceOhms ?? 1000)
      stampConductance(nA, nB, 1 / r)
    }

    // Stamp voltage sources
    vSources.forEach((vs, idx) => {
      const nA = termToSupernode.get(vs.tA) ?? 0
      const nB = termToSupernode.get(vs.tB) ?? 0
      stampVoltageSource(idx, nA, nB, vs.voltage ?? 0, vs.resistanceOhms ?? 0.05)
    })

    // Stamp LEDs (either forward-biased Vf + Rd or reverse leakage 10 MOhm)
    let activeLedIdx = 0
    for (const lb of ledBranches) {
      const nA = termToSupernode.get(lb.tA) ?? 0
      const nB = termToSupernode.get(lb.tB) ?? 0
      if (ledConducting.get(lb.id)) {
        const vsIdx = vSources.length + activeLedIdx++
        stampVoltageSource(vsIdx, nA, nB, lb.forwardVoltage ?? 2.0, lb.forwardResistance ?? 15)
      } else {
        stampConductance(nA, nB, 1e-7) // 10 MOhm cutoff/reverse leakage
      }
    }

    const sol = solveLinearSystem(A, z)
    if (!sol) {
      break
    }

    finalVoltages = [0, ...sol.slice(0, nonGroundNodes)]

    // Check if any LED state needs to flip (Cutoff <-> Forward Conducting)
    let flipped = false
    let curLedSourceIdx = 0
    for (const lb of ledBranches) {
      const nA = termToSupernode.get(lb.tA) ?? 0
      const nB = termToSupernode.get(lb.tB) ?? 0
      const vDrop = finalVoltages[nA] - finalVoltages[nB]
      const vf = lb.forwardVoltage ?? 2.0
      const wasConducting = ledConducting.get(lb.id) === true

      if (!wasConducting && vDrop > vf + 0.01) {
        ledConducting.set(lb.id, true)
        flipped = true
      } else if (wasConducting) {
        const iLed = sol[nonGroundNodes + vSources.length + curLedSourceIdx]
        curLedSourceIdx++
        // If current flows backwards (I <= 0), turn LED off
        if (iLed <= 1e-6) {
          ledConducting.set(lb.id, false)
          flipped = true
        }
      }
    }

    if (!flipped) {
      converged = true
      break
    }
  }

  // -------------------------------------------------------------------------
  // Step 5: Assemble Solved Results & Detect Short-Circuit / Overcurrent
  // -------------------------------------------------------------------------
  const terminalVoltages = new Map<string, number>()
  const nodes: SolvedNodeVoltage[] = []

  for (const [nodeId, terms] of supernodeTerms.entries()) {
    const v = Number((finalVoltages[nodeId] ?? 0).toFixed(4))
    const isFloating = !groundedNodes.has(nodeId)
    nodes.push({
      nodeId,
      voltage: isFloating ? 0 : v,
      isFloating,
      terminals: terms
    })
    for (const t of terms) {
      terminalVoltages.set(t, isFloating ? 0 : v)
    }
  }

  // Check source short circuit currents (> 2.0A on 5V / 3.3V rail)
  let hasShortCircuit = false
  for (const vs of vSources) {
    if (vs.id === 'src_5V' || vs.id === 'src_3V3') {
      const nA = termToSupernode.get(vs.tA) ?? 0
      const nB = termToSupernode.get(vs.tB) ?? 0
      const vMeasured = finalVoltages[nA] - finalVoltages[nB]
      const iSource = ((vs.voltage ?? 0) - vMeasured) / (vs.resistanceOhms ?? 0.05)
      if (Math.abs(iSource) > 2.0) {
        hasShortCircuit = true
      }
    }
  }

  const componentCurrents = new Map<string, SolvedComponentCurrent>()
  for (const br of branches) {
    if (!br.componentId) continue
    const nA = termToSupernode.get(br.tA) ?? 0
    const nB = termToSupernode.get(br.tB) ?? 0
    const vDrop = finalVoltages[nA] - finalVoltages[nB]

    let currentAmps = 0
    let isOvercurrent = false
    let isReverseBiased = false

    if (br.kind === 'resistor') {
      const r = Math.max(0.01, br.resistanceOhms ?? 1000)
      currentAmps = vDrop / r
    } else if (br.kind === 'led') {
      const vf = br.forwardVoltage ?? 2.0
      const rd = br.forwardResistance ?? 15
      if (ledConducting.get(br.id)) {
        currentAmps = Math.max(0, (vDrop - vf) / rd)
        // Typical 5mm LED max continuous current rating is 20mA (25mA safety threshold)
        if (currentAmps * 1000 > 25) {
          isOvercurrent = true
        }
      } else {
        currentAmps = vDrop * 1e-7
        if (vDrop < -0.5) {
          isReverseBiased = true
        }
      }
    }

    const currentMa = Number((currentAmps * 1000).toFixed(2))
    const powerWatts = Number(Math.abs(vDrop * currentAmps).toFixed(4))

    // Aggregate per componentId (for multi-branch components like potentiometer or RGB LED)
    const prev = componentCurrents.get(br.componentId)
    if (prev) {
      componentCurrents.set(br.componentId, {
        componentId: br.componentId,
        currentAmps: Math.max(Math.abs(prev.currentAmps), Math.abs(currentAmps)),
        currentMa: Math.max(Math.abs(prev.currentMa), Math.abs(currentMa)),
        voltageDrop: Math.max(Math.abs(prev.voltageDrop), Math.abs(Number(vDrop.toFixed(3)))),
        powerWatts: Number((prev.powerWatts + powerWatts).toFixed(4)),
        isOvercurrent: prev.isOvercurrent || isOvercurrent,
        isReverseBiased: prev.isReverseBiased || isReverseBiased
      })
    } else {
      componentCurrents.set(br.componentId, {
        componentId: br.componentId,
        currentAmps: Number(currentAmps.toFixed(6)),
        currentMa,
        voltageDrop: Number(vDrop.toFixed(3)),
        powerWatts,
        isOvercurrent,
        isReverseBiased
      })
    }
  }

  return {
    converged,
    iterations,
    hasShortCircuit,
    terminalVoltages,
    floatingTerminals,
    componentCurrents,
    nodes
  }
}

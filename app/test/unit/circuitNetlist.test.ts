/**
 * Automated Test Suite — Phase 2 Virtual Circuit Builder & Netlist Engine (v0.5)
 *
 * Verifies:
 * - Breadboard physical continuity (terminal row groups A-E, F-J, and dual power rails).
 * - Center divider electrical isolation.
 * - Jumper wire graph connectivity and Netlist partitioning.
 * - Auto-Pin Mapping: physical wires automatically bind peripherals to Arduino MCU pins.
 * - Circuit Validation:
 *   - Fatal 5V-to-GND short circuit detection.
 *   - LED missing series resistor warning.
 *   - LED reverse polarity detection.
 *   - Unconnected peripheral grounds.
 * - Active Voltage & Signal Glow: identifies energized nets during simulation execution.
 */

import { describe, it, expect, beforeEach } from 'vitest'
import { CircuitNetlistEngine, VirtualBoard } from '../../src/simulator'
import type {
  VirtualComponentConfig,
  VirtualUltrasonicConfig
} from '../../src/simulator/types'

describe('Phase 2 Circuit Netlist & Virtual Breadboard (v0.5)', () => {
  let engine: CircuitNetlistEngine
  let board: VirtualBoard

  beforeEach(() => {
    board = new VirtualBoard('arduino_uno')
    engine = new CircuitNetlistEngine()
  })

  // -------------------------------------------------------------------------
  // 1. Breadboard Internal Continuity
  // -------------------------------------------------------------------------
  describe('Breadboard Internal Continuity', () => {
    it('connects holes a through e in the same row automatically', () => {
      const nets = engine.resolveNets()
      const netA = engine.getNetForTerminal('bb:10a', nets)
      const netC = engine.getNetForTerminal('bb:10c', nets)
      const netE = engine.getNetForTerminal('bb:10e', nets)

      expect(netA).toBeDefined()
      expect(netA?.id).toBe(netC?.id)
      expect(netA?.id).toBe(netE?.id)
      expect(netA?.terminals.has('bb:10b')).toBe(true)
      expect(netA?.terminals.has('bb:10d')).toBe(true)
    })

    it('isolates top row (a-e) from bottom row (f-j) across the center divider', () => {
      const nets = engine.resolveNets()
      const netTop = engine.getNetForTerminal('bb:10e', nets)
      const netBottom = engine.getNetForTerminal('bb:10f', nets)

      expect(netTop?.id).not.toBe(netBottom?.id)
      expect(netTop?.terminals.has('bb:10f')).toBe(false)
    })

    it('unites top and bottom rows when straddled with a jumper wire', () => {
      engine.addWire('bb:10e', 'bb:10f', '#3b82f6')
      const nets = engine.resolveNets()
      const netTop = engine.getNetForTerminal('bb:10a', nets)
      const netBottom = engine.getNetForTerminal('bb:10j', nets)

      expect(netTop?.id).toBe(netBottom?.id)
      expect(netTop?.terminals.has('bb:10j')).toBe(true)
    })

    it('maintains continuous electrical bus across power rails', () => {
      const nets = engine.resolveNets()
      const vccHole1 = engine.getNetForTerminal('bb:top_+_1', nets)
      const vccHole25 = engine.getNetForTerminal('bb:top_+_25', nets)
      const gndHole1 = engine.getNetForTerminal('bb:top_-_1', nets)

      // All holes on (+) rail are continuous
      expect(vccHole1?.id).toBe(vccHole25?.id)
      // (+) and (-) rails are isolated
      expect(vccHole1?.id).not.toBe(gndHole1?.id)
    })
  })

  // -------------------------------------------------------------------------
  // 2. Arduino Board Pin Header Terminals & Ground Plane
  // -------------------------------------------------------------------------
  describe('Arduino Board Terminals & Ground Plane', () => {
    it('unifies board GND pins into a shared ground net', () => {
      const nets = engine.resolveNets()
      const gnd1 = engine.getNetForTerminal('board:GND_1', nets)
      const gnd2 = engine.getNetForTerminal('board:GND_2', nets)

      expect(gnd1).toBeDefined()
      expect(gnd1?.type).toBe('GND')
      expect(gnd1?.id).toBe(gnd2?.id)
    })

    it('classifies 5V and 3.3V power nets correctly', () => {
      engine.addWire('board:5V', 'bb:top_+_1', '#ef4444')
      engine.addWire('board:3.3V', 'bb:bottom_+_1', '#f97316')

      const nets = engine.resolveNets()
      const topRail = engine.getNetForTerminal('bb:top_+_15', nets)
      const bottomRail = engine.getNetForTerminal('bb:bottom_+_15', nets)

      expect(topRail?.type).toBe('VCC_5V')
      expect(bottomRail?.type).toBe('VCC_3V3')
    })
  })

  // -------------------------------------------------------------------------
  // 3. Auto-Pin Mapping from Circuit Wiring
  // -------------------------------------------------------------------------
  describe('Auto-Pin Mapping', () => {
    it('automatically maps LED pin when wired to Arduino digital pin', () => {
      const ledComp: VirtualComponentConfig = {
        id: 'led_test',
        type: 'led',
        name: 'Status LED',
        pin: '2' // Initially arbitrary
      }
      engine.setComponents([ledComp])

      // Wire D13 -> bb:15a
      engine.addWire('board:13', 'bb:15a', '#3b82f6')
      // Plug LED anode into bb:15b (same row)
      engine.attachTerminal('led_test', 'anode', 'bb:15b')
      // Plug LED cathode into bb:16b
      engine.attachTerminal('led_test', 'cathode', 'bb:16b')
      // Wire bb:16c -> board:GND
      engine.addWire('bb:16c', 'board:GND_1', '#18181b')

      const updated = engine.autoMapComponentPins()
      expect(updated[0].pin).toBe('13')
    })

    it('automatically maps Potentiometer wiper to Arduino analog pin', () => {
      const potComp: VirtualComponentConfig = {
        id: 'pot_test',
        type: 'potentiometer',
        name: 'Dial',
        pin: 'A5' // Initially A5
      }
      engine.setComponents([potComp])

      // Wire A0 -> bb:20c
      engine.addWire('board:A0', 'bb:20c', '#eab308')
      // Potentiometer wiper in bb:20a
      engine.attachTerminal('pot_test', 'sig', 'bb:20a')

      const updated = engine.autoMapComponentPins()
      expect(updated[0].pin).toBe('A0')
    })

    it('automatically maps Ultrasonic trigger and echo pins', () => {
      const usComp: VirtualComponentConfig = {
        id: 'us_test',
        type: 'ultrasonic',
        name: 'Sonar',
        trigPin: '2',
        echoPin: '3'
      }
      engine.setComponents([usComp])

      // Direct wire from D9 to TRIG, D10 to ECHO
      engine.addWire('board:9', 'comp:us_test:trig', '#3b82f6')
      engine.addWire('board:10', 'comp:us_test:echo', '#22c55e')

      const updated = engine.autoMapComponentPins()
      expect((updated[0] as VirtualUltrasonicConfig).trigPin).toBe('9')
      expect((updated[0] as VirtualUltrasonicConfig).echoPin).toBe('10')
    })

    it('infers button pull-up vs pull-down logic from power/ground connections', () => {
      const btnComp: VirtualComponentConfig = {
        id: 'btn_test',
        type: 'button',
        name: 'Button',
        pin: '4'
      }
      engine.setComponents([btnComp])

      // Button T1 wired to Pin 2
      engine.addWire('board:2', 'comp:btn_test:t1a', '#3b82f6')
      // Button T2 wired to GND (Pull-up configuration, active-LOW)
      engine.addWire('comp:btn_test:t2a', 'board:GND_1', '#18181b')

      const updated = engine.autoMapComponentPins()
      expect(updated[0].pin).toBe('2')
      expect(updated[0].pullMode).toBe('pullup')
      expect(updated[0].activeLow).toBe(true)
    })
  })

  // -------------------------------------------------------------------------
  // 4. Circuit Validation & Safety Diagnostics
  // -------------------------------------------------------------------------
  describe('Circuit Validation & Diagnostics', () => {
    it('detects direct 5V to Ground short circuit fault', () => {
      // Direct jumper wire between 5V and GND
      engine.addWire('board:5V', 'board:GND_1', '#ef4444')

      const issues = engine.validateCircuit()
      expect(issues.length).toBeGreaterThan(0)
      const shortIssue = issues.find((i) => i.id.startsWith('short_circuit'))
      expect(shortIssue).toBeDefined()
      expect(shortIssue?.severity).toBe('error')
      expect(shortIssue?.title).toContain('Short Circuit')
    })

    it('warns when LED is wired directly across 5V and GND without a series resistor', () => {
      const ledComp: VirtualComponentConfig = {
        id: 'led_burn',
        type: 'led',
        name: 'Red LED',
        pin: '13'
      }
      engine.setComponents([ledComp])

      // Direct wire 5V -> Anode, Cathode -> GND
      engine.addWire('board:5V', 'comp:led_burn:anode', '#ef4444')
      engine.addWire('comp:led_burn:cathode', 'board:GND_1', '#18181b')

      const issues = engine.validateCircuit()
      const resistorIssue = issues.find((i) => i.id.startsWith('led_no_resistor'))
      expect(resistorIssue).toBeDefined()
      expect(resistorIssue?.severity).toBe('warning')
      expect(resistorIssue?.title).toContain('Missing Current-Limiting Resistor')
    })

    it('warns on LED reverse polarity (Anode to Ground, Cathode to Signal)', () => {
      const ledComp: VirtualComponentConfig = {
        id: 'led_rev',
        type: 'led',
        name: 'Green LED',
        pin: '13'
      }
      engine.setComponents([ledComp])

      // Anode to GND, Cathode to Pin 13
      engine.addWire('comp:led_rev:anode', 'board:GND_1', '#18181b')
      engine.addWire('comp:led_rev:cathode', 'board:13', '#3b82f6')

      const issues = engine.validateCircuit()
      const polarityIssue = issues.find((i) => i.id.startsWith('led_reverse'))
      expect(polarityIssue).toBeDefined()
      expect(polarityIssue?.severity).toBe('warning')
      expect(polarityIssue?.title).toContain('Reverse Polarity')
    })

    it('warns when sensor VCC is powered but Ground is omitted', () => {
      const pirComp: VirtualComponentConfig = {
        id: 'pir_float',
        type: 'pir',
        name: 'PIR Motion',
        pin: '2'
      }
      engine.setComponents([pirComp])

      // VCC wired to 5V, but GND left unconnected
      engine.addWire('board:5V', 'comp:pir_float:vcc', '#ef4444')

      const issues = engine.validateCircuit()
      const gndIssue = issues.find((i) => i.id.startsWith('missing_gnd'))
      expect(gndIssue).toBeDefined()
      expect(gndIssue?.severity).toBe('warning')
      expect(gndIssue?.title).toContain('Missing Circuit Ground')
    })
  })

  // -------------------------------------------------------------------------
  // 5. Live Voltage & Active Signal Evaluation
  // -------------------------------------------------------------------------
  describe('Live Voltage & Active Signal Evaluation', () => {
    it('identifies energized nets when MCU pin is driven HIGH during simulation', () => {
      // Wire D13 to bb:12a
      engine.addWire('board:13', 'bb:12a', '#3b82f6')

      // Initially LOW
      board.digitalWrite('13', 0)
      const netsLow = engine.resolveNets(board)
      const netLow = engine.getNetForTerminal('bb:12c', netsLow)
      expect(netLow?.isEnergized).toBe(false)
      expect(netLow?.voltage).toBe(0)

      // Drive D13 HIGH
      board.digitalWrite('13', 1)
      const netsHigh = engine.resolveNets(board)
      const netHigh = engine.getNetForTerminal('bb:12c', netsHigh)
      expect(netHigh?.isEnergized).toBe(true)
      expect(netHigh?.voltage).toBe(5.0)
    })
  })
})


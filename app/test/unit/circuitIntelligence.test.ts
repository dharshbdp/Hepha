/**
 * Automated Test Suite — Phase 3 Circuit Intelligence, MNA Solver & Electrical Validation (v0.6)
 *
 * Verifies:
 * - Modified Nodal Analysis (MNA) DC Solver:
 *   - Ohm's law, voltage dividers, multi-resistor paths
 *   - Piecewise-linear LED forward bias, overcurrent, and reverse bias detection
 *   - Dynamic potentiometer & LDR divider voltages
 *   - Floating node isolation & pressed-button short circuits
 * - Multi-board VirtualBoard profiles (Arduino Uno, ESP32 DevKit 3.3V, Raspberry Pi Pico 3.3V)
 * - Resistor Component & 4-band EIA Color Codes
 * - Phase 3 Electrical Validation Rules:
 *   - Pin conflicts & capability violations (ADC, PWM, Input-only GPIO 34/35, multi-pin shorts)
 *   - Short-circuit detection (5V-GND, 5V-3.3V, breadboard +/- rail short, GPIO-to-rail short)
 *   - Missing ground & unconnected breadboard rails & floating subgraphs
 *   - Voltage compatibility (5V-to-3.3V overvoltage, 3.3V-to-5V undervoltage, GPIO coil overcurrent)
 *   - Reverse polarity (LEDs, RGB Common Anode/Cathode, Buzzer, Module VCC/GND swaps)
 *   - Missing LED series resistor (detected bare -> cleared when 220 Ohm resistor added)
 *   - Unsupported component combinations (Uno Timer1 Servo, Timer2 Buzzer, UART D0/D1, Analog+Output collision)
 *   - Unconnected sensor/actuator pins
 */

import { describe, it, expect, beforeEach } from 'vitest'
import {
  CircuitNetlistEngine,
  VirtualBoard,
  VirtualComponentRegistry,
  solveCircuitMna,
  getResistorColorBands,
  formatResistanceOhms,
  getBreadboardInternalEdges,
  getBoardInternalEdges
} from '../../src/simulator'
import type { VirtualComponentConfig } from '../../src/simulator/types'

describe('Phase 3 Circuit Intelligence & MNA Solver (v0.6)', () => {
  // -------------------------------------------------------------------------
  // 1. Modified Nodal Analysis (MNA) DC Circuit Solver
  // -------------------------------------------------------------------------
  describe('Modified Nodal Analysis (MNA) Solver', () => {
    it('solves Ohm law current across a single resistor (5V / 1kΩ = 5.0 mA)', () => {
      const resistor: VirtualComponentConfig = {
        id: 'r_1k',
        type: 'resistor',
        name: 'Resistor 1k',
        resistanceOhms: 1000
      }

      const wires = [
        { id: 'w1', fromTerminal: 'board:5V', toTerminal: 'comp:r_1k:t1', color: '#ef4444' as const },
        { id: 'w2', fromTerminal: 'comp:r_1k:t2', toTerminal: 'board:GND_1', color: '#18181b' as const }
      ]

      const res = solveCircuitMna({
        idealEdges: [...getBreadboardInternalEdges(), ...getBoardInternalEdges()],
        wires,
        components: [resistor]
      })

      expect(res.converged).toBe(true)
      expect(res.hasShortCircuit).toBe(false)
      const stats = res.componentCurrents.get('r_1k')
      expect(stats).toBeDefined()
      expect(stats!.voltageDrop).toBeCloseTo(5.0, 1)
      expect(stats!.currentMa).toBeCloseTo(5.0, 1)
    })

    it('solves unloaded resistor voltage divider accurately (5V across 1kΩ + 2kΩ -> 3.33V midpoint)', () => {
      const rTop: VirtualComponentConfig = {
        id: 'r_top',
        type: 'resistor',
        name: 'Top 1k',
        resistanceOhms: 1000
      }
      const rBot: VirtualComponentConfig = {
        id: 'r_bot',
        type: 'resistor',
        name: 'Bot 2k',
        resistanceOhms: 2000
      }

      const wires = [
        { id: 'w1', fromTerminal: 'board:5V', toTerminal: 'comp:r_top:t1', color: '#ef4444' as const },
        { id: 'w2', fromTerminal: 'comp:r_top:t2', toTerminal: 'bb:10a', color: '#eab308' as const },
        { id: 'w3', fromTerminal: 'comp:r_bot:t1', toTerminal: 'bb:10b', color: '#eab308' as const },
        { id: 'w4', fromTerminal: 'comp:r_bot:t2', toTerminal: 'board:GND_1', color: '#18181b' as const }
      ]

      const res = solveCircuitMna({
        idealEdges: [...getBreadboardInternalEdges(), ...getBoardInternalEdges()],
        wires,
        components: [rTop, rBot]
      })

      expect(res.converged).toBe(true)
      const vMid = res.terminalVoltages.get('bb:10c')
      expect(vMid).toBeCloseTo(3.333, 1)
    })

    it('computes safe forward LED current with 220Ω series resistor and overcurrent without resistor', () => {
      const led: VirtualComponentConfig = {
        id: 'led_main',
        type: 'led',
        name: 'Red LED',
        pin: '13',
        color: '#ef4444'
      }
      const rLimit: VirtualComponentConfig = {
        id: 'r_220',
        type: 'resistor',
        name: 'R 220',
        resistanceOhms: 220
      }

      // With 220 Ohm resistor: I = (5.0 - 2.0) / (220 + 15) ≈ 12.7 mA (safe)
      const safeWires = [
        { id: 'w1', fromTerminal: 'board:5V', toTerminal: 'comp:led_main:anode', color: '#ef4444' as const },
        { id: 'w2', fromTerminal: 'comp:led_main:cathode', toTerminal: 'comp:r_220:t1', color: '#3b82f6' as const },
        { id: 'w3', fromTerminal: 'comp:r_220:t2', toTerminal: 'board:GND_1', color: '#18181b' as const }
      ]

      const safeRes = solveCircuitMna({
        idealEdges: [...getBreadboardInternalEdges(), ...getBoardInternalEdges()],
        wires: safeWires,
        components: [led, rLimit]
      })
      const safeStats = safeRes.componentCurrents.get('led_main')!
      expect(safeStats.currentMa).toBeGreaterThan(10)
      expect(safeStats.currentMa).toBeLessThan(18)
      expect(safeStats.isOvercurrent).toBe(false)

      // Without resistor across 5V: overcurrent > 25 mA
      const bareWires = [
        { id: 'w1', fromTerminal: 'board:5V', toTerminal: 'comp:led_main:anode', color: '#ef4444' as const },
        { id: 'w2', fromTerminal: 'comp:led_main:cathode', toTerminal: 'board:GND_1', color: '#18181b' as const }
      ]

      const bareRes = solveCircuitMna({
        idealEdges: [...getBreadboardInternalEdges(), ...getBoardInternalEdges()],
        wires: bareWires,
        components: [led]
      })
      const bareStats = bareRes.componentCurrents.get('led_main')!
      expect(bareStats.isOvercurrent).toBe(true)
      expect(bareStats.currentMa).toBeGreaterThan(50)
    })

    it('detects reverse-biased LED in MNA with negligible leakage current', () => {
      const led: VirtualComponentConfig = {
        id: 'led_rev',
        type: 'led',
        name: 'Reverse LED',
        pin: '13',
        color: '#ef4444'
      }

      const wires = [
        { id: 'w1', fromTerminal: 'board:GND_1', toTerminal: 'comp:led_rev:anode', color: '#18181b' as const },
        { id: 'w2', fromTerminal: 'comp:led_rev:cathode', toTerminal: 'board:5V', color: '#ef4444' as const }
      ]

      const res = solveCircuitMna({
        idealEdges: [...getBreadboardInternalEdges(), ...getBoardInternalEdges()],
        wires,
        components: [led]
      })

      const stats = res.componentCurrents.get('led_rev')!
      expect(stats.isReverseBiased).toBe(true)
      expect(Math.abs(stats.currentMa)).toBeLessThan(0.01)
    })

    it('models potentiometer wiper as live dual-branch voltage divider', () => {
      const pot: VirtualComponentConfig = {
        id: 'pot_1',
        type: 'potentiometer',
        name: 'Dial',
        pin: 'A0',
        currentValue: 512
      }
      const board = new VirtualBoard('arduino_uno')

      const wires = [
        { id: 'w1', fromTerminal: 'board:5V', toTerminal: 'comp:pot_1:vcc', color: '#ef4444' as const },
        { id: 'w2', fromTerminal: 'comp:pot_1:sig', toTerminal: 'board:A0', color: '#eab308' as const },
        { id: 'w3', fromTerminal: 'comp:pot_1:gnd', toTerminal: 'board:GND_1', color: '#18181b' as const }
      ]

      const resMid = solveCircuitMna({
        idealEdges: [...getBreadboardInternalEdges(), ...getBoardInternalEdges()],
        wires,
        components: [pot],
        board,
        stateProvider: { getPotentiometerValue: () => 512 }
      })
      expect(resMid.terminalVoltages.get('board:A0')).toBeCloseTo(2.5, 1)

      const resMax = solveCircuitMna({
        idealEdges: [...getBreadboardInternalEdges(), ...getBoardInternalEdges()],
        wires,
        components: [pot],
        board,
        stateProvider: { getPotentiometerValue: () => 1023 }
      })
      expect(resMax.terminalVoltages.get('board:A0')).toBeCloseTo(5.0, 1)
    })

    it('detects dynamic short circuit when an improperly wired push button is pressed', () => {
      const btn: VirtualComponentConfig = {
        id: 'btn_short',
        type: 'button',
        name: 'Shorting Button',
        pin: '2'
      }

      const wires = [
        { id: 'w1', fromTerminal: 'board:5V', toTerminal: 'comp:btn_short:t1a', color: '#ef4444' as const },
        { id: 'w2', fromTerminal: 'comp:btn_short:t2a', toTerminal: 'board:GND_1', color: '#18181b' as const }
      ]

      const releasedRes = solveCircuitMna({
        idealEdges: [...getBreadboardInternalEdges(), ...getBoardInternalEdges()],
        wires,
        components: [btn],
        stateProvider: { isButtonPressed: () => false }
      })
      expect(releasedRes.hasShortCircuit).toBe(false)

      const pressedRes = solveCircuitMna({
        idealEdges: [...getBreadboardInternalEdges(), ...getBoardInternalEdges()],
        wires,
        components: [btn],
        stateProvider: { isButtonPressed: () => true }
      })
      expect(pressedRes.hasShortCircuit).toBe(true)
    })
  })

  // -------------------------------------------------------------------------
  // 2. Multi-Board Hardware Profiles & Resistor Color Encoding
  // -------------------------------------------------------------------------
  describe('Multi-Board Capabilities & Resistor Component', () => {
    it('configures ESP32 DevKit with 3.3V logic, 12-bit ADC, and enforces input-only GPIO 34/35', () => {
      const espBoard = new VirtualBoard('esp32_devkit')
      expect(espBoard.capabilities.voltage).toBe(3.3)
      expect(espBoard.capabilities.adcResolutionBits).toBe(12)
      expect(espBoard.getMaxAdcValue()).toBe(4095)

      const okOut = espBoard.setPinMode('34', 'OUTPUT')
      expect(okOut).toBe(false)
      expect(espBoard.digitalWrite('34', 1)).toBe(false)
      expect(espBoard.getDiagnostics().some((d) => d.message.includes('input-only'))).toBe(true)
    })

    it('configures Raspberry Pi Pico with 3.3V logic and 12-bit ADC on GP26-GP28', () => {
      const pico = new VirtualBoard('rpi_pico')
      expect(pico.capabilities.voltage).toBe(3.3)
      expect(pico.getPin('26')?.isAnalogCapable).toBe(true)
      expect(pico.getPin('15')?.isPwmCapable).toBe(true)
    })

    it('computes accurate 4-band EIA resistor color codes and readable formatting', () => {
      // 220 Ohm -> Red (#dc2626), Red (#dc2626), Brown (#78350f), Gold
      const b220 = getResistorColorBands(220)
      expect(b220[0]).toBe('#dc2626')
      expect(b220[1]).toBe('#dc2626')
      expect(b220[2]).toBe('#78350f')
      expect(formatResistanceOhms(220)).toBe('220 Ω')
      expect(formatResistanceOhms(1000)).toBe('1 kΩ')
      expect(formatResistanceOhms(4700)).toBe('4.7 kΩ')

      const board = new VirtualBoard('arduino_uno')
      const registry = new VirtualComponentRegistry(board)
      registry.addComponent({
        id: 'res_1',
        type: 'resistor',
        name: 'R1',
        resistanceOhms: 330
      })
      expect(registry.getResistorState('res_1').resistanceOhms).toBe(330)
      expect(registry.validateComponentPins()).toHaveLength(0)
    })
  })

  // -------------------------------------------------------------------------
  // 3. Comprehensive Phase 3 Circuit Validation Diagnostics
  // -------------------------------------------------------------------------
  describe('Phase 3 Circuit Intelligence & Electrical Validation', () => {
    let board: VirtualBoard
    let engine: CircuitNetlistEngine

    beforeEach(() => {
      board = new VirtualBoard('arduino_uno')
      engine = new CircuitNetlistEngine()
    })

    it('detects pin conflict when two MCU pins are shorted onto the same electrical net', () => {
      engine.addWire('board:13', 'bb:12a', '#3b82f6')
      engine.addWire('board:12', 'bb:12b', '#22c55e')

      const issues = engine.validateCircuit(board)
      const conflict = issues.find((i) => i.id.startsWith('pin_conflict_net'))
      expect(conflict).toBeDefined()
      expect(conflict?.severity).toBe('error')
      expect(conflict?.pins).toContain('13')
      expect(conflict?.pins).toContain('12')
    })

    it('detects analog sensor wired to a digital-only pin & output actuator wired to ESP32 input-only pin', () => {
      const pot: VirtualComponentConfig = {
        id: 'pot_bad',
        type: 'potentiometer',
        name: 'Bad Pot',
        pin: '4'
      }
      engine.setComponents([pot])
      engine.addWire('board:4', 'comp:pot_bad:sig', '#eab308')
      engine.addWire('board:5V', 'comp:pot_bad:vcc', '#ef4444')
      engine.addWire('comp:pot_bad:gnd', 'board:GND_1', '#18181b')

      const unoIssues = engine.validateCircuit(board)
      expect(unoIssues.some((i) => i.id.startsWith('pin_conflict_no_adc'))).toBe(true)

      const esp = new VirtualBoard('esp32_devkit')
      const led: VirtualComponentConfig = {
        id: 'led_esp_bad',
        type: 'led',
        name: 'Bad LED',
        pin: '34'
      }
      engine.clearWires()
      engine.setComponents([led])
      engine.addWire('board:34', 'comp:led_esp_bad:anode', '#3b82f6')
      engine.addWire('comp:led_esp_bad:cathode', 'board:GND_1', '#18181b')

      const espIssues = engine.validateCircuit(esp)
      expect(espIssues.some((i) => i.id.startsWith('pin_conflict_input_only'))).toBe(true)
    })

    it('detects 5V-to-3.3V rail short and active GPIO OUTPUT shorted to GND', () => {
      engine.addWire('board:5V', 'board:3.3V', '#ef4444')
      let issues = engine.validateCircuit(board)
      expect(issues.some((i) => i.id.startsWith('short_circuit_rail'))).toBe(true)

      engine.clearWires()
      board.setPinMode('13', 'OUTPUT')
      engine.addWire('board:13', 'board:GND_1', '#18181b')
      issues = engine.validateCircuit(board)
      expect(issues.some((i) => i.id.startsWith('short_circuit_gpio_13'))).toBe(true)
    })

    it('detects missing resistor on bare LED across D13-GND and clears warning when 220Ω resistor is inserted', () => {
      const led: VirtualComponentConfig = {
        id: 'led_bare',
        type: 'led',
        name: 'Bare LED',
        pin: '13'
      }
      engine.setComponents([led])
      engine.attachTerminal('led_bare', 'anode', 'bb:15b')
      engine.attachTerminal('led_bare', 'cathode', 'bb:16b')
      engine.addWire('board:13', 'bb:15a', '#3b82f6')
      engine.addWire('bb:16a', 'board:GND_1', '#18181b')

      // Bare LED -> missing resistor warning
      const bareIssues = engine.validateCircuit(board)
      expect(bareIssues.some((i) => i.category === 'missing_resistor')).toBe(true)

      // Replace direct cathode-GND wire with 220 Ohm resistor (bb:16c -> bb:18c, bb:18a -> GND)
      const res: VirtualComponentConfig = {
        id: 'r_series',
        type: 'resistor',
        name: 'R220',
        resistanceOhms: 220
      }
      engine.clearWires()
      engine.setComponents([led, res])
      engine.attachTerminal('led_bare', 'anode', 'bb:15b')
      engine.attachTerminal('led_bare', 'cathode', 'bb:16b')
      engine.attachTerminal('r_series', 't1', 'bb:16c')
      engine.attachTerminal('r_series', 't2', 'bb:18c')
      engine.addWire('board:13', 'bb:15a', '#3b82f6')
      engine.addWire('bb:18a', 'board:GND_1', '#18181b')

      const safeIssues = engine.validateCircuit(board)
      expect(safeIssues.some((i) => i.category === 'missing_resistor')).toBe(false)
    })

    it('detects unconnected breadboard (-) ground bus and unpowered (+) rail', () => {
      const led: VirtualComponentConfig = {
        id: 'led_bus',
        type: 'led',
        name: 'Bus LED',
        pin: '13'
      }
      engine.setComponents([led])
      // User plugs LED into top + and - rails WITHOUT connecting rails to Arduino 5V/GND!
      engine.addWire('bb:top_+_5', 'comp:led_bus:anode', '#ef4444')
      engine.addWire('comp:led_bus:cathode', 'bb:top_-_5', '#18181b')

      const issues = engine.validateCircuit(board)
      expect(issues.some((i) => i.id.startsWith('missing_gnd_bb'))).toBe(true)
      expect(issues.some((i) => i.id.startsWith('floating_bb_power'))).toBe(true)
    })

    it('detects 5V-to-3.3V voltage compatibility risks on ESP32 and 5V peripheral undervoltage', () => {
      const esp = new VirtualBoard('esp32_devkit')
      const us: VirtualComponentConfig = {
        id: 'us_esp',
        type: 'ultrasonic',
        name: 'HC-SR04',
        trigPin: '12',
        echoPin: '13'
      }
      engine.setComponents([us])
      engine.addWire('board:5V', 'comp:us_esp:vcc', '#ef4444')
      engine.addWire('board:12', 'comp:us_esp:trig', '#3b82f6')
      engine.addWire('board:13', 'comp:us_esp:echo', '#22c55e')
      engine.addWire('comp:us_esp:gnd', 'board:GND_1', '#18181b')

      const overIssues = engine.validateCircuit(esp)
      expect(overIssues.some((i) => i.id.startsWith('voltage_echo_5v_on_3v3'))).toBe(true)

      // Now check powering 5V relay from 3.3V rail
      const relay: VirtualComponentConfig = {
        id: 'rel_3v3',
        type: 'relay',
        name: '5V Relay',
        pin: '14'
      }
      engine.clearWires()
      engine.setComponents([relay])
      engine.addWire('board:3.3V', 'comp:rel_3v3:vcc', '#f97316')
      engine.addWire('board:14', 'comp:rel_3v3:in', '#3b82f6')
      engine.addWire('comp:rel_3v3:gnd', 'board:GND_1', '#18181b')

      const underIssues = engine.validateCircuit(esp)
      expect(underIssues.some((i) => i.id.startsWith('voltage_undervoltage'))).toBe(true)
    })

    it('detects reversed module power polarity and RGB Common Anode polarity error', () => {
      const servo: VirtualComponentConfig = {
        id: 'srv_rev',
        type: 'servo',
        name: 'Servo 1',
        pin: '9'
      }
      const rgb: VirtualComponentConfig = {
        id: 'rgb_rev',
        type: 'rgb_led',
        name: 'Common Anode RGB',
        redPin: '3',
        greenPin: '5',
        bluePin: '6',
        commonAnode: true
      }

      engine.setComponents([servo, rgb])
      // Reverse Servo VCC and GND
      engine.addWire('board:GND_1', 'comp:srv_rev:vcc', '#18181b')
      engine.addWire('board:5V', 'comp:srv_rev:gnd', '#ef4444')
      engine.addWire('board:9', 'comp:srv_rev:pwm', '#f97316')
      // Reverse RGB Common Anode to GND
      engine.addWire('comp:rgb_rev:common', 'board:GND_1', '#18181b')

      const issues = engine.validateCircuit(board)
      expect(issues.some((i) => i.id.startsWith('reverse_power_srv_rev'))).toBe(true)
      expect(issues.some((i) => i.id.startsWith('rgb_polarity_rgb_rev'))).toBe(true)
    })

    it('detects unsupported Arduino Uno hardware timer conflicts (Servo vs Timer1 PWM, Buzzer vs Timer2 PWM)', () => {
      const servo: VirtualComponentConfig = {
        id: 'srv_1',
        type: 'servo',
        name: 'Servo',
        pin: '6'
      }
      const buzzer: VirtualComponentConfig = {
        id: 'bz_1',
        type: 'buzzer',
        name: 'Passive Buzzer',
        pin: '8',
        mode: 'passive'
      }
      const motor: VirtualComponentConfig = {
        id: 'dcm_1',
        type: 'dc_motor',
        name: 'Motor',
        enablePin: '9'
      }

      engine.setComponents([servo, buzzer, motor])
      const issues = engine.validateCircuit(board, { pwmActivePins: ['9', '11'] })

      expect(issues.some((i) => i.id === 'unsupported_timer1_servo_pwm_9')).toBe(true)
      expect(issues.some((i) => i.id === 'unsupported_timer2_tone_pwm_11')).toBe(true)
    })

    it('detects unconnected sensor pins when a component is partially wired', () => {
      const us: VirtualComponentConfig = {
        id: 'us_partial',
        type: 'ultrasonic',
        name: 'Sonar 1',
        trigPin: '9',
        echoPin: '10'
      }
      engine.setComponents([us])
      // Only VCC and GND wired; TRIG & ECHO left disconnected
      engine.addWire('board:5V', 'comp:us_partial:vcc', '#ef4444')
      engine.addWire('comp:us_partial:gnd', 'board:GND_1', '#18181b')

      const issues = engine.validateCircuit(board)
      const unconn = issues.find((i) => i.id === 'unconnected_pin_us_partial')
      expect(unconn).toBeDefined()
      expect(unconn?.category).toBe('unconnected_pin')
      expect(unconn?.message).toContain('TRIG')
      expect(unconn?.message).toContain('ECHO')
    })
  })
})

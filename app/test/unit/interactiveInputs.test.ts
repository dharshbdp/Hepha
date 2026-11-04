/**
 * Automated Test Suite — Interactive Inputs and Stateful Virtual Hardware (v0.2)
 *
 * Verifies:
 * - Push Button pull-up, pull-down, and internal pull-up modes.
 * - Momentary press and latching behaviors.
 * - Interactive inputs dynamically affecting running Blockly programs.
 * - Conditional execution using digital button state (button-controlled LED).
 * - State preservation across pause and resume.
 * - 10-bit ADC Potentiometer calibration, clamping, and voltage conversion formula.
 * - Threshold-controlled LED execution via potentiometer.
 * - Real-time potentiometer output to virtual serial stream.
 * - Dynamic component addition, removal, and board external-input cleanup.
 * - Hardware diagnostics for pin collisions, invalid analog pins, and floating reads.
 * - Isolation from physical serial/hardware operations.
 */

import { describe, it, expect, beforeEach } from 'vitest'
import {
  SimulationEngine,
  VirtualBoard,
  VirtualComponentRegistry
} from '../../src/simulator'

describe('Interactive Inputs & Stateful Virtual Hardware (v0.2)', () => {
  describe('Digital Push Button & Pull Resistor Modes', () => {
    let board: VirtualBoard
    let components: VirtualComponentRegistry

    beforeEach(() => {
      board = new VirtualBoard('arduino_uno')
      components = new VirtualComponentRegistry(board)
    })

    it('implements external pull-up mode (released = HIGH / 5V, pressed = LOW / 0V)', () => {
      components.addComponent({
        id: 'btn_pu',
        type: 'button',
        name: 'Pull-up Button',
        pin: '2',
        pullMode: 'pullup'
      })

      // Released: 1 (5V)
      expect(components.isButtonPressed('btn_pu')).toBe(false)
      expect(board.digitalRead('2')).toBe(1)
      const eleReleased = components.getButtonElectricalState('btn_pu')
      expect(eleReleased.digitalValue).toBe(1)
      expect(eleReleased.voltage).toBe(5.0)
      expect(eleReleased.pullMode).toBe('pullup')

      // Pressed: 0 (0V)
      components.setButtonPressed('btn_pu', true)
      expect(components.isButtonPressed('btn_pu')).toBe(true)
      expect(board.digitalRead('2')).toBe(0)
      const elePressed = components.getButtonElectricalState('btn_pu')
      expect(elePressed.digitalValue).toBe(0)
      expect(elePressed.voltage).toBe(0.0)

      // Released again: 1 (5V)
      components.setButtonPressed('btn_pu', false)
      expect(board.digitalRead('2')).toBe(1)
    })

    it('implements external pull-down mode (released = LOW / 0V, pressed = HIGH / 5V)', () => {
      components.addComponent({
        id: 'btn_pd',
        type: 'button',
        name: 'Pull-down Button',
        pin: '4',
        pullMode: 'pulldown'
      })

      // Released: 0 (0V)
      expect(components.isButtonPressed('btn_pd')).toBe(false)
      expect(board.digitalRead('4')).toBe(0)
      const eleReleased = components.getButtonElectricalState('btn_pd')
      expect(eleReleased.digitalValue).toBe(0)
      expect(eleReleased.voltage).toBe(0.0)
      expect(eleReleased.pullMode).toBe('pulldown')

      // Pressed: 1 (5V)
      components.setButtonPressed('btn_pd', true)
      expect(components.isButtonPressed('btn_pd')).toBe(true)
      expect(board.digitalRead('4')).toBe(1)
      const elePressed = components.getButtonElectricalState('btn_pd')
      expect(elePressed.digitalValue).toBe(1)
      expect(elePressed.voltage).toBe(5.0)

      // Released again: 0 (0V)
      components.setButtonPressed('btn_pd', false)
      expect(board.digitalRead('4')).toBe(0)
    })

    it('implements internal pull-up mode (INPUT_PULLUP)', () => {
      board.setPinMode('7', 'INPUT_PULLUP')
      components.addComponent({
        id: 'btn_internal',
        type: 'button',
        name: 'Internal Pullup Button',
        pin: '7',
        pullMode: 'internal_pullup'
      })

      expect(board.digitalRead('7')).toBe(1)
      components.setButtonPressed('btn_internal', true)
      expect(board.digitalRead('7')).toBe(0)
      components.setButtonPressed('btn_internal', false)
      expect(board.digitalRead('7')).toBe(1)
    })
  })

  describe('Interactive Button Affecting Running Program', () => {
    it('dynamically switches LED state when button is pressed and released during execution', () => {
      const engine = new SimulationEngine('arduino_uno')
      // Button on pin 2 (pulldown: pressed=1, released=0), LED on pin 13
      engine.loadCircuitConfig({
        boardId: 'arduino_uno',
        components: [
          { id: 'btn', type: 'button', name: 'Button', pin: '2', pullMode: 'pulldown' },
          { id: 'led', type: 'led', name: 'LED', pin: '13' }
        ]
      })

      // Program: if (digitalRead(2) == 1) digitalWrite(13, HIGH) else digitalWrite(13, LOW)
      engine.loadProgram({
        blocks: {
          blocks: [
            {
              type: 'controls_if',
              extraState: { hasElse: true },
              inputs: {
                IF0: {
                  block: {
                    type: 'logic_compare',
                    fields: { OP: 'EQ' },
                    inputs: {
                      A: { block: { type: 'pin_digital_read', fields: { PIN: '2' } } },
                      B: { shadow: { type: 'math_number', fields: { NUM: 1 } } }
                    }
                  }
                },
                DO0: {
                  block: {
                    type: 'pin_digital_write',
                    fields: { PIN: '13', STATE: 'HIGH' }
                  }
                },
                ELSE: {
                  block: {
                    type: 'pin_digital_write',
                    fields: { PIN: '13', STATE: 'LOW' }
                  }
                }
              }
            }
          ]
        }
      })

      // Initially released -> LED OFF
      engine.step()
      expect(engine.board.digitalRead('13')).toBe(0)
      expect(engine.components.getLedState('led').isOn).toBe(false)

      // User presses button -> Step -> LED turns ON
      engine.components.setButtonPressed('btn', true)
      engine.step()
      expect(engine.board.digitalRead('13')).toBe(1)
      expect(engine.components.getLedState('led').isOn).toBe(true)

      // User releases button -> Step -> LED turns OFF
      engine.components.setButtonPressed('btn', false)
      engine.step()
      expect(engine.board.digitalRead('13')).toBe(0)
      expect(engine.components.getLedState('led').isOn).toBe(false)
    })

    it('preserves button, GPIO, and LED state across pause and resume', () => {
      const engine = new SimulationEngine('arduino_uno')
      engine.loadCircuitConfig({
        boardId: 'arduino_uno',
        components: [
          { id: 'btn', type: 'button', name: 'Button', pin: '2', pullMode: 'pullup' },
          { id: 'led', type: 'led', name: 'LED', pin: '13' }
        ]
      })
      engine.loadProgram({
        blocks: {
          blocks: [
            {
              type: 'pin_digital_write',
              fields: { PIN: '13', STATE: 'HIGH' }
            }
          ]
        }
      })

      engine.start()
      expect(engine.getStatus()).toBe('running')

      // Press button
      engine.components.setButtonPressed('btn', true)
      expect(engine.board.digitalRead('2')).toBe(0)

      engine.pause()
      expect(engine.getStatus()).toBe('paused')
      expect(engine.board.digitalRead('2')).toBe(0)
      expect(engine.components.isButtonPressed('btn')).toBe(true)

      engine.resume()
      expect(engine.getStatus()).toBe('running')
      expect(engine.board.digitalRead('2')).toBe(0)
      expect(engine.components.isButtonPressed('btn')).toBe(true)

      engine.stop()
    })
  })

  describe('Virtual Potentiometer & ADC Modeling', () => {
    let engine: SimulationEngine

    beforeEach(() => {
      engine = new SimulationEngine('arduino_uno')
    })

    it('calibrates 10-bit ADC to 5.0V reference voltage accurately', () => {
      engine.loadCircuitConfig({
        boardId: 'arduino_uno',
        components: [
          { id: 'pot', type: 'potentiometer', name: 'Potentiometer', pin: 'A0', currentValue: 0 }
        ]
      })

      // Min: 0 ADC -> 0.00 V
      engine.components.setPotentiometerValue('pot', 0)
      let state = engine.components.getPotentiometerState('pot')
      expect(state.value).toBe(0)
      expect(state.voltage).toBe(0.0)
      expect(state.percentage).toBe(0)
      expect(engine.board.analogRead('A0')).toBe(0)

      // Mid: 512 ADC -> 2.50 V
      engine.components.setPotentiometerValue('pot', 512)
      state = engine.components.getPotentiometerState('pot')
      expect(state.value).toBe(512)
      expect(state.voltage).toBe(2.5)
      expect(state.percentage).toBe(50)
      expect(engine.board.analogRead('A0')).toBe(512)

      // Three-quarter: 768 ADC -> 3.75 V
      engine.components.setPotentiometerValue('pot', 768)
      state = engine.components.getPotentiometerState('pot')
      expect(state.value).toBe(768)
      expect(state.voltage).toBe(3.75)
      expect(state.percentage).toBe(75)

      // Max: 1023 ADC -> 5.00 V
      engine.components.setPotentiometerValue('pot', 1023)
      state = engine.components.getPotentiometerState('pot')
      expect(state.value).toBe(1023)
      expect(state.voltage).toBe(5.0)
      expect(state.percentage).toBe(100)
      expect(engine.board.analogRead('A0')).toBe(1023)

      // Out-of-bounds clamping
      engine.components.setPotentiometerValue('pot', 2000)
      expect(engine.components.getPotentiometerValue('pot')).toBe(1023)

      engine.components.setPotentiometerValue('pot', -100)
      expect(engine.components.getPotentiometerValue('pot')).toBe(0)
    })

    it('controls LED based on potentiometer threshold', () => {
      engine.loadCircuitConfig({
        boardId: 'arduino_uno',
        components: [
          { id: 'pot', type: 'potentiometer', name: 'Pot', pin: 'A0', currentValue: 200 },
          { id: 'led', type: 'led', name: 'Threshold LED', pin: '13' }
        ]
      })

      // Program: if (analogRead(A0) > 500) digitalWrite(13, HIGH) else digitalWrite(13, LOW)
      engine.loadProgram({
        blocks: {
          blocks: [
            {
              type: 'controls_if',
              extraState: { hasElse: true },
              inputs: {
                IF0: {
                  block: {
                    type: 'logic_compare',
                    fields: { OP: 'GT' },
                    inputs: {
                      A: { block: { type: 'pin_analog_read', fields: { PIN: 'A0' } } },
                      B: { shadow: { type: 'math_number', fields: { NUM: 500 } } }
                    }
                  }
                },
                DO0: {
                  block: {
                    type: 'pin_digital_write',
                    fields: { PIN: '13', STATE: 'HIGH' }
                  }
                },
                ELSE: {
                  block: {
                    type: 'pin_digital_write',
                    fields: { PIN: '13', STATE: 'LOW' }
                  }
                }
              }
            }
          ]
        }
      })

      // Initially pot = 200 (<= 500) -> LED is OFF
      engine.step()
      expect(engine.board.digitalRead('13')).toBe(0)
      expect(engine.components.getLedState('led').isOn).toBe(false)

      // Slide pot to 850 (> 500) -> Step -> LED turns ON
      engine.components.setPotentiometerValue('pot', 850)
      engine.step()
      expect(engine.board.digitalRead('13')).toBe(1)
      expect(engine.components.getLedState('led').isOn).toBe(true)

      // Slide pot back down to 300 -> Step -> LED turns OFF
      engine.components.setPotentiometerValue('pot', 300)
      engine.step()
      expect(engine.board.digitalRead('13')).toBe(0)
      expect(engine.components.getLedState('led').isOn).toBe(false)
    })

    it('outputs real-time potentiometer values to virtual serial monitor', () => {
      engine.loadCircuitConfig({
        boardId: 'arduino_uno',
        components: [
          { id: 'pot', type: 'potentiometer', name: 'Pot', pin: 'A0', currentValue: 640 }
        ]
      })

      // Program: serial_print analogRead(A0)
      engine.loadProgram({
        blocks: {
          blocks: [
            {
              type: 'serial_print',
              fields: { NEWLINE: true },
              inputs: {
                CONTENT: {
                  block: { type: 'pin_analog_read', fields: { PIN: 'A0' } }
                }
              }
            }
          ]
        }
      })

      engine.step()
      const entries = engine.serial.getEntries()
      expect(entries.length).toBe(1)
      expect(entries[0].text).toBe('640')
      expect(entries[0].virtualTimeMs).toBe(0)
    })
  })

  describe('Diagnostics, Component Lifecycle & Hardware Validation', () => {
    let engine: SimulationEngine

    beforeEach(() => {
      engine = new SimulationEngine('arduino_uno')
    })

    it('cleans up board input driver when component is removed', () => {
      engine.loadCircuitConfig({
        boardId: 'arduino_uno',
        components: [
          { id: 'btn_2', type: 'button', name: 'Button', pin: '2', pullMode: 'pulldown' }
        ]
      })

      // Press button
      engine.components.setButtonPressed('btn_2', true)
      expect(engine.board.digitalRead('2')).toBe(1)
      expect(engine.board.hasExternalInput('2')).toBe(true)

      // Remove button component
      engine.components.removeComponent('btn_2')
      expect(engine.components.getComponent('btn_2')).toBeUndefined()
      expect(engine.board.hasExternalInput('2')).toBe(false)
      // Reset to default floating input LOW
      expect(engine.board.digitalRead('2')).toBe(0)
    })

    it('detects and flags pin conflict when multiple components share the same pin', () => {
      engine.loadCircuitConfig({
        boardId: 'arduino_uno',
        components: [
          { id: 'btn_a', type: 'button', name: 'Button A', pin: '3' },
          { id: 'btn_b', type: 'button', name: 'Button B', pin: '3' }
        ]
      })

      const diags = engine.components.validateComponentPins()
      expect(diags.length).toBeGreaterThan(0)
      expect(
        diags.some((d) => d.message.includes('Multiple components') && d.pin === '3')
      ).toBe(true)
    })

    it('detects and flags analog device assigned to digital-only pin', () => {
      engine.loadCircuitConfig({
        boardId: 'arduino_uno',
        components: [
          { id: 'bad_pot', type: 'potentiometer', name: 'Invalid Pot', pin: '13' }
        ]
      })

      const diags = engine.components.validateComponentPins()
      expect(diags.length).toBeGreaterThan(0)
      expect(
        diags.some((d) => d.message.includes('digital-only') && d.pin === '13')
      ).toBe(true)
    })

    it('flags diagnostic warning when reading floating digital pin', () => {
      // Pin 5 configured as INPUT, but no component attached
      engine.board.setPinMode('5', 'INPUT')
      const val = engine.board.digitalRead('5')
      expect(val).toBe(0)

      const diags = engine.board.getDiagnostics()
      expect(
        diags.some((d) => d.message.includes('floating digital pin') && d.pin === '5')
      ).toBe(true)
    })

    it('flags diagnostic error when calling analogRead on digital-only pin', () => {
      const val = engine.board.analogRead('2')
      expect(val).toBe(0)

      const diags = engine.board.getDiagnostics()
      expect(
        diags.some((d) => d.severity === 'error' && d.message.includes('does not support analog ADC'))
      ).toBe(true)
    })
  })
})

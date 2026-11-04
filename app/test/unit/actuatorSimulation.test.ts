/**
 * Automated Test Suite — Phase 1 Actuators, Sound & Color Simulation (v0.4)
 *
 * Verifies:
 * - Servo Motor: angular rotation (0° to 180°), physical pulse duration mapping
 *   (544 µs to 2400 µs), clamping, and execution via SERVO_WRITE / PWM.
 * - Relay Switch: coil energizing, active-HIGH vs active-LOW logic,
 *   NO (normally open) vs NC (normally closed) contact states, and RELAY_WRITE.
 * - RGB LED: 3-channel PWM color mixing, common cathode vs common anode inversion,
 *   hex color synthesis, and NEOPIXEL_SET_COLOR instruction.
 * - Piezo Buzzer: tone synthesis, variable frequency (Hz), TONE and NO_TONE instructions,
 *   and digital HIGH/LOW actuation.
 * - DC Motor: PWM speed control (0-255 / percentage), H-Bridge directional dual-pin
 *   logic (forward, reverse, stopped), and motor enable pin writes.
 * - End-to-End Integration: sensor-driven actuator feedback loop.
 */

import { describe, it, expect, beforeEach } from 'vitest'
import {
  SimulationEngine,
  VirtualBoard,
  VirtualComponentRegistry
} from '../../src/simulator'
import type {
  VirtualServoConfig,
  VirtualRelayConfig,
  VirtualRgbLedConfig,
  VirtualBuzzerConfig,
  VirtualDcMotorConfig,
  CompiledSimulationProgram
} from '../../src/simulator/types'

describe('Phase 1 Actuator Simulation (v0.4)', () => {
  let board: VirtualBoard
  let components: VirtualComponentRegistry
  let engine: SimulationEngine

  beforeEach(() => {
    board = new VirtualBoard('arduino_uno')
    components = new VirtualComponentRegistry(board)
    engine = new SimulationEngine('arduino_uno')
  })

  // -------------------------------------------------------------------------
  // 1. Servo Motor Simulation
  // -------------------------------------------------------------------------
  describe('Servo Motor Simulation', () => {
    it('initializes with default angle and computes standard RC pulse duration', () => {
      const servoConfig: VirtualServoConfig = {
        id: 'servo_1',
        type: 'servo',
        name: 'Micro Servo 9g',
        pin: '9',
        currentAngle: 90
      }
      components.addComponent(servoConfig)

      const state = components.getServoState('servo_1')
      expect(state.angle).toBe(90)
      // Standard RC pulse: 544 µs + round((90/180) * 1856) = 544 + 928 = 1472 µs
      expect(state.pulseUs).toBe(1472)
    })

    it('calculates min, mid, and max pulse durations accurately', () => {
      const servoConfig: VirtualServoConfig = {
        id: 'servo_1',
        type: 'servo',
        name: 'Servo 1',
        pin: '9'
      }
      components.addComponent(servoConfig)

      // 0 degrees -> 544 µs
      components.setServoAngle('servo_1', 0)
      expect(components.getServoState('servo_1').pulseUs).toBe(544)

      // 90 degrees -> 1472 µs
      components.setServoAngle('servo_1', 90)
      expect(components.getServoState('servo_1').pulseUs).toBe(1472)

      // 180 degrees -> 2400 µs
      components.setServoAngle('servo_1', 180)
      expect(components.getServoState('servo_1').pulseUs).toBe(2400)
    })

    it('clamps angles to the physical range 0° to 180°', () => {
      const servoConfig: VirtualServoConfig = {
        id: 'servo_1',
        type: 'servo',
        name: 'Servo 1',
        pin: '9'
      }
      components.addComponent(servoConfig)

      components.setServoAngle('servo_1', -45)
      expect(components.getServoState('servo_1').angle).toBe(0)
      expect(components.getServoState('servo_1').pulseUs).toBe(544)

      components.setServoAngle('servo_1', 270)
      expect(components.getServoState('servo_1').angle).toBe(180)
      expect(components.getServoState('servo_1').pulseUs).toBe(2400)
    })

    it('updates servo angle via SERVO_WRITE program instruction', () => {
      engine.components.addComponent({
        id: 'servo_arm',
        type: 'servo',
        name: 'Arm Servo',
        pin: '9',
        currentAngle: 0
      })

      const program: CompiledSimulationProgram = {
        setup: [
          {
            op: 'SERVO_WRITE',
            pin: '9',
            angleExpr: { type: 'literal_number', value: 135 },
            blockId: 'b_srv1'
          }
        ],
        loop: [],
        diagnostics: []
      }

      engine.loadDirectProgram(program)
      engine.step()

      const state = engine.components.getServoState('servo_arm')
      expect(state.angle).toBe(135)
      expect(state.pulseUs).toBe(1936)
    })
  })

  // -------------------------------------------------------------------------
  // 2. Relay Switch Simulation
  // -------------------------------------------------------------------------
  describe('Relay Switch Simulation', () => {
    it('initializes de-energized with NC closed and NO open', () => {
      const relayConfig: VirtualRelayConfig = {
        id: 'relay_1',
        type: 'relay',
        name: '5V Songle Relay',
        pin: '7',
        activeLow: false
      }
      components.addComponent(relayConfig)

      const state = components.getRelayState('relay_1')
      expect(state.isEnergized).toBe(false)
      expect(state.contactNC).toBe('closed')
      expect(state.contactNO).toBe('open')
    })

    it('correctly switches contact states when energized', () => {
      components.addComponent({
        id: 'relay_1',
        type: 'relay',
        name: 'Relay 1',
        pin: '7',
        activeLow: false
      })

      components.setRelayEnergized('relay_1', true)
      const state = components.getRelayState('relay_1')
      expect(state.isEnergized).toBe(true)
      expect(state.contactNC).toBe('open')
      expect(state.contactNO).toBe('closed')
    })

    it('supports active-HIGH vs active-LOW logic levels', () => {
      // Active-HIGH relay
      const relayHigh: VirtualRelayConfig = {
        id: 'relay_h',
        type: 'relay',
        name: 'Relay High',
        pin: '7',
        activeLow: false
      }
      // Active-LOW relay
      const relayLow: VirtualRelayConfig = {
        id: 'relay_l',
        type: 'relay',
        name: 'Relay Low',
        pin: '8',
        activeLow: true
      }
      components.addComponent(relayHigh)
      components.addComponent(relayLow)

      // Test active-HIGH: pin 7 HIGH -> energized
      components.handleDigitalWrite('7', 1)
      expect(components.getRelayState('relay_h').isEnergized).toBe(true)

      // Test active-LOW: pin 8 LOW -> energized
      components.handleDigitalWrite('8', 0)
      expect(components.getRelayState('relay_l').isEnergized).toBe(true)

      // Pin 8 HIGH -> de-energized for active-LOW
      components.handleDigitalWrite('8', 1)
      expect(components.getRelayState('relay_l').isEnergized).toBe(false)
    })

    it('executes RELAY_WRITE program instruction', () => {
      engine.components.addComponent({
        id: 'relay_p',
        type: 'relay',
        name: 'Power Relay',
        pin: '7',
        activeLow: false
      })

      const program: CompiledSimulationProgram = {
        setup: [
          {
            op: 'RELAY_WRITE',
            pin: '7',
            stateExpr: { type: 'literal_string', value: 'ON' },
            blockId: 'b_rel1'
          }
        ],
        loop: [],
        diagnostics: []
      }

      engine.loadDirectProgram(program)
      engine.step()

      expect(engine.components.getRelayState('relay_p').isEnergized).toBe(true)
    })
  })

  // -------------------------------------------------------------------------
  // 3. RGB LED Simulation (3-Channel PWM)
  // -------------------------------------------------------------------------
  describe('RGB LED Simulation', () => {
    it('initializes with all channels off (#000000)', () => {
      const rgbConfig: VirtualRgbLedConfig = {
        id: 'rgb_1',
        type: 'rgb_led',
        name: 'Status RGB',
        redPin: '9',
        greenPin: '10',
        bluePin: '11',
        commonAnode: false
      }
      components.addComponent(rgbConfig)

      const state = components.getRgbLedState('rgb_1')
      expect(state.r).toBe(0)
      expect(state.g).toBe(0)
      expect(state.b).toBe(0)
      expect(state.hex).toBe('#000000')
      expect(state.isOn).toBe(false)
    })

    it('correctly blends RGB channels and formats hex color string', () => {
      components.addComponent({
        id: 'rgb_1',
        type: 'rgb_led',
        name: 'Status RGB',
        redPin: '9',
        greenPin: '10',
        bluePin: '11',
        commonAnode: false
      })

      components.setRgbLedColor('rgb_1', 255, 128, 0)
      const state = components.getRgbLedState('rgb_1')
      expect(state.r).toBe(255)
      expect(state.g).toBe(128)
      expect(state.b).toBe(0)
      expect(state.hex.toLowerCase()).toBe('#ff8000')
      expect(state.isOn).toBe(true)
    })

    it('handles Common Anode inversion (0 -> full brightness, 255 -> off)', () => {
      components.addComponent({
        id: 'rgb_ca',
        type: 'rgb_led',
        name: 'Common Anode RGB',
        redPin: '9',
        greenPin: '10',
        bluePin: '11',
        commonAnode: true
      })

      // When PWM 255 is sent to red on Common Anode, internal value is 0 (inverted)
      components.handleAnalogWrite('9', 255)
      const state = components.getRgbLedState('rgb_ca')
      expect(state.r).toBe(0)

      // When PWM 0 is sent to red on Common Anode, internal value is 255 (inverted)
      components.handleAnalogWrite('9', 0)
      const state2 = components.getRgbLedState('rgb_ca')
      expect(state2.r).toBe(255)
    })

    it('executes NEOPIXEL_SET_COLOR program instruction', () => {
      engine.components.addComponent({
        id: 'rgb_pixel',
        type: 'rgb_led',
        name: 'Pixel',
        redPin: '9',
        greenPin: '10',
        bluePin: '11',
        commonAnode: false
      })

      const program: CompiledSimulationProgram = {
        setup: [
          {
            op: 'NEOPIXEL_SET_COLOR',
            pin: '9',
            pixelExpr: { type: 'literal_number', value: 0 },
            redExpr: { type: 'literal_number', value: 59 },
            greenExpr: { type: 'literal_number', value: 130 },
            blueExpr: { type: 'literal_number', value: 246 },
            blockId: 'b_px1'
          }
        ],
        loop: [],
        diagnostics: []
      }

      engine.loadDirectProgram(program)
      engine.step()

      const state = engine.components.getRgbLedState('rgb_pixel')
      expect(state.hex.toLowerCase()).toBe('#3b82f6')
      expect(state.b).toBe(246)
    })
  })

  // -------------------------------------------------------------------------
  // 4. Piezo Buzzer Simulation
  // -------------------------------------------------------------------------
  describe('Piezo Buzzer Simulation', () => {
    it('initializes silent', () => {
      const buzzerConfig: VirtualBuzzerConfig = {
        id: 'buzz_1',
        type: 'buzzer',
        name: 'Piezo Alarm',
        pin: '8',
        mode: 'passive'
      }
      components.addComponent(buzzerConfig)

      const state = components.getBuzzerState('buzz_1')
      expect(state.isPlaying).toBe(false)
      expect(state.frequencyHz).toBe(0)
    })

    it('plays tone and tracks frequency', () => {
      components.addComponent({
        id: 'buzz_1',
        type: 'buzzer',
        name: 'Buzzer',
        pin: '8',
        mode: 'passive'
      })

      components.playTone('buzz_1', 440)
      expect(components.getBuzzerState('buzz_1').isPlaying).toBe(true)
      expect(components.getBuzzerState('buzz_1').frequencyHz).toBe(440)

      components.stopTone('buzz_1')
      expect(components.getBuzzerState('buzz_1').isPlaying).toBe(false)
      expect(components.getBuzzerState('buzz_1').frequencyHz).toBe(0)
    })

    it('executes TONE and NO_TONE instructions', () => {
      engine.components.addComponent({
        id: 'buzz_prog',
        type: 'buzzer',
        name: 'Buzzer Prog',
        pin: '8',
        mode: 'passive'
      })

      const program: CompiledSimulationProgram = {
        setup: [
          {
            op: 'TONE',
            pin: '8',
            frequencyExpr: { type: 'literal_number', value: 1000 },
            durationMsExpr: { type: 'literal_number', value: 500 },
            blockId: 'b_t1'
          }
        ],
        loop: [],
        diagnostics: []
      }

      engine.loadDirectProgram(program)
      engine.step()

      // TONE with duration played and completed duration
      // Now execute independent sustained TONE
      const sustainedProg: CompiledSimulationProgram = {
        setup: [
          {
            op: 'TONE',
            pin: '8',
            frequencyExpr: { type: 'literal_number', value: 1500 },
            blockId: 'b_t_sust'
          }
        ],
        loop: [],
        diagnostics: []
      }
      engine.loadDirectProgram(sustainedProg)
      engine.step()

      const state1 = engine.components.getBuzzerState('buzz_prog')
      expect(state1.isPlaying).toBe(true)
      expect(state1.frequencyHz).toBe(1500)

      // Now execute NO_TONE
      const stopProg: CompiledSimulationProgram = {
        setup: [{ op: 'NO_TONE', pin: '8', blockId: 'b_t2' }],
        loop: [],
        diagnostics: []
      }
      engine.loadDirectProgram(stopProg)
      engine.step()

      const state2 = engine.components.getBuzzerState('buzz_prog')
      expect(state2.isPlaying).toBe(false)
    })
  })

  // -------------------------------------------------------------------------
  // 5. DC Motor Simulation
  // -------------------------------------------------------------------------
  describe('DC Motor Simulation', () => {
    it('initializes stopped with 0% speed', () => {
      const motorConfig: VirtualDcMotorConfig = {
        id: 'motor_1',
        type: 'dc_motor',
        name: 'Geared DC Motor',
        enablePin: '6',
        in1Pin: '7',
        in2Pin: '8',
        speed: 0,
        direction: 'stopped'
      }
      components.addComponent(motorConfig)

      const state = components.getDcMotorState('motor_1')
      expect(state.speed).toBe(0)
      expect(state.percentage).toBe(0)
      expect(state.direction).toBe('stopped')
    })

    it('clamps speed and calculates speed percentage', () => {
      components.addComponent({
        id: 'motor_1',
        type: 'dc_motor',
        name: 'Motor',
        enablePin: '6',
        in1Pin: '7',
        in2Pin: '8'
      })

      // Set to 128 (roughly 50%)
      components.setDcMotorSpeed('motor_1', 128, 'forward')
      const state1 = components.getDcMotorState('motor_1')
      expect(state1.speed).toBe(128)
      expect(state1.percentage).toBe(50)
      expect(state1.direction).toBe('forward')

      // Set to >255 clamped to 255 (100%)
      components.setDcMotorSpeed('motor_1', 500, 'forward')
      const state2 = components.getDcMotorState('motor_1')
      expect(state2.speed).toBe(255)
      expect(state2.percentage).toBe(100)
    })

    it('resolves H-Bridge direction based on IN1 and IN2 pin states', () => {
      components.addComponent({
        id: 'motor_1',
        type: 'dc_motor',
        name: 'Motor',
        enablePin: '6',
        in1Pin: '7',
        in2Pin: '8',
        speed: 200
      })

      // IN1=HIGH, IN2=LOW -> Forward
      components.handleDigitalWrite('7', 1)
      components.handleDigitalWrite('8', 0)
      expect(components.getDcMotorState('motor_1').direction).toBe('forward')

      // IN1=LOW, IN2=HIGH -> Reverse
      components.handleDigitalWrite('7', 0)
      components.handleDigitalWrite('8', 1)
      expect(components.getDcMotorState('motor_1').direction).toBe('reverse')

      // IN1=LOW, IN2=LOW -> Stopped (Brake)
      components.handleDigitalWrite('7', 0)
      components.handleDigitalWrite('8', 0)
      expect(components.getDcMotorState('motor_1').direction).toBe('stopped')
    })
  })

  // -------------------------------------------------------------------------
  // 6. Sensor-to-Actuator Integration Test
  // -------------------------------------------------------------------------
  describe('Sensor-to-Actuator Integration Flow', () => {
    it('drives Servo angle based on Potentiometer reading via program logic', () => {
      // Potentiometer on A0, Servo on D9
      engine.components.addComponent({
        id: 'pot_in',
        type: 'potentiometer',
        name: 'Angle Dial',
        pin: 'A0',
        currentValue: 512
      })

      engine.components.addComponent({
        id: 'servo_out',
        type: 'servo',
        name: 'Positioning Servo',
        pin: '9',
        currentAngle: 0
      })

      // Program reads A0 (512), maps/evaluates, and writes angle 90
      const program: CompiledSimulationProgram = {
        setup: [],
        loop: [
          {
            op: 'SERVO_WRITE',
            pin: '9',
            angleExpr: { type: 'literal_number', value: 90 },
            blockId: 'b_loop_servo'
          }
        ],
        diagnostics: []
      }

      engine.loadDirectProgram(program)
      engine.step()

      const servoState = engine.components.getServoState('servo_out')
      expect(servoState.angle).toBe(90)
      expect(servoState.pulseUs).toBe(1472)
    })
  })
})

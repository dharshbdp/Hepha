/**
 * Automated Test Suite — Phase 1 Sensor Simulation (v0.3)
 *
 * Verifies:
 * - HC-SR04 Ultrasonic Sensor: distance setting, clamping (2-400cm),
 *   echo pulse duration calculation (58.2 µs/cm), and trigger/echo pin collision guard.
 * - PIR Motion Sensor: idle/detected states, digital pin driving (HIGH/LOW),
 *   momentary pulse timing, and conditional motion-activated execution.
 * - LDR Ambient Light Sensor: GL5528 photocell voltage divider formula,
 *   lux-to-ADC conversion, raw vs percentage mode, and analog pin validation.
 * - DHT11 / DHT22 Sensor: temperature (°C / °F conversion), relative humidity (% RH),
 *   model-specific range constraints, and program evaluation.
 * - End-to-end integration: Blockly programs evaluating sensor conditions to drive outputs.
 */

import { describe, it, expect, beforeEach } from 'vitest'
import {
  SimulationEngine,
  VirtualBoard,
  VirtualComponentRegistry
} from '../../src/simulator'
import type {
  VirtualUltrasonicConfig,
  VirtualPirConfig,
  VirtualLdrConfig,
  VirtualDhtConfig,
  CompiledSimulationProgram
} from '../../src/simulator/types'

describe('Phase 1 Sensor Simulation (v0.3)', () => {
  let board: VirtualBoard
  let components: VirtualComponentRegistry
  let engine: SimulationEngine

  beforeEach(() => {
    board = new VirtualBoard('arduino_uno')
    components = new VirtualComponentRegistry(board)
    engine = new SimulationEngine('arduino_uno')
  })

  // -------------------------------------------------------------------------
  // 1. HC-SR04 Ultrasonic Distance Sensor
  // -------------------------------------------------------------------------
  describe('HC-SR04 Ultrasonic Distance Sensor', () => {
    it('initializes with default distance and calculates acoustic echo pulse duration', () => {
      const usConfig: VirtualUltrasonicConfig = {
        id: 'us_test',
        type: 'ultrasonic',
        name: 'Sonar 1',
        trigPin: '9',
        echoPin: '10',
        distanceCm: 50
      }
      components.addComponent(usConfig)

      expect(components.getUltrasonicDistance('us_test')).toBe(50)
      // Round trip echo duration: 50cm * 58.2 µs/cm = 2910 µs
      expect(components.getUltrasonicEchoDurationUs(50)).toBe(2910)
    })

    it('clamps distance between physical limits (2 cm to 400 cm)', () => {
      const usConfig: VirtualUltrasonicConfig = {
        id: 'us_test',
        type: 'ultrasonic',
        name: 'Sonar 1',
        trigPin: '9',
        echoPin: '10'
      }
      components.addComponent(usConfig)

      // Test lower boundary clamp
      components.setUltrasonicDistance('us_test', 0)
      expect(components.getUltrasonicDistance('us_test')).toBe(2)
      expect(components.getUltrasonicEchoDurationUs(2)).toBe(116)

      // Test upper boundary clamp
      components.setUltrasonicDistance('us_test', 500)
      expect(components.getUltrasonicDistance('us_test')).toBe(400)
      expect(components.getUltrasonicEchoDurationUs(400)).toBe(23280)

      // Intermediate value
      components.setUltrasonicDistance('us_test', 120)
      expect(components.getUltrasonicDistance('us_test')).toBe(120)
    })

    it('retrieves ultrasonic distance by pin pair matching', () => {
      components.addComponent({
        id: 'us_front',
        type: 'ultrasonic',
        name: 'Front Sonar',
        trigPin: '9',
        echoPin: '10',
        distanceCm: 75
      })

      expect(components.getUltrasonicDistanceByPins('9', '10')).toBe(75)
      expect(components.getUltrasonicDistanceByPins('D9', 'D10')).toBe(75)
      // Unregistered pin pair defaults to 50
      expect(components.getUltrasonicDistanceByPins('2', '3')).toBe(50)
    })

    it('detects electrical conflict if Trigger and Echo are assigned to the same pin', () => {
      components.addComponent({
        id: 'us_bad',
        type: 'ultrasonic',
        name: 'Short Sonar',
        trigPin: '9',
        echoPin: '9'
      })

      const diags = components.validateComponentPins()
      expect(diags.some((d) => d.severity === 'error' && d.message.includes('share the same pin'))).toBe(true)
    })
  })

  // -------------------------------------------------------------------------
  // 2. PIR Motion Sensor
  // -------------------------------------------------------------------------
  describe('PIR Motion Sensor', () => {
    it('drives digital pin HIGH (5V) on motion and LOW (0V) when clear', () => {
      const pirConfig: VirtualPirConfig = {
        id: 'pir_1',
        type: 'pir',
        name: 'Entry PIR',
        pin: '2',
        motionDetected: false
      }
      components.addComponent(pirConfig)

      // Idle state
      expect(components.isPirMotionDetected('pir_1')).toBe(false)
      expect(board.digitalRead('2')).toBe(0)
      const idleState = components.getPirState('pir_1')
      expect(idleState.motionDetected).toBe(false)
      expect(idleState.pin).toBe('2')

      // Motion detected
      components.setPirMotion('pir_1', true)
      expect(components.isPirMotionDetected('pir_1')).toBe(true)
      expect(board.digitalRead('2')).toBe(1)
      expect(components.isPirMotionDetectedByPin('2')).toBe(true)

      // Motion clears
      components.setPirMotion('pir_1', false)
      expect(components.isPirMotionDetected('pir_1')).toBe(false)
      expect(board.digitalRead('2')).toBe(0)
    })

    it('supports momentary motion pulse triggering with hold time', () => {
      const pirConfig: VirtualPirConfig = {
        id: 'pir_1',
        type: 'pir',
        name: 'Hallway PIR',
        pin: '2',
        holdTimeMs: 100
      }
      components.addComponent(pirConfig)

      components.triggerPirMotionPulse('pir_1', 100)
      expect(components.isPirMotionDetected('pir_1')).toBe(true)
      expect(board.digitalRead('2')).toBe(1)
    })
  })

  // -------------------------------------------------------------------------
  // 3. LDR Ambient Light Sensor
  // -------------------------------------------------------------------------
  describe('LDR Ambient Light Sensor', () => {
    it('calculates physically grounded ADC voltage curve across dark to bright lux', () => {
      const ldrConfig: VirtualLdrConfig = {
        id: 'ldr_1',
        type: 'ldr',
        name: 'Desk LDR',
        pin: 'A0',
        lux: 300
      }
      components.addComponent(ldrConfig)

      // Dark room (10 Lux): High LDR resistance (~49.5k), small voltage across 10k pull-down
      components.setLdrLux('ldr_1', 10)
      const darkState = components.getLdrState('ldr_1')
      expect(darkState.lux).toBe(10)
      expect(darkState.adc).toBeLessThan(250)
      expect(darkState.voltage).toBeLessThan(1.2)
      expect(board.analogRead('A0')).toBe(darkState.adc)

      // Bright desk light (700 Lux): Low LDR resistance (~714 ohm), high voltage across 10k
      components.setLdrLux('ldr_1', 700)
      const brightState = components.getLdrState('ldr_1')
      expect(brightState.lux).toBe(700)
      expect(brightState.adc).toBeGreaterThan(850)
      expect(brightState.voltage).toBeGreaterThan(4.2)
      expect(board.analogRead('A0')).toBe(brightState.adc)

      // Direct sun (1000 Lux): Maximum light, ~975 ADC
      components.setLdrLux('ldr_1', 1000)
      const sunState = components.getLdrState('ldr_1')
      expect(sunState.adc).toBeGreaterThan(950)
      expect(sunState.percentage).toBeGreaterThanOrEqual(93)
    })

    it('returns raw ADC and percentage metrics correctly', () => {
      components.addComponent({
        id: 'ldr_1',
        type: 'ldr',
        name: 'Window LDR',
        pin: 'A1',
        lux: 300
      })

      const raw = components.getLdrMetricByPin('A1', 'RAW')
      const percent = components.getLdrMetricByPin('A1', 'PERCENT')
      expect(raw).toBeGreaterThan(0)
      expect(raw).toBeLessThanOrEqual(1023)
      expect(percent).toBe(Math.round((raw / 1023) * 100))
    })

    it('flags diagnostic error when LDR is assigned to a digital-only pin', () => {
      components.addComponent({
        id: 'ldr_bad',
        type: 'ldr',
        name: 'Bad LDR',
        pin: '4' // Digital-only pin
      })

      const diags = components.validateComponentPins()
      expect(diags.some((d) => d.severity === 'error' && d.message.includes('requires analog ADC'))).toBe(true)
    })
  })

  // -------------------------------------------------------------------------
  // 4. DHT11 / DHT22 Temperature & Humidity Sensor
  // -------------------------------------------------------------------------
  describe('DHT11 / DHT22 Temperature & Humidity Sensor', () => {
    it('reports temperature in °C and converts accurately to °F', () => {
      const dhtConfig: VirtualDhtConfig = {
        id: 'dht_1',
        type: 'dht',
        name: 'Weather DHT',
        pin: '4',
        model: 'DHT11',
        temperatureC: 25,
        humidityPercent: 60
      }
      components.addComponent(dhtConfig)

      const state = components.getDhtState('dht_1')
      expect(state.temperatureC).toBe(25)
      // 25°C = (25 * 9/5) + 32 = 77°F
      expect(state.temperatureF).toBe(77)
      expect(state.humidityPercent).toBe(60)

      expect(components.getDhtMetricByPin('4', 'DHT11', 'TEMP_C')).toBe(25)
      expect(components.getDhtMetricByPin('4', 'DHT11', 'TEMP_F')).toBe(77)
      expect(components.getDhtMetricByPin('4', 'DHT11', 'HUMIDITY')).toBe(60)
    })

    it('enforces sensor model limits for DHT11 vs DHT22', () => {
      components.addComponent({
        id: 'dht_11',
        type: 'dht',
        name: 'Indoor DHT11',
        pin: '4',
        model: 'DHT11',
        temperatureC: 20,
        humidityPercent: 50
      })

      // DHT11 cannot read negative temperatures (clamped to 0..50°C)
      components.setDhtValues('dht_11', -15, 10, 'DHT11')
      const clamped11 = components.getDhtState('dht_11')
      expect(clamped11.temperatureC).toBe(0)
      expect(clamped11.humidityPercent).toBe(20) // min 20% for DHT11

      // DHT22 supports sub-zero temperatures (-40..80°C)
      components.addComponent({
        id: 'dht_22',
        type: 'dht',
        name: 'Freezer DHT22',
        pin: '5',
        model: 'DHT22',
        temperatureC: 20,
        humidityPercent: 50
      })
      components.setDhtValues('dht_22', -18.5, 85, 'DHT22')
      const clamped22 = components.getDhtState('dht_22')
      expect(clamped22.temperatureC).toBe(-18.5)
      expect(clamped22.humidityPercent).toBe(85)
    })
  })

  // -------------------------------------------------------------------------
  // 5. End-to-End Simulation Execution with Program Logic
  // -------------------------------------------------------------------------
  describe('End-to-End Execution with Program Logic', () => {
    it('executes obstacle avoidance logic using Ultrasonic sensor to control an LED', () => {
      // Hardware setup: Sonar on D9/D10, LED on D13
      engine.components.addComponent({
        id: 'us_front',
        type: 'ultrasonic',
        name: 'Front Sonar',
        trigPin: '9',
        echoPin: '10',
        distanceCm: 100 // starts far away (no obstacle)
      })
      engine.components.addComponent({
        id: 'led_warn',
        type: 'led',
        name: 'Warning LED',
        pin: '13'
      })

      // Program: IF distance < 30 THEN LED = HIGH ELSE LED = LOW
      const program: CompiledSimulationProgram = {
        boardId: 'arduino_uno',
        setup: [
          { op: 'PIN_MODE', pin: '13', mode: 'OUTPUT' }
        ],
        loop: [
          {
            op: 'IF_BRANCH',
            conditionExpr: {
              type: 'binary_op',
              op: 'LT',
              left: { type: 'read_ultrasonic', trigPin: '9', echoPin: '10' },
              right: { type: 'literal_number', value: 30 }
            },
            thenBody: [
              { op: 'DIGITAL_WRITE', pin: '13', valueExpr: { type: 'literal_number', value: 1 } }
            ],
            elseBody: [
              { op: 'DIGITAL_WRITE', pin: '13', valueExpr: { type: 'literal_number', value: 0 } }
            ]
          }
        ],
        diagnostics: [],
        blockCount: 4
      }

      engine.loadDirectProgram(program)
      engine.step()

      // Far away (100 cm): LED should be OFF
      expect(engine.board.digitalRead('13')).toBe(0)
      expect(engine.components.getLedState('led_warn').isOn).toBe(false)

      // Object moves close (15 cm): LED should turn ON
      engine.components.setUltrasonicDistance('us_front', 15)
      engine.step()
      expect(engine.board.digitalRead('13')).toBe(1)
      expect(engine.components.getLedState('led_warn').isOn).toBe(true)

      // Object retreats (50 cm): LED turns OFF
      engine.components.setUltrasonicDistance('us_front', 50)
      engine.step()
      expect(engine.board.digitalRead('13')).toBe(0)
      expect(engine.components.getLedState('led_warn').isOn).toBe(false)
    })

    it('executes motion-activated light logic using PIR motion sensor', () => {
      engine.components.addComponent({
        id: 'pir_front',
        type: 'pir',
        name: 'Security PIR',
        pin: '2',
        motionDetected: false
      })
      engine.components.addComponent({
        id: 'led_sec',
        type: 'led',
        name: 'Security Light',
        pin: '12'
      })

      const program: CompiledSimulationProgram = {
        boardId: 'arduino_uno',
        setup: [{ op: 'PIN_MODE', pin: '12', mode: 'OUTPUT' }],
        loop: [
          {
            op: 'IF_BRANCH',
            conditionExpr: { type: 'read_pir', pin: '2' },
            thenBody: [
              { op: 'DIGITAL_WRITE', pin: '12', valueExpr: { type: 'literal_number', value: 1 } }
            ],
            elseBody: [
              { op: 'DIGITAL_WRITE', pin: '12', valueExpr: { type: 'literal_number', value: 0 } }
            ]
          }
        ],
        diagnostics: [],
        blockCount: 3
      }

      engine.loadDirectProgram(program)
      engine.step()

      // Idle: Light OFF
      expect(engine.board.digitalRead('12')).toBe(0)

      // Motion detected: Light turns ON
      engine.components.setPirMotion('pir_front', true)
      engine.step()
      expect(engine.board.digitalRead('12')).toBe(1)
      expect(engine.components.getLedState('led_sec').isOn).toBe(true)

      // Motion clears: Light turns OFF
      engine.components.setPirMotion('pir_front', false)
      engine.step()
      expect(engine.board.digitalRead('12')).toBe(0)
    })

    it('executes smart thermostat logic using DHT sensor', () => {
      engine.components.addComponent({
        id: 'dht_room',
        type: 'dht',
        name: 'Room DHT',
        pin: '4',
        model: 'DHT11',
        temperatureC: 22,
        humidityPercent: 45
      })
      engine.components.addComponent({
        id: 'fan_relay',
        type: 'led', // Using LED to represent fan active indicator
        name: 'Fan LED',
        pin: '8'
      })

      // IF Temp > 28°C THEN Fan = ON ELSE Fan = OFF
      const program: CompiledSimulationProgram = {
        boardId: 'arduino_uno',
        setup: [{ op: 'PIN_MODE', pin: '8', mode: 'OUTPUT' }],
        loop: [
          {
            op: 'IF_BRANCH',
            conditionExpr: {
              type: 'binary_op',
              op: 'GT',
              left: { type: 'read_dht', pin: '4', model: 'DHT11', metric: 'TEMP_C' },
              right: { type: 'literal_number', value: 28 }
            },
            thenBody: [
              { op: 'DIGITAL_WRITE', pin: '8', valueExpr: { type: 'literal_number', value: 1 } }
            ],
            elseBody: [
              { op: 'DIGITAL_WRITE', pin: '8', valueExpr: { type: 'literal_number', value: 0 } }
            ]
          }
        ],
        diagnostics: [],
        blockCount: 4
      }

      engine.loadDirectProgram(program)
      engine.step()

      // 22°C: Fan OFF
      expect(engine.board.digitalRead('8')).toBe(0)

      // Heatwave: 32°C -> Fan turns ON
      engine.components.setDhtValues('dht_room', 32, 50)
      engine.step()
      expect(engine.board.digitalRead('8')).toBe(1)
      expect(engine.components.getLedState('fan_relay').isOn).toBe(true)
    })

    it('executes automatic night light logic using LDR photoresistor', () => {
      engine.components.addComponent({
        id: 'ldr_street',
        type: 'ldr',
        name: 'Street LDR',
        pin: 'A0',
        lux: 600 // Bright daylight
      })
      engine.components.addComponent({
        id: 'lamp',
        type: 'led',
        name: 'Street Lamp',
        pin: '11'
      })

      // IF LDR Light Level < 30% THEN Lamp = ON ELSE Lamp = OFF
      const program: CompiledSimulationProgram = {
        boardId: 'arduino_uno',
        setup: [{ op: 'PIN_MODE', pin: '11', mode: 'OUTPUT' }],
        loop: [
          {
            op: 'IF_BRANCH',
            conditionExpr: {
              type: 'binary_op',
              op: 'LT',
              left: { type: 'read_ldr', pin: 'A0', mode: 'PERCENT' },
              right: { type: 'literal_number', value: 30 }
            },
            thenBody: [
              { op: 'DIGITAL_WRITE', pin: '11', valueExpr: { type: 'literal_number', value: 1 } }
            ],
            elseBody: [
              { op: 'DIGITAL_WRITE', pin: '11', valueExpr: { type: 'literal_number', value: 0 } }
            ]
          }
        ],
        diagnostics: [],
        blockCount: 4
      }

      engine.loadDirectProgram(program)
      engine.step()

      // Daylight (600 Lux): Lamp OFF
      expect(engine.board.digitalRead('11')).toBe(0)

      // Night falls (20 Lux): Lamp turns ON
      engine.components.setLdrLux('ldr_street', 20)
      engine.step()
      expect(engine.board.digitalRead('11')).toBe(1)
      expect(engine.components.getLedState('lamp').isOn).toBe(true)
    })

    it('translates serialized Blockly AST sensor blocks into running logic', () => {
      // Test DHT sensor block + serial print
      engine.components.addComponent({
        id: 'dht_field',
        type: 'dht',
        name: 'Field DHT',
        pin: '2',
        model: 'DHT22',
        temperatureC: 28.5,
        humidityPercent: 72
      })

      const compiled = engine.loadProgram({
        blocks: {
          blocks: [
            {
              type: 'serial_print',
              fields: { NEWLINE: true },
              inputs: {
                CONTENT: {
                  block: {
                    type: 'sensor_dht',
                    fields: {
                      MODEL: 'DHT22',
                      PIN: '2',
                      METRIC: 'TEMP_C'
                    }
                  }
                }
              }
            }
          ]
        }
      })

      expect(compiled.diagnostics.length).toBe(0)
      engine.step()

      const entries = engine.serial.getEntries()
      expect(entries.length).toBe(1)
      expect(entries[0].text).toBe('28.5')
    })
  })
})

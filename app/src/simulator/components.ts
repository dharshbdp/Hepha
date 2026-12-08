/**
 * Virtual Components — Stateful Virtual Hardware Peripheral Models
 * Models LEDs, Push Buttons, Potentiometers, Ultrasonic Rangefinders,
 * PIR Motion Sensors, LDR Ambient Light Sensors, DHT11/DHT22 Sensors,
 * Servo Motors, Relays, RGB LEDs, Buzzers, and DC Motors connected to VirtualBoard.
 */

import type {
  VirtualComponentConfig,
  VirtualLedConfig,
  VirtualButtonConfig,
  VirtualPotentiometerConfig,
  VirtualDigitalSensorConfig,
  VirtualAnalogSensorConfig,
  VirtualUltrasonicConfig,
  VirtualPirConfig,
  VirtualLdrConfig,
  VirtualDhtConfig,
  VirtualServoConfig,
  VirtualRelayConfig,
  VirtualRgbLedConfig,
  VirtualBuzzerConfig,
  VirtualDcMotorConfig,
  VirtualResistorConfig,
  DhtModel,
  DhtMetric,
  DigitalValue,
  ButtonPullMode,
  SimulationDiagnostic
} from './types'
import type { VirtualBoard } from './virtualBoard'

const EIA_DIGIT_COLORS = [
  '#18181b', // 0 Black
  '#78350f', // 1 Brown
  '#dc2626', // 2 Red
  '#ea580c', // 3 Orange
  '#eab308', // 4 Yellow
  '#16a34a', // 5 Green
  '#2563eb', // 6 Blue
  '#9333ea', // 7 Violet
  '#71717a', // 8 Grey
  '#f4f4f5'  // 9 White
]

/**
 * Computes standard 4-band EIA resistor colors from resistance in Ohms.
 */
export function getResistorColorBands(ohms: number): [string, string, string, string] {
  const safeOhms = Math.max(1, ohms)
  if (safeOhms < 10) {
    const val = Math.round(safeOhms * 10)
    const d1 = Math.floor(val / 10) % 10
    const d2 = val % 10
    return [EIA_DIGIT_COLORS[d1], EIA_DIGIT_COLORS[d2], '#ca8a04', '#ca8a04'] // Gold multiplier 0.1
  }
  const exp = Math.floor(Math.log10(safeOhms)) - 1
  const scaled = Math.round(safeOhms / Math.pow(10, Math.max(0, exp)))
  const d1 = Math.floor(scaled / 10) % 10
  const d2 = scaled % 10
  const mult = Math.max(0, Math.min(9, exp))
  return [
    EIA_DIGIT_COLORS[d1] || '#78350f',
    EIA_DIGIT_COLORS[d2] || '#18181b',
    EIA_DIGIT_COLORS[mult] || '#dc2626',
    '#ca8a04' // Gold +/- 5%
  ]
}

export function formatResistanceOhms(ohms: number): string {
  if (ohms >= 1_000_000) {
    const m = ohms / 1_000_000
    return `${Number.isInteger(m) ? m : m.toFixed(1)} MΩ`
  }
  if (ohms >= 1_000) {
    const k = ohms / 1_000
    return `${Number.isInteger(k) ? k : k.toFixed(1)} kΩ`
  }
  return `${Math.round(ohms)} Ω`
}

export interface ComponentStateUpdate {
  componentId: string
  state: Record<string, unknown>
}

export type ComponentUpdateListener = (update: ComponentStateUpdate) => void

export class VirtualComponentRegistry {
  private components: Map<string, VirtualComponentConfig> = new Map()
  private board: VirtualBoard
  private listeners: ComponentUpdateListener[] = []

  // Component-specific runtime states
  private buttonStates: Map<string, boolean> = new Map() // true = pressed
  private potValues: Map<string, number> = new Map() // 0 - 1023
  private digitalSensorStates: Map<string, boolean> = new Map()
  private analogSensorValues: Map<string, number> = new Map()
  private ultrasonicDistances: Map<string, number> = new Map() // in cm
  private pirStates: Map<string, boolean> = new Map() // true = motion detected
  private pirTimers: Map<string, ReturnType<typeof setTimeout>> = new Map()
  private ldrLuxValues: Map<string, number> = new Map() // in lux (0 - 1000)
  private dhtStates: Map<string, { model: DhtModel; temperatureC: number; humidityPercent: number }> =
    new Map()

  // v0.4 Actuators, Sound & Color states
  private servoAngles: Map<string, number> = new Map() // 0 - 180 degrees
  private relayStates: Map<string, boolean> = new Map() // true = energized / closed
  private buzzerStates: Map<string, { isPlaying: boolean; frequencyHz: number }> = new Map()
  private dcMotorStates: Map<
    string,
    { speed: number; direction: 'forward' | 'reverse' | 'stopped' }
  > = new Map()
  private neoPixelStripColors: Map<string, Map<number, { r: number; g: number; b: number }>> =
    new Map()
  private resistorValues: Map<string, number> = new Map()

  constructor(board: VirtualBoard) {
    this.board = board
  }

  public subscribe(listener: ComponentUpdateListener): () => void {
    this.listeners.push(listener)
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener)
    }
  }

  private notify(componentId: string, state: Record<string, unknown>): void {
    for (const listener of this.listeners) {
      listener({ componentId, state })
    }
  }

  public addComponent(config: VirtualComponentConfig): void {
    this.components.set(config.id, { ...config })
    this.initializeComponentState(config)
  }

  public removeComponent(componentId: string): void {
    const timer = this.pirTimers.get(componentId)
    if (timer) {
      clearTimeout(timer)
      this.pirTimers.delete(componentId)
    }

    const comp = this.components.get(componentId)
    if (comp) {
      if ('pin' in comp && typeof (comp as { pin?: string }).pin === 'string') {
        this.board.clearExternalInput((comp as { pin: string }).pin)
      } else if (comp.type === 'ultrasonic') {
        const us = comp as VirtualUltrasonicConfig
        this.board.clearExternalInput(us.trigPin)
        this.board.clearExternalInput(us.echoPin)
      } else if (comp.type === 'rgb_led') {
        const rgb = comp as VirtualRgbLedConfig
        this.board.clearExternalInput(rgb.redPin)
        this.board.clearExternalInput(rgb.greenPin)
        this.board.clearExternalInput(rgb.bluePin)
      } else if (comp.type === 'dc_motor') {
        const motor = comp as VirtualDcMotorConfig
        this.board.clearExternalInput(motor.enablePin)
        if (motor.in1Pin) this.board.clearExternalInput(motor.in1Pin)
        if (motor.in2Pin) this.board.clearExternalInput(motor.in2Pin)
      }
    }
    this.components.delete(componentId)
    this.buttonStates.delete(componentId)
    this.potValues.delete(componentId)
    this.digitalSensorStates.delete(componentId)
    this.analogSensorValues.delete(componentId)
    this.ultrasonicDistances.delete(componentId)
    this.pirStates.delete(componentId)
    this.ldrLuxValues.delete(componentId)
    this.dhtStates.delete(componentId)
    this.servoAngles.delete(componentId)
    this.relayStates.delete(componentId)
    this.buzzerStates.delete(componentId)
    this.dcMotorStates.delete(componentId)
    this.resistorValues.delete(componentId)
  }

  public getComponent(componentId: string): VirtualComponentConfig | undefined {
    return this.components.get(componentId)
  }

  public getAllComponents(): VirtualComponentConfig[] {
    return Array.from(this.components.values())
  }

  public clear(): void {
    for (const timer of this.pirTimers.values()) {
      clearTimeout(timer)
    }
    this.pirTimers.clear()

    for (const comp of this.components.values()) {
      if ('pin' in comp && typeof (comp as { pin?: string }).pin === 'string') {
        this.board.clearExternalInput((comp as { pin: string }).pin)
      } else if (comp.type === 'ultrasonic') {
        const us = comp as VirtualUltrasonicConfig
        this.board.clearExternalInput(us.trigPin)
        this.board.clearExternalInput(us.echoPin)
      }
    }
    this.components.clear()
    this.buttonStates.clear()
    this.potValues.clear()
    this.digitalSensorStates.clear()
    this.analogSensorValues.clear()
    this.ultrasonicDistances.clear()
    this.pirStates.clear()
    this.ldrLuxValues.clear()
    this.dhtStates.clear()
    this.servoAngles.clear()
    this.relayStates.clear()
    this.buzzerStates.clear()
    this.dcMotorStates.clear()
    this.neoPixelStripColors.clear()
    this.resistorValues.clear()
  }

  private initializeComponentState(config: VirtualComponentConfig): void {
    switch (config.type) {
      case 'led':
        break

      case 'button': {
        const btn = config as VirtualButtonConfig
        this.buttonStates.set(btn.id, false)
        this.applyButtonState(btn, false)
        break
      }

      case 'potentiometer': {
        const pot = config as VirtualPotentiometerConfig
        const val =
          pot.currentValue !== undefined
            ? Math.max(0, Math.min(1023, Math.round(pot.currentValue)))
            : 512
        this.potValues.set(pot.id, val)
        this.board.setExternalInput(pot.pin, { analog: val })
        break
      }

      case 'digital_sensor': {
        const ds = config as VirtualDigitalSensorConfig
        this.digitalSensorStates.set(ds.id, false)
        const digVal: DigitalValue = ds.activeHigh === false ? 1 : 0
        this.board.setExternalInput(ds.pin, { digital: digVal })
        break
      }

      case 'analog_sensor': {
        const as = config as VirtualAnalogSensorConfig
        const val =
          as.currentValue !== undefined
            ? Math.max(0, Math.min(1023, Math.round(as.currentValue)))
            : 300
        this.analogSensorValues.set(as.id, val)
        this.board.setExternalInput(as.pin, { analog: val })
        break
      }

      case 'ultrasonic': {
        const us = config as VirtualUltrasonicConfig
        const dist = us.distanceCm !== undefined ? Math.max(2, Math.min(400, us.distanceCm)) : 50
        this.ultrasonicDistances.set(us.id, dist)
        break
      }

      case 'pir': {
        const pir = config as VirtualPirConfig
        const motion = pir.motionDetected ?? false
        this.pirStates.set(pir.id, motion)
        this.board.setExternalInput(pir.pin, { digital: motion ? 1 : 0 })
        break
      }

      case 'ldr': {
        const ldr = config as VirtualLdrConfig
        const lux = ldr.lux !== undefined ? Math.max(0, Math.min(1000, ldr.lux)) : 300
        this.ldrLuxValues.set(ldr.id, lux)
        const adc = this.calculateLdrAdc(lux, ldr.pullDownResistorOhms)
        this.board.setExternalInput(ldr.pin, { analog: adc })
        break
      }

      case 'dht': {
        const dht = config as VirtualDhtConfig
        const model = dht.model || 'DHT11'
        const temp =
          dht.temperatureC !== undefined
            ? dht.temperatureC
            : model === 'DHT11'
              ? 24
              : 22.5
        const hum = dht.humidityPercent !== undefined ? dht.humidityPercent : 50
        this.dhtStates.set(dht.id, {
          model,
          temperatureC: temp,
          humidityPercent: hum
        })
        break
      }

      case 'servo': {
        const servo = config as VirtualServoConfig
        const angle = servo.currentAngle !== undefined ? Math.max(0, Math.min(180, servo.currentAngle)) : 90
        this.servoAngles.set(servo.id, angle)
        break
      }

      case 'relay': {
        const relay = config as VirtualRelayConfig
        const energized = relay.isEnergized ?? false
        this.relayStates.set(relay.id, energized)
        break
      }

      case 'rgb_led':
        break

      case 'buzzer': {
        const bz = config as VirtualBuzzerConfig
        this.buzzerStates.set(bz.id, {
          isPlaying: bz.isPlaying ?? false,
          frequencyHz: bz.frequencyHz ?? 2000
        })
        break
      }

      case 'dc_motor': {
        const motor = config as VirtualDcMotorConfig
        this.dcMotorStates.set(motor.id, {
          speed: motor.speed ?? 0,
          direction: motor.direction ?? 'stopped'
        })
        break
      }

      case 'resistor': {
        const res = config as VirtualResistorConfig
        const ohms = res.resistanceOhms > 0 ? res.resistanceOhms : 220
        this.resistorValues.set(res.id, ohms)
        break
      }
    }
  }

  // -----------------------------------------------------------------------
  // Interactive User Actions: Push Button
  // -----------------------------------------------------------------------

  public setButtonPressed(componentId: string, pressed: boolean): void {
    const comp = this.components.get(componentId)
    if (!comp || comp.type !== 'button') return
    const btn = comp as VirtualButtonConfig
    this.buttonStates.set(btn.id, pressed)
    this.applyButtonState(btn, pressed)
    this.notify(componentId, { pressed })
  }

  private applyButtonState(btn: VirtualButtonConfig, pressed: boolean): void {
    const pullMode: ButtonPullMode =
      btn.pullMode ?? (btn.activeLow === false ? 'pulldown' : 'pullup')
    const digVal: DigitalValue = pullMode === 'pulldown' ? (pressed ? 1 : 0) : pressed ? 0 : 1
    this.board.setExternalInput(btn.pin, { digital: digVal })
  }

  public isButtonPressed(componentId: string): boolean {
    return this.buttonStates.get(componentId) || false
  }

  public getButtonElectricalState(componentId: string): {
    pressed: boolean
    digitalValue: DigitalValue
    voltage: number
    pullMode: ButtonPullMode
  } {
    const comp = this.components.get(componentId)
    if (!comp || comp.type !== 'button') {
      return { pressed: false, digitalValue: 0, voltage: 0, pullMode: 'pullup' }
    }
    const btn = comp as VirtualButtonConfig
    const pressed = this.buttonStates.get(componentId) || false
    const pullMode: ButtonPullMode =
      btn.pullMode ?? (btn.activeLow === false ? 'pulldown' : 'pullup')
    const digVal: DigitalValue = pullMode === 'pulldown' ? (pressed ? 1 : 0) : pressed ? 0 : 1
    const voltage = digVal === 1 ? this.board.capabilities.voltage : 0
    return { pressed, digitalValue: digVal, voltage, pullMode }
  }

  // -----------------------------------------------------------------------
  // Interactive User Actions: Potentiometer
  // -----------------------------------------------------------------------

  public setPotentiometerValue(componentId: string, value: number): void {
    const comp = this.components.get(componentId)
    if (!comp || comp.type !== 'potentiometer') return
    const pot = comp as VirtualPotentiometerConfig
    const clamped = Math.max(0, Math.min(1023, Math.round(value)))
    this.potValues.set(pot.id, clamped)
    this.board.setExternalInput(pot.pin, { analog: clamped })
    const voltage = this.board.calculateVoltage(clamped)
    this.notify(componentId, {
      value: clamped,
      voltage
    })
  }

  public getPotentiometerValue(componentId: string): number {
    return this.potValues.get(componentId) ?? 512
  }

  public getPotentiometerState(componentId: string): {
    value: number
    voltage: number
    percentage: number
  } {
    const val = this.potValues.get(componentId) ?? 512
    const voltage = this.board.calculateVoltage(val)
    const percentage = Math.round((val / 1023) * 100)
    return { value: val, voltage, percentage }
  }

  // -----------------------------------------------------------------------
  // Interactive User Actions: Ultrasonic Sensor (HC-SR04)
  // -----------------------------------------------------------------------

  public setUltrasonicDistance(componentId: string, distanceCm: number): void {
    const comp = this.components.get(componentId)
    if (!comp || comp.type !== 'ultrasonic') return
    const clamped = Math.max(2, Math.min(400, Math.round(distanceCm)))
    this.ultrasonicDistances.set(componentId, clamped)
    const echoDurationUs = this.getUltrasonicEchoDurationUs(clamped)
    this.notify(componentId, { distanceCm: clamped, echoDurationUs })
  }

  public getUltrasonicDistance(componentId: string): number {
    return this.ultrasonicDistances.get(componentId) ?? 50
  }

  public getUltrasonicDistanceByPins(trigPin: string, echoPin: string): number {
    const normTrig = this.board.normalizePinId(trigPin)
    const normEcho = this.board.normalizePinId(echoPin)

    for (const comp of this.components.values()) {
      if (comp.type === 'ultrasonic') {
        const us = comp as VirtualUltrasonicConfig
        if (
          this.board.normalizePinId(us.trigPin) === normTrig &&
          this.board.normalizePinId(us.echoPin) === normEcho
        ) {
          return this.ultrasonicDistances.get(us.id) ?? 50
        }
      }
    }
    return 50
  }

  public getUltrasonicEchoDurationUs(distanceCm: number): number {
    return Math.round(distanceCm * 58.2)
  }

  // -----------------------------------------------------------------------
  // Interactive User Actions: PIR Motion Sensor
  // -----------------------------------------------------------------------

  public setPirMotion(componentId: string, motionDetected: boolean): void {
    const comp = this.components.get(componentId)
    if (!comp || comp.type !== 'pir') return
    const pir = comp as VirtualPirConfig
    this.pirStates.set(componentId, motionDetected)
    this.board.setExternalInput(pir.pin, { digital: motionDetected ? 1 : 0 })
    this.notify(componentId, { motionDetected, pin: pir.pin })
  }

  public isPirMotionDetected(componentId: string): boolean {
    return this.pirStates.get(componentId) ?? false
  }

  public isPirMotionDetectedByPin(pin: string): boolean {
    const normPin = this.board.normalizePinId(pin)
    for (const comp of this.components.values()) {
      if (comp.type === 'pir') {
        const pir = comp as VirtualPirConfig
        if (this.board.normalizePinId(pir.pin) === normPin) {
          return this.pirStates.get(pir.id) ?? false
        }
      }
    }
    return this.board.digitalRead(pin) === 1
  }

  public triggerPirMotionPulse(componentId: string, durationMs = 3000): void {
    this.setPirMotion(componentId, true)

    const prev = this.pirTimers.get(componentId)
    if (prev) clearTimeout(prev)

    const timer = setTimeout(() => {
      this.setPirMotion(componentId, false)
      this.pirTimers.delete(componentId)
    }, durationMs)

    this.pirTimers.set(componentId, timer)
  }

  public getPirState(componentId: string): { motionDetected: boolean; pin: string } {
    const comp = this.components.get(componentId)
    const pin = comp && 'pin' in comp ? (comp as { pin: string }).pin : '2'
    return {
      motionDetected: this.pirStates.get(componentId) ?? false,
      pin
    }
  }

  // -----------------------------------------------------------------------
  // Interactive User Actions: LDR Ambient Light Sensor
  // -----------------------------------------------------------------------

  public calculateLdrAdc(lux: number, pullDownOhms = 10000): number {
    const clampedLux = Math.max(0, Math.min(1000, lux))
    const rLdr = Math.max(100, Math.round(500000 / (clampedLux + 0.1)))
    const vOut = 5.0 * (pullDownOhms / (pullDownOhms + rLdr))
    return Math.min(1023, Math.max(0, Math.round((vOut / 5.0) * 1023)))
  }

  public setLdrLux(componentId: string, lux: number): void {
    const comp = this.components.get(componentId)
    if (!comp || comp.type !== 'ldr') return
    const ldr = comp as VirtualLdrConfig
    const clamped = Math.max(0, Math.min(1000, Math.round(lux)))
    this.ldrLuxValues.set(componentId, clamped)
    const adc = this.calculateLdrAdc(clamped, ldr.pullDownResistorOhms)
    this.board.setExternalInput(ldr.pin, { analog: adc })
    const voltage = this.board.calculateVoltage(adc)
    const percent = Math.round((adc / 1023) * 100)
    this.notify(componentId, { lux: clamped, adc, voltage, percent })
  }

  public getLdrLux(componentId: string): number {
    return this.ldrLuxValues.get(componentId) ?? 300
  }

  public getLdrState(componentId: string): {
    lux: number
    adc: number
    voltage: number
    percentage: number
    pin: string
  } {
    const comp = this.components.get(componentId)
    const pin = comp && 'pin' in comp ? (comp as { pin: string }).pin : 'A0'
    const lux = this.ldrLuxValues.get(componentId) ?? 300
    const pullDown = (comp as VirtualLdrConfig)?.pullDownResistorOhms ?? 10000
    const adc = this.calculateLdrAdc(lux, pullDown)
    const voltage = this.board.calculateVoltage(adc)
    const percentage = Math.round((adc / 1023) * 100)
    return { lux, adc, voltage, percentage, pin }
  }

  public getLdrMetricByPin(pin: string, mode: 'RAW' | 'PERCENT'): number {
    const normPin = this.board.normalizePinId(pin)
    for (const comp of this.components.values()) {
      if (comp.type === 'ldr') {
        const ldr = comp as VirtualLdrConfig
        if (this.board.normalizePinId(ldr.pin) === normPin) {
          const state = this.getLdrState(ldr.id)
          return mode === 'PERCENT' ? state.percentage : state.adc
        }
      }
    }
    const raw = this.board.analogRead(pin)
    return mode === 'PERCENT' ? Math.round((raw / 1023) * 100) : raw
  }

  // -----------------------------------------------------------------------
  // Interactive User Actions: DHT11 / DHT22 Sensor
  // -----------------------------------------------------------------------

  public setDhtValues(
    componentId: string,
    temperatureC: number,
    humidityPercent: number,
    model?: DhtModel
  ): void {
    const comp = this.components.get(componentId)
    if (!comp || comp.type !== 'dht') return
    const dht = comp as VirtualDhtConfig
    const m = model || dht.model || 'DHT11'

    const clampedTemp =
      m === 'DHT11'
        ? Math.max(0, Math.min(50, Math.round(temperatureC)))
        : Math.max(-40, Math.min(80, Math.round(temperatureC * 10) / 10))
    const clampedHum =
      m === 'DHT11'
        ? Math.max(20, Math.min(90, Math.round(humidityPercent)))
        : Math.max(0, Math.min(100, Math.round(humidityPercent * 10) / 10))

    this.dhtStates.set(componentId, {
      model: m,
      temperatureC: clampedTemp,
      humidityPercent: clampedHum
    })

    const tempF = Math.round(((clampedTemp * 9) / 5 + 32) * 10) / 10
    this.notify(componentId, {
      model: m,
      temperatureC: clampedTemp,
      temperatureF: tempF,
      humidityPercent: clampedHum
    })
  }

  public getDhtState(componentId: string): {
    model: DhtModel
    temperatureC: number
    temperatureF: number
    humidityPercent: number
    pin: string
  } {
    const comp = this.components.get(componentId)
    const pin = comp && 'pin' in comp ? (comp as { pin: string }).pin : '2'
    const cur = this.dhtStates.get(componentId) ?? {
      model: 'DHT11',
      temperatureC: 24,
      humidityPercent: 50
    }
    const tempF = Math.round(((cur.temperatureC * 9) / 5 + 32) * 10) / 10
    return {
      model: cur.model,
      temperatureC: cur.temperatureC,
      temperatureF: tempF,
      humidityPercent: cur.humidityPercent,
      pin
    }
  }

  public getDhtMetricByPin(pin: string, _model: DhtModel, metric: DhtMetric): number {
    const normPin = this.board.normalizePinId(pin)
    for (const comp of this.components.values()) {
      if (comp.type === 'dht') {
        const dht = comp as VirtualDhtConfig
        if (this.board.normalizePinId(dht.pin) === normPin) {
          const state = this.getDhtState(dht.id)
          if (metric === 'TEMP_C') return state.temperatureC
          if (metric === 'TEMP_F') return state.temperatureF
          if (metric === 'HUMIDITY') return state.humidityPercent
        }
      }
    }
    if (metric === 'TEMP_C') return 24
    if (metric === 'TEMP_F') return 75.2
    return 50
  }

  // -----------------------------------------------------------------------
  // v0.4 Actuators: Servo Motor
  // -----------------------------------------------------------------------

  public setServoAngle(componentId: string, angle: number): void {
    const comp = this.components.get(componentId)
    if (!comp || comp.type !== 'servo') return
    const clamped = Math.max(0, Math.min(180, Math.round(angle)))
    this.servoAngles.set(componentId, clamped)
    this.notify(componentId, { angle: clamped })
  }

  public updateServoAngleByPin(pin: string, angle: number): void {
    const norm = this.board.normalizePinId(pin)
    for (const comp of this.components.values()) {
      if (comp.type === 'servo') {
        const s = comp as VirtualServoConfig
        if (this.board.normalizePinId(s.pin) === norm) {
          const clamped = Math.max(0, Math.min(180, Math.round(angle)))
          this.servoAngles.set(s.id, clamped)
          this.notify(s.id, { angle: clamped })
        }
      }
    }
  }

  public getServoAngle(componentId: string): number {
    return this.servoAngles.get(componentId) ?? 90
  }

  public getServoState(componentId: string): { angle: number; pin: string; pulseUs: number } {
    const comp = this.components.get(componentId)
    const pin = comp && 'pin' in comp ? (comp as { pin: string }).pin : '9'
    const angle = this.servoAngles.get(componentId) ?? 90
    // Pulse width: 544 us (0 deg) to 2400 us (180 deg)
    const pulseUs = Math.round(544 + (angle / 180) * (2400 - 544))
    return { angle, pin, pulseUs }
  }

  // -----------------------------------------------------------------------
  // v0.4 Actuators: Relay Switch
  // -----------------------------------------------------------------------

  public setRelayEnergized(componentId: string, energized: boolean): void {
    const comp = this.components.get(componentId)
    if (!comp || comp.type !== 'relay') return
    const r = comp as VirtualRelayConfig
    this.relayStates.set(componentId, energized)
    const digVal: DigitalValue = r.activeLow ? (energized ? 0 : 1) : (energized ? 1 : 0)
    this.board.digitalWrite(r.pin, digVal)
    this.notify(componentId, { isEnergized: energized })
  }

  public updateRelayStateByPin(pin: string, digitalVal: DigitalValue): void {
    const norm = this.board.normalizePinId(pin)
    for (const comp of this.components.values()) {
      if (comp.type === 'relay') {
        const r = comp as VirtualRelayConfig
        if (this.board.normalizePinId(r.pin) === norm) {
          const isEnergized = r.activeLow ? digitalVal === 0 : digitalVal === 1
          this.relayStates.set(r.id, isEnergized)
          this.notify(r.id, { isEnergized })
        }
      }
    }
  }

  public isRelayEnergized(componentId: string): boolean {
    const comp = this.components.get(componentId)
    if (!comp || comp.type !== 'relay') return false
    const r = comp as VirtualRelayConfig
    if (this.relayStates.has(componentId)) {
      return this.relayStates.get(componentId) ?? false
    }
    const pinState = this.board.getPin(r.pin)
    if (pinState) {
      return r.activeLow ? pinState.digitalValue === 0 : pinState.digitalValue === 1
    }
    return false
  }

  public getRelayState(componentId: string): {
    isEnergized: boolean
    pin: string
    contactState: 'CLOSED' | 'OPEN'
    contactNC: 'closed' | 'open'
    contactNO: 'closed' | 'open'
    voltage: number
  } {
    const comp = this.components.get(componentId)
    const pin = comp && 'pin' in comp ? (comp as { pin: string }).pin : '7'
    const isEnergized = this.isRelayEnergized(componentId)
    const pinObj = this.board.getPin(pin)
    const voltage = pinObj ? (pinObj.digitalValue === 1 ? this.board.capabilities.voltage : 0) : 0
    return {
      isEnergized,
      pin,
      contactState: isEnergized ? 'CLOSED' : 'OPEN',
      contactNC: isEnergized ? 'open' : 'closed',
      contactNO: isEnergized ? 'closed' : 'open',
      voltage
    }
  }

  // -----------------------------------------------------------------------
  // v0.4 Outputs: RGB LED (3-Channel PWM & NeoPixel)
  // -----------------------------------------------------------------------

  public setRgbLedColor(componentId: string, r: number, g: number, b: number): void {
    const comp = this.components.get(componentId)
    if (!comp || comp.type !== 'rgb_led') return
    const rgb = comp as VirtualRgbLedConfig
    const cr = Math.max(0, Math.min(255, Math.round(r)))
    const cg = Math.max(0, Math.min(255, Math.round(g)))
    const cb = Math.max(0, Math.min(255, Math.round(b)))

    const writeR = rgb.commonAnode ? 255 - cr : cr
    const writeG = rgb.commonAnode ? 255 - cg : cg
    const writeB = rgb.commonAnode ? 255 - cb : cb

    this.board.analogWrite(rgb.redPin, writeR)
    this.board.analogWrite(rgb.greenPin, writeG)
    this.board.analogWrite(rgb.bluePin, writeB)
    this.notify(componentId, { r: cr, g: cg, b: cb })
  }

  public getRgbLedState(componentId: string): {
    r: number
    g: number
    b: number
    hex: string
    isOn: boolean
    redPin: string
    greenPin: string
    bluePin: string
  } {
    const comp = this.components.get(componentId)
    if (!comp || comp.type !== 'rgb_led') {
      return { r: 0, g: 0, b: 0, hex: '#000000', isOn: false, redPin: '9', greenPin: '10', bluePin: '11' }
    }
    const rgb = comp as VirtualRgbLedConfig

    const getPinVal = (pin: string): number => {
      const pinObj = this.board.getPin(pin)
      if (!pinObj) return 0
      if (pinObj.pwmValue > 0) return pinObj.pwmValue
      return pinObj.digitalValue === 1 ? 255 : 0
    }

    let r = getPinVal(rgb.redPin)
    let g = getPinVal(rgb.greenPin)
    let b = getPinVal(rgb.bluePin)

    if (rgb.commonAnode) {
      r = 255 - r
      g = 255 - g
      b = 255 - b
    }

    const hex = `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`
    const isOn = r > 0 || g > 0 || b > 0

    return {
      r,
      g,
      b,
      hex,
      isOn,
      redPin: rgb.redPin,
      greenPin: rgb.greenPin,
      bluePin: rgb.bluePin
    }
  }

  public setNeoPixelColor(pin: string, pixel: number, r: number, g: number, b: number): void {
    const norm = this.board.normalizePinId(pin)
    let strip = this.neoPixelStripColors.get(norm)
    if (!strip) {
      strip = new Map()
      this.neoPixelStripColors.set(norm, strip)
    }
    const cr = Math.max(0, Math.min(255, Math.round(r)))
    const cg = Math.max(0, Math.min(255, Math.round(g)))
    const cb = Math.max(0, Math.min(255, Math.round(b)))
    strip.set(pixel, { r: cr, g: cg, b: cb })

    // Also update any RGB LED configured on this pin
    for (const comp of this.components.values()) {
      if (comp.type === 'rgb_led') {
        const rgb = comp as VirtualRgbLedConfig
        if (this.board.normalizePinId(rgb.redPin) === norm) {
          this.setRgbLedColor(rgb.id, cr, cg, cb)
        }
      }
    }
  }

  // -----------------------------------------------------------------------
  // v0.4 Sound: Piezo Buzzer
  // -----------------------------------------------------------------------

  public playTone(componentId: string, frequencyHz: number): void {
    const comp = this.components.get(componentId)
    if (!comp || comp.type !== 'buzzer') return
    const freq = Math.max(20, Math.min(20000, Math.round(frequencyHz)))
    this.buzzerStates.set(componentId, { isPlaying: true, frequencyHz: freq })
    this.notify(componentId, { isPlaying: true, frequencyHz: freq })
  }

  public stopTone(componentId: string): void {
    const comp = this.components.get(componentId)
    if (!comp || comp.type !== 'buzzer') return
    this.buzzerStates.set(componentId, { isPlaying: false, frequencyHz: 0 })
    this.notify(componentId, { isPlaying: false, frequencyHz: 0 })
  }

  public updateBuzzerByPin(pin: string, frequencyHz: number, isPlaying: boolean): void {
    const norm = this.board.normalizePinId(pin)
    for (const comp of this.components.values()) {
      if (comp.type === 'buzzer') {
        const bz = comp as VirtualBuzzerConfig
        if (this.board.normalizePinId(bz.pin) === norm) {
          this.buzzerStates.set(bz.id, { isPlaying, frequencyHz })
          this.notify(bz.id, { isPlaying, frequencyHz })
        }
      }
    }
  }

  public getBuzzerState(componentId: string): {
    isPlaying: boolean
    frequencyHz: number
    pin: string
    isBeeping: boolean
  } {
    const comp = this.components.get(componentId)
    const pin = comp && 'pin' in comp ? (comp as { pin: string }).pin : '8'
    const cur = this.buzzerStates.get(componentId) ?? { isPlaying: false, frequencyHz: 0 }
    const pinObj = this.board.getPin(pin)
    // Plays if tone active OR digital pin HIGH (for active buzzer) OR PWM active
    const pinActive = pinObj ? pinObj.digitalValue === 1 || pinObj.pwmValue > 0 : false
    const isBeeping = cur.isPlaying || pinActive
    return {
      isPlaying: isBeeping,
      frequencyHz: isBeeping ? (cur.frequencyHz || 2000) : 0,
      pin,
      isBeeping
    }
  }

  // -----------------------------------------------------------------------
  // v0.4 Actuators: DC Motor
  // -----------------------------------------------------------------------

  public setDcMotorSpeed(
    componentId: string,
    speed: number,
    direction: 'forward' | 'reverse' | 'stopped' = 'forward'
  ): void {
    const comp = this.components.get(componentId)
    if (!comp || comp.type !== 'dc_motor') return
    const motor = comp as VirtualDcMotorConfig
    const clampedSpeed = Math.max(0, Math.min(255, Math.round(speed)))
    const dir = clampedSpeed === 0 ? 'stopped' : direction
    this.dcMotorStates.set(componentId, { speed: clampedSpeed, direction: dir })

    // Sync board pins
    this.board.analogWrite(motor.enablePin, clampedSpeed)
    if (motor.in1Pin && motor.in2Pin) {
      if (dir === 'forward') {
        this.board.digitalWrite(motor.in1Pin, 1)
        this.board.digitalWrite(motor.in2Pin, 0)
      } else if (dir === 'reverse') {
        this.board.digitalWrite(motor.in1Pin, 0)
        this.board.digitalWrite(motor.in2Pin, 1)
      } else {
        this.board.digitalWrite(motor.in1Pin, 0)
        this.board.digitalWrite(motor.in2Pin, 0)
      }
    }

    this.notify(componentId, { speed: clampedSpeed, direction: dir })
  }

  public updateDcMotorDirectionByPins(): void {
    for (const comp of this.components.values()) {
      if (comp.type === 'dc_motor') {
        const motor = comp as VirtualDcMotorConfig
        if (motor.in1Pin && motor.in2Pin) {
          const in1 = this.board.digitalRead(motor.in1Pin)
          const in2 = this.board.digitalRead(motor.in2Pin)
          let dir: 'forward' | 'reverse' | 'stopped' = 'stopped'
          if (in1 === 1 && in2 === 0) dir = 'forward'
          else if (in1 === 0 && in2 === 1) dir = 'reverse'
          const cur = this.dcMotorStates.get(motor.id)
          const curSpeed = cur?.speed ?? 0
          this.dcMotorStates.set(motor.id, { speed: curSpeed, direction: curSpeed === 0 ? 'stopped' : dir })
          this.notify(motor.id, { speed: curSpeed, direction: dir })
        }
      }
    }
  }

  public updateDcMotorSpeedByPin(pin: string, speed: number): void {
    const norm = this.board.normalizePinId(pin)
    for (const comp of this.components.values()) {
      if (comp.type === 'dc_motor') {
        const motor = comp as VirtualDcMotorConfig
        if (this.board.normalizePinId(motor.enablePin) === norm) {
          const cur = this.dcMotorStates.get(motor.id)
          this.setDcMotorSpeed(motor.id, speed, cur?.direction ?? 'forward')
        }
      }
    }
  }

  public getDcMotorState(componentId: string): {
    speed: number
    percentage: number
    direction: 'forward' | 'reverse' | 'stopped'
    enablePin: string
  } {
    const comp = this.components.get(componentId)
    if (!comp || comp.type !== 'dc_motor') {
      return { speed: 0, percentage: 0, direction: 'stopped', enablePin: '6' }
    }
    const motor = comp as VirtualDcMotorConfig
    const pinObj = this.board.getPin(motor.enablePin)
    const pwmVal = pinObj ? (pinObj.pwmValue > 0 ? pinObj.pwmValue : pinObj.digitalValue === 1 ? 255 : 0) : 0

    // Evaluate H-Bridge direction if direction pins are wired
    let dir: 'forward' | 'reverse' | 'stopped' = 'forward'
    if (motor.in1Pin && motor.in2Pin) {
      const in1 = this.board.digitalRead(motor.in1Pin)
      const in2 = this.board.digitalRead(motor.in2Pin)
      if (in1 === 1 && in2 === 0) dir = 'forward'
      else if (in1 === 0 && in2 === 1) dir = 'reverse'
      else dir = 'stopped'
    } else {
      dir = this.dcMotorStates.get(componentId)?.direction ?? 'forward'
    }

    const currentSpeed = pwmVal > 0 ? pwmVal : (this.dcMotorStates.get(componentId)?.speed ?? 0)
    const finalDir = currentSpeed === 0 ? 'stopped' : dir
    const percentage = Math.round((currentSpeed / 255) * 100)

    return {
      speed: currentSpeed,
      percentage,
      direction: finalDir,
      enablePin: motor.enablePin
    }
  }

  // -----------------------------------------------------------------------
  // Direct Hardware Event Dispatchers
  // -----------------------------------------------------------------------

  public handleDigitalWrite(pin: string, digitalVal: DigitalValue): void {
    this.board.digitalWrite(pin, digitalVal)
    this.updateRelayStateByPin(pin, digitalVal)
    this.updateBuzzerByPin(pin, 2000, digitalVal === 1)
    this.updateDcMotorDirectionByPins()
  }

  public handleAnalogWrite(pin: string, pwmVal: number): void {
    this.board.analogWrite(pin, pwmVal)
    this.updateServoAngleByPin(pin, Math.round((Math.max(0, Math.min(255, pwmVal)) / 255) * 180))
    this.updateDcMotorSpeedByPin(pin, pwmVal)
  }

  // -----------------------------------------------------------------------
  // Generic Digital and Analog Sensors (Backwards Compatibility)
  // -----------------------------------------------------------------------

  public setDigitalSensorActive(componentId: string, active: boolean): void {
    const comp = this.components.get(componentId)
    if (!comp || comp.type !== 'digital_sensor') return
    const ds = comp as VirtualDigitalSensorConfig
    this.digitalSensorStates.set(ds.id, active)
    const activeHigh = ds.activeHigh !== false
    const digVal: DigitalValue = activeHigh ? (active ? 1 : 0) : active ? 0 : 1
    this.board.setExternalInput(ds.pin, { digital: digVal })
    this.notify(componentId, { active, digitalValue: digVal })
  }

  public isDigitalSensorActive(componentId: string): boolean {
    return this.digitalSensorStates.get(componentId) || false
  }

  public setAnalogSensorValue(componentId: string, value: number): void {
    const comp = this.components.get(componentId)
    if (!comp || comp.type !== 'analog_sensor') return
    const as = comp as VirtualAnalogSensorConfig
    const clamped = Math.max(0, Math.min(1023, Math.round(value)))
    this.analogSensorValues.set(as.id, clamped)
    this.board.setExternalInput(as.pin, { analog: clamped })
    this.notify(componentId, { value: clamped })
  }

  public getAnalogSensorValue(componentId: string): number {
    return this.analogSensorValues.get(componentId) ?? 300
  }

  // -----------------------------------------------------------------------
  // v0.6 Passive Components: Resistor
  // -----------------------------------------------------------------------

  public setResistorOhms(componentId: string, ohms: number): void {
    const comp = this.components.get(componentId)
    if (!comp || comp.type !== 'resistor') return
    const clamped = Math.max(1, Math.min(10_000_000, Math.round(ohms)))
    this.resistorValues.set(componentId, clamped)
    ;(comp as VirtualResistorConfig).resistanceOhms = clamped
    this.notify(componentId, { resistanceOhms: clamped })
  }

  public getResistorState(componentId: string): {
    resistanceOhms: number
    formattedValue: string
    bands: [string, string, string, string]
    powerRatingWatts: number
  } {
    const comp = this.components.get(componentId)
    const fallback = comp && comp.type === 'resistor' ? (comp as VirtualResistorConfig).resistanceOhms : 220
    const ohms = this.resistorValues.get(componentId) ?? fallback ?? 220
    return {
      resistanceOhms: ohms,
      formattedValue: formatResistanceOhms(ohms),
      bands: getResistorColorBands(ohms),
      powerRatingWatts: 0.25
    }
  }

  // -----------------------------------------------------------------------
  // Visual LED State
  // -----------------------------------------------------------------------

  public getLedState(componentId: string): { isOn: boolean; brightness: number; pin: string } {
    const comp = this.components.get(componentId)
    if (!comp || comp.type !== 'led') {
      return { isOn: false, brightness: 0, pin: '' }
    }
    const led = comp as VirtualLedConfig
    const pinState = this.board.getPin(led.pin)
    if (!pinState) {
      return { isOn: false, brightness: 0, pin: led.pin }
    }

    const isOn = pinState.digitalValue === 1 || pinState.pwmValue > 0
    const brightness =
      pinState.pwmValue > 0 ? Math.round((pinState.pwmValue / 255) * 100) : isOn ? 100 : 0

    return { isOn, brightness, pin: led.pin }
  }

  // -----------------------------------------------------------------------
  // Diagnostics & Validation
  // -----------------------------------------------------------------------

  public validateComponentPins(): SimulationDiagnostic[] {
    const diags: SimulationDiagnostic[] = []
    const pinUsage = new Map<string, { name: string; role: 'input' | 'output' | 'bidirectional' }[]>()

    const registerPinUsage = (
      pin: string,
      compName: string,
      role: 'input' | 'output' | 'bidirectional' = 'bidirectional'
    ): void => {
      const normPin = this.board.normalizePinId(pin)
      const existing = pinUsage.get(normPin) || []
      existing.push({ name: compName, role })
      pinUsage.set(normPin, existing)
    }

    const isUnoBoard = this.board.capabilities.id.toLowerCase().includes('uno')
    let hasServo = false
    let hasPassiveBuzzer = false

    for (const comp of this.components.values()) {
      if (comp.type === 'resistor') {
        continue
      }

      if (comp.type === 'servo') hasServo = true
      if (comp.type === 'buzzer' && (comp as VirtualBuzzerConfig).mode !== 'active') {
        hasPassiveBuzzer = true
      }

      const isOutputComponent =
        comp.type === 'led' ||
        comp.type === 'servo' ||
        comp.type === 'relay' ||
        comp.type === 'buzzer'

      if ('pin' in comp && typeof (comp as { pin?: string }).pin === 'string') {
        const pin = (comp as { pin: string }).pin
        const normPin = this.board.normalizePinId(pin)
        const pinObj = this.board.getPin(normPin)

        if (!pinObj) {
          diags.push({
            severity: 'error',
            message: `Component '${comp.name}' is assigned to nonexistent pin '${pin}' on ${this.board.capabilities.name}.`,
            pin,
            componentId: comp.id
          })
          continue
        }

        if (isOutputComponent && pinObj.isInputOnly) {
          diags.push({
            severity: 'error',
            message: `Component '${comp.name}' is an output actuator, but pin '${pin}' is input-only on ${this.board.capabilities.name}.`,
            pin,
            componentId: comp.id
          })
        }

        if (
          (comp.type === 'potentiometer' || comp.type === 'analog_sensor' || comp.type === 'ldr') &&
          !pinObj.isAnalogCapable
        ) {
          diags.push({
            severity: 'error',
            message: `Component '${comp.name}' requires analog ADC, but pin '${pin}' is digital-only on ${this.board.capabilities.name}.`,
            pin,
            componentId: comp.id
          })
        }

        const role =
          isOutputComponent
            ? 'output'
            : comp.type === 'button' ||
                comp.type === 'potentiometer' ||
                comp.type === 'pir' ||
                comp.type === 'ldr' ||
                comp.type === 'digital_sensor' ||
                comp.type === 'analog_sensor'
              ? 'input'
              : 'bidirectional'

        registerPinUsage(pin, comp.name, role)
      } else if (comp.type === 'ultrasonic') {
        const us = comp as VirtualUltrasonicConfig
        const trigNorm = this.board.normalizePinId(us.trigPin)
        const echoNorm = this.board.normalizePinId(us.echoPin)
        if (trigNorm === echoNorm) {
          diags.push({
            severity: 'error',
            message: `Ultrasonic '${us.name}': Trigger and Echo pins cannot share the same pin (${us.trigPin}).`,
            pin: us.trigPin,
            componentId: us.id
          })
        }
        const trigObj = this.board.getPin(trigNorm)
        if (trigObj?.isInputOnly) {
          diags.push({
            severity: 'error',
            message: `Ultrasonic '${us.name}': Trigger pin '${us.trigPin}' is input-only on ${this.board.capabilities.name}.`,
            pin: us.trigPin,
            componentId: us.id
          })
        }
        registerPinUsage(us.trigPin, us.name, 'output')
        registerPinUsage(us.echoPin, us.name, 'input')
      } else if (comp.type === 'rgb_led') {
        const rgb = comp as VirtualRgbLedConfig
        const rNorm = this.board.normalizePinId(rgb.redPin)
        const gNorm = this.board.normalizePinId(rgb.greenPin)
        const bNorm = this.board.normalizePinId(rgb.bluePin)
        if (rNorm === gNorm || rNorm === bNorm || gNorm === bNorm) {
          diags.push({
            severity: 'error',
            message: `RGB LED '${rgb.name}': Red, Green, and Blue must use separate pins.`,
            pin: rgb.redPin,
            componentId: rgb.id
          })
        }
        registerPinUsage(rgb.redPin, rgb.name, 'output')
        registerPinUsage(rgb.greenPin, rgb.name, 'output')
        registerPinUsage(rgb.bluePin, rgb.name, 'output')
      } else if (comp.type === 'dc_motor') {
        const motor = comp as VirtualDcMotorConfig
        registerPinUsage(motor.enablePin, motor.name, 'output')
        if (motor.in1Pin) registerPinUsage(motor.in1Pin, motor.name, 'output')
        if (motor.in2Pin) registerPinUsage(motor.in2Pin, motor.name, 'output')
      }
    }

    for (const [pin, entries] of pinUsage.entries()) {
      if (entries.length > 1) {
        const names = entries.map((e) => e.name)
        const hasInputAndOutput =
          entries.some((e) => e.role === 'input') && entries.some((e) => e.role === 'output')
        diags.push({
          severity: hasInputAndOutput ? 'error' : 'warning',
          message: `Multiple components (${names.join(', ')}) are assigned to pin '${pin}'. Electrical conflict may occur.`,
          pin
        })
      }
    }

    // Check UNO hardware timer conflicts (Servo disables PWM on D9/D10; tone() conflicts with D3/D11)
    if (isUnoBoard) {
      if (hasServo) {
        for (const pwmPin of ['9', '10']) {
          const conflicting = (pinUsage.get(pwmPin) || []).filter((e) => !e.name.toLowerCase().includes('servo'))
          if (conflicting.length > 0) {
            diags.push({
              severity: 'warning',
              message: `Hardware Timer1 conflict: Using Servo disables hardware PWM (analogWrite) on pin D${pwmPin}, affecting ${conflicting.map((c) => c.name).join(', ')}.`,
              pin: pwmPin
            })
          }
        }
      }
      if (hasPassiveBuzzer) {
        for (const pwmPin of ['3', '11']) {
          const conflicting = (pinUsage.get(pwmPin) || []).filter((e) => !e.name.toLowerCase().includes('buzzer'))
          if (conflicting.length > 0) {
            diags.push({
              severity: 'warning',
              message: `Hardware Timer2 conflict: Passive Buzzer tone() disables hardware PWM on pin D${pwmPin}, affecting ${conflicting.map((c) => c.name).join(', ')}.`,
              pin: pwmPin
            })
          }
        }
      }
    }

    return diags
  }

  public reset(): void {
    for (const timer of this.pirTimers.values()) {
      clearTimeout(timer)
    }
    this.pirTimers.clear()

    for (const comp of this.components.values()) {
      this.initializeComponentState(comp)
    }
  }
}

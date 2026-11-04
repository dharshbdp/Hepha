/**
 * Virtual Components — Stateful Virtual Hardware Peripheral Models
 * Models LEDs, Push Buttons, Potentiometers, Ultrasonic Rangefinders,
 * PIR Motion Sensors, LDR Ambient Light Sensors, and DHT11/DHT22 Sensors
 * connected to the VirtualBoard.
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
  DhtModel,
  DhtMetric,
  DigitalValue,
  ButtonPullMode,
  SimulationDiagnostic
} from './types'
import type { VirtualBoard } from './virtualBoard'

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
  }

  private initializeComponentState(config: VirtualComponentConfig): void {
    switch (config.type) {
      case 'led':
        // LED state is driven by pin output
        break

      case 'button': {
        const btn = config as VirtualButtonConfig
        this.buttonStates.set(btn.id, false) // unpressed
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

  /**
   * Calculates round-trip ultrasonic echo pulse duration in microseconds.
   * Based on speed of sound 343 m/s (~58.2 µs per cm round trip).
   */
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
    // Fall back to direct pin reading
    return this.board.digitalRead(pin) === 1
  }

  /**
   * Simulates a momentary motion event that auto-resets after holdTimeMs.
   */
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

  /**
   * Calculates 10-bit ADC reading for a standard GL5528 photoresistor
   * in series with a pull-down resistor to GND.
   */
  public calculateLdrAdc(lux: number, pullDownOhms = 10000): number {
    const clampedLux = Math.max(0, Math.min(1000, lux))
    // Approximate GL5528 photocell curve: dark ~500k, 10 lux ~50k, 100 lux ~5k, 1000 lux ~500 ohm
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
    // Fall back to direct analog read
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

    // Clamp according to physical sensor specs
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
    // Default fallback if sensor not explicitly configured
    if (metric === 'TEMP_C') return 24
    if (metric === 'TEMP_F') return 75.2
    return 50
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
    const pinUsage = new Map<string, string[]>()

    for (const comp of this.components.values()) {
      if ('pin' in comp && typeof (comp as { pin?: string }).pin === 'string') {
        const pin = (comp as { pin: string }).pin
        const normPin = this.board.normalizePinId(pin)
        const pinObj = this.board.getPin(normPin)

        if (!pinObj) {
          diags.push({
            severity: 'error',
            message: `Component '${comp.name}' is assigned to nonexistent pin '${pin}' on ${this.board.capabilities.name}.`,
            pin
          })
          continue
        }

        if (
          (comp.type === 'potentiometer' || comp.type === 'analog_sensor' || comp.type === 'ldr') &&
          !pinObj.isAnalogCapable
        ) {
          diags.push({
            severity: 'error',
            message: `Component '${comp.name}' requires analog ADC, but pin '${pin}' is digital-only on ${this.board.capabilities.name}.`,
            pin
          })
        }

        const existing = pinUsage.get(normPin) || []
        existing.push(comp.name)
        pinUsage.set(normPin, existing)
      } else if (comp.type === 'ultrasonic') {
        const us = comp as VirtualUltrasonicConfig
        const trigNorm = this.board.normalizePinId(us.trigPin)
        const echoNorm = this.board.normalizePinId(us.echoPin)
        if (trigNorm === echoNorm) {
          diags.push({
            severity: 'error',
            message: `Ultrasonic '${us.name}': Trigger and Echo pins cannot share the same pin (${us.trigPin}).`,
            pin: us.trigPin
          })
        }
      }
    }

    for (const [pin, names] of pinUsage.entries()) {
      if (names.length > 1) {
        diags.push({
          severity: 'warning',
          message: `Multiple components (${names.join(', ')}) are assigned to pin '${pin}'. Electrical conflict may occur.`,
          pin
        })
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

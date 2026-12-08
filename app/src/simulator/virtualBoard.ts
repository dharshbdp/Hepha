/**
 * VirtualBoard — Virtual Microcontroller Hardware Model
 * Maintains board pin registers, validates GPIO operations against board profiles,
 * and emits state transitions for live inspection and attached components.
 */

import {
  ARDUINO_UNO_PROFILE,
  ESP32_DEVKIT_PROFILE,
  RASPBERRY_PI_PICO_PROFILE
} from '@hardware'
import type {
  BoardCapabilities,
  PinMode,
  DigitalValue,
  VirtualPin,
  SimulationDiagnostic,
  SimulationEventListener
} from './types'

export class VirtualBoard {
  public readonly capabilities: BoardCapabilities
  private pins: Map<string, VirtualPin> = new Map()
  private externalInputs: Map<string, { digital?: DigitalValue; analog?: number }> = new Map()
  private listeners: SimulationEventListener[] = []
  private diagnostics: SimulationDiagnostic[] = []
  private reportedWarnings: Set<string> = new Set()

  constructor(boardId = 'arduino_uno') {
    const normalizedId = boardId.toLowerCase()

    if (normalizedId.includes('esp32')) {
      const allPinIds = ESP32_DEVKIT_PROFILE.pins.map(([, val]) => val)
      const inputOnly = ['34', '35', '36', '39']
      const analogPins = ['32', '33', '34', '35']
      const pwmPins = allPinIds.filter((id) => !inputOnly.includes(id))

      this.capabilities = {
        id: boardId,
        name: ESP32_DEVKIT_PROFILE.name,
        voltage: ESP32_DEVKIT_PROFILE.voltage,
        digitalPins: allPinIds,
        analogPins,
        pwmPins,
        inputOnlyPins: inputOnly,
        adcResolutionBits: 12 // 0 - 4095
      }
    } else if (normalizedId.includes('pico') || normalizedId.includes('rp2040')) {
      const allPinIds = RASPBERRY_PI_PICO_PROFILE.pins.map(([, val]) => val)
      const analogPins = ['26', '27', '28']

      this.capabilities = {
        id: boardId,
        name: RASPBERRY_PI_PICO_PROFILE.name,
        voltage: RASPBERRY_PI_PICO_PROFILE.voltage,
        digitalPins: allPinIds,
        analogPins,
        pwmPins: [...allPinIds],
        adcResolutionBits: 12 // 0 - 4095
      }
    } else {
      // Default to Arduino Uno R3 capabilities
      const pwmPins = [...ARDUINO_UNO_PROFILE.pwmPins]
      const digitalPinIds = ARDUINO_UNO_PROFILE.digitalPins.map(([, val]) => val)
      const analogPinIds = ARDUINO_UNO_PROFILE.analogPins.map(([, val]) => val)

      this.capabilities = {
        id: boardId,
        name: ARDUINO_UNO_PROFILE.name,
        voltage: ARDUINO_UNO_PROFILE.voltage,
        digitalPins: digitalPinIds,
        analogPins: analogPinIds,
        pwmPins,
        adcResolutionBits: 10 // 0 - 1023
      }
    }

    this.initializePins()
  }

  public subscribe(listener: SimulationEventListener): () => void {
    this.listeners.push(listener)
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener)
    }
  }

  private notifyPinChange(pin: VirtualPin): void {
    for (const listener of this.listeners) {
      listener({ type: 'gpio_change', pin: pin.id, pinState: { ...pin } })
    }
  }

  private notifyDiagnostic(diagnostic: SimulationDiagnostic): void {
    this.diagnostics.push(diagnostic)
    for (const listener of this.listeners) {
      listener({ type: 'diagnostic', diagnostic })
    }
  }

  public initializePins(): void {
    this.pins.clear()
    this.externalInputs.clear()
    this.diagnostics = []
    this.reportedWarnings.clear()

    const inputOnlySet = new Set(this.capabilities.inputOnlyPins || [])
    const isUno = this.capabilities.voltage >= 4.5
    const prefix = isUno
      ? 'D'
      : this.capabilities.id.toLowerCase().includes('pico') ||
          this.capabilities.id.toLowerCase().includes('rp2040')
        ? 'GP'
        : 'GPIO'

    // Initialize Digital Pins
    for (const id of this.capabilities.digitalPins) {
      const isPwm = this.capabilities.pwmPins.includes(id)
      const isInputOnly = inputOnlySet.has(id)
      this.pins.set(id, {
        id,
        name: `${prefix}${id}`,
        mode: 'INPUT',
        digitalValue: 0,
        analogValue: 0,
        pwmValue: 0,
        isPwmCapable: isPwm,
        isAnalogCapable: this.capabilities.analogPins.includes(id),
        isInputOnly,
        hasInternalPullup: !isInputOnly,
        lastChangedUs: 0
      })
    }

    // Initialize Analog Pins (merge if already present on dual digital+analog boards)
    for (const id of this.capabilities.analogPins) {
      const existing = this.pins.get(id)
      if (existing) {
        existing.isAnalogCapable = true
      } else {
        const isInputOnly = inputOnlySet.has(id)
        this.pins.set(id, {
          id,
          name: id,
          mode: 'INPUT',
          digitalValue: 0,
          analogValue: 0,
          pwmValue: 0,
          isPwmCapable: false,
          isAnalogCapable: true,
          isInputOnly,
          hasInternalPullup: !isInputOnly,
          lastChangedUs: 0
        })
      }
    }
  }

  public normalizePinId(rawPin: string | number): string {
    const s = String(rawPin).trim()
    if (s.startsWith('A') || s.startsWith('a')) {
      return s.toUpperCase()
    }
    const gpioMatch = s.match(/^(?:GPIO|GP)\s*(\d+)$/i)
    if (gpioMatch) {
      return gpioMatch[1]
    }
    // Remove leading 'D' if present (e.g. "D13" -> "13")
    if (s.startsWith('D') || s.startsWith('d')) {
      return s.slice(1)
    }
    return s
  }

  public getMaxAdcValue(): number {
    return (1 << this.capabilities.adcResolutionBits) - 1
  }

  public getPin(rawPin: string | number): VirtualPin | undefined {
    const id = this.normalizePinId(rawPin)
    return this.pins.get(id)
  }

  public getAllPins(): VirtualPin[] {
    return Array.from(this.pins.values())
  }

  public setPinMode(rawPin: string | number, mode: PinMode, currentUs = 0): boolean {
    const id = this.normalizePinId(rawPin)
    const pin = this.pins.get(id)
    if (!pin) {
      this.notifyDiagnostic({
        severity: 'error',
        message: `Attempted to set mode '${mode}' on nonexistent pin '${rawPin}'`,
        pin: String(rawPin)
      })
      return false
    }

    if (pin.isInputOnly && mode === 'OUTPUT') {
      this.notifyDiagnostic({
        severity: 'error',
        message: `Pin ${pin.name} is input-only on ${this.capabilities.name} and cannot be configured as OUTPUT.`,
        pin: pin.id
      })
      return false
    }

    if (pin.hasInternalPullup === false && mode === 'INPUT_PULLUP') {
      this.notifyDiagnostic({
        severity: 'warning',
        message: `Pin ${pin.name} does not support internal pull-up resistors on ${this.capabilities.name}. Use an external pull-up resistor.`,
        pin: pin.id
      })
    }

    pin.mode = mode
    pin.lastChangedUs = currentUs

    // If configured as INPUT_PULLUP, default digital value to 1 unless pulled low externally
    if (mode === 'INPUT_PULLUP' && pin.hasInternalPullup !== false) {
      const ext = this.externalInputs.get(id)
      pin.digitalValue = ext?.digital !== undefined ? ext.digital : 1
    } else if (mode === 'INPUT' || pin.hasInternalPullup === false) {
      const ext = this.externalInputs.get(id)
      pin.digitalValue = ext?.digital !== undefined ? ext.digital : 0
    }

    this.notifyPinChange(pin)
    return true
  }

  public digitalWrite(
    rawPin: string | number,
    value: DigitalValue | number,
    currentUs = 0
  ): boolean {
    const id = this.normalizePinId(rawPin)
    const pin = this.pins.get(id)
    if (!pin) {
      this.notifyDiagnostic({
        severity: 'error',
        message: `digitalWrite: pin '${rawPin}' not found on board ${this.capabilities.name}`,
        pin: String(rawPin)
      })
      return false
    }

    if (pin.isInputOnly) {
      this.notifyDiagnostic({
        severity: 'error',
        message: `digitalWrite: pin ${pin.name} is input-only on ${this.capabilities.name} and cannot output signals.`,
        pin: pin.id
      })
      return false
    }

    if (pin.mode !== 'OUTPUT') {
      this.notifyDiagnostic({
        severity: 'warning',
        message: `digitalWrite called on pin ${pin.name} configured as ${pin.mode}. Auto-configuring to OUTPUT.`,
        pin: pin.id
      })
      pin.mode = 'OUTPUT'
    }

    const normalizedVal: DigitalValue = value ? 1 : 0
    const maxAdc = this.getMaxAdcValue()
    pin.digitalValue = normalizedVal
    pin.pwmValue = normalizedVal ? 255 : 0
    pin.analogValue = normalizedVal ? maxAdc : 0
    pin.lastChangedUs = currentUs

    this.notifyPinChange(pin)
    return true
  }

  public digitalRead(rawPin: string | number): DigitalValue {
    const id = this.normalizePinId(rawPin)
    const pin = this.pins.get(id)
    if (!pin) {
      this.notifyDiagnostic({
        severity: 'error',
        message: `digitalRead: pin '${rawPin}' not found on board ${this.capabilities.name}`,
        pin: String(rawPin)
      })
      return 0
    }

    // Check external component driver first
    const ext = this.externalInputs.get(id)
    if (ext?.digital !== undefined) {
      return ext.digital
    }

    if (pin.mode === 'INPUT_PULLUP' && pin.hasInternalPullup !== false) {
      return 1
    }

    if (pin.mode === 'INPUT' || pin.hasInternalPullup === false) {
      const warnKey = `floating_digital_${id}`
      if (!this.reportedWarnings.has(warnKey)) {
        this.reportedWarnings.add(warnKey)
        this.notifyDiagnostic({
          severity: 'warning',
          message: `Reading floating digital pin ${pin.name} (mode is INPUT with no connected component). Digital state is indeterminate; defaulting to LOW (0).`,
          pin: pin.id
        })
      }
      return 0
    }

    return pin.digitalValue
  }

  public analogWrite(rawPin: string | number, value: number, currentUs = 0): boolean {
    const id = this.normalizePinId(rawPin)
    const pin = this.pins.get(id)
    if (!pin) {
      this.notifyDiagnostic({
        severity: 'error',
        message: `analogWrite: pin '${rawPin}' not found on board ${this.capabilities.name}`,
        pin: String(rawPin)
      })
      return false
    }

    if (pin.isInputOnly) {
      this.notifyDiagnostic({
        severity: 'error',
        message: `analogWrite: pin ${pin.name} is input-only on ${this.capabilities.name} and cannot drive PWM output.`,
        pin: pin.id
      })
      return false
    }

    if (!pin.isPwmCapable) {
      this.notifyDiagnostic({
        severity: 'warning',
        message: `analogWrite called on pin ${pin.name} which does not support PWM hardware timers on ${this.capabilities.name}. Simulating software threshold.`,
        pin: pin.id
      })
    }

    const clampedPwm = Math.max(0, Math.min(255, Math.round(value)))
    const maxAdc = this.getMaxAdcValue()
    pin.mode = 'OUTPUT'
    pin.pwmValue = clampedPwm
    pin.digitalValue = clampedPwm >= 128 ? 1 : 0
    pin.analogValue = Math.round((clampedPwm / 255) * maxAdc)
    pin.lastChangedUs = currentUs

    this.notifyPinChange(pin)
    return true
  }

  public analogRead(rawPin: string | number): number {
    const id = this.normalizePinId(rawPin)
    const pin = this.pins.get(id)
    if (!pin) {
      this.notifyDiagnostic({
        severity: 'error',
        message: `analogRead: pin '${rawPin}' not found on board ${this.capabilities.name}`,
        pin: String(rawPin)
      })
      return 0
    }

    if (!pin.isAnalogCapable) {
      const warnKey = `unsupported_analog_${id}`
      if (!this.reportedWarnings.has(warnKey)) {
        this.reportedWarnings.add(warnKey)
        this.notifyDiagnostic({
          severity: 'error',
          message: `analogRead: pin '${rawPin}' does not support analog ADC conversion on ${this.capabilities.name}.`,
          pin: pin.id
        })
      }
      return 0
    }

    const maxAdc = this.getMaxAdcValue()
    // Check external analog component input
    const ext = this.externalInputs.get(id)
    if (ext?.analog !== undefined) {
      return Math.max(0, Math.min(maxAdc, Math.round(ext.analog)))
    }

    const warnKey = `floating_analog_${id}`
    if (!this.reportedWarnings.has(warnKey)) {
      this.reportedWarnings.add(warnKey)
      this.notifyDiagnostic({
        severity: 'warning',
        message: `analogRead: pin '${rawPin}' has no connected analog input component. Reading is floating; defaulting to 0.`,
        pin: pin.id
      })
    }

    return pin.analogValue
  }

  /**
   * Sets external input provided by a connected interactive component
   * (e.g. push button, potentiometer, sensor).
   */
  public setExternalInput(
    rawPin: string | number,
    input: { digital?: DigitalValue; analog?: number },
    currentUs = 0
  ): void {
    const id = this.normalizePinId(rawPin)
    const pin = this.pins.get(id)
    if (!pin) return

    const existing = this.externalInputs.get(id) || {}
    if (input.digital !== undefined) existing.digital = input.digital
    if (input.analog !== undefined) existing.analog = input.analog
    this.externalInputs.set(id, existing)

    if (input.digital !== undefined) {
      pin.digitalValue = input.digital
    }
    if (input.analog !== undefined) {
      const maxAdc = this.getMaxAdcValue()
      pin.analogValue = Math.max(0, Math.min(maxAdc, Math.round(input.analog)))
    }
    pin.lastChangedUs = currentUs
    this.notifyPinChange(pin)
  }

  /**
   * Clears external component input driving a pin (e.g. upon component removal).
   * Restores pin value based on configured mode.
   */
  public clearExternalInput(rawPin: string | number, currentUs = 0): void {
    const id = this.normalizePinId(rawPin)
    const pin = this.pins.get(id)
    this.externalInputs.delete(id)
    if (pin) {
      if (pin.mode === 'INPUT_PULLUP' && pin.hasInternalPullup !== false) {
        pin.digitalValue = 1
      } else if (pin.mode === 'INPUT' || pin.hasInternalPullup === false) {
        pin.digitalValue = 0
        pin.analogValue = 0
      }
      pin.lastChangedUs = currentUs
      this.notifyPinChange(pin)
    }
  }

  public hasExternalInput(rawPin: string | number): boolean {
    const id = this.normalizePinId(rawPin)
    return this.externalInputs.has(id)
  }

  public getExternalInput(
    rawPin: string | number
  ): { digital?: DigitalValue; analog?: number } | undefined {
    const id = this.normalizePinId(rawPin)
    return this.externalInputs.get(id)
  }

  /**
   * Converts ADC reading (0-1023 or 0-4095) to calculated voltage
   * using configured board reference voltage.
   */
  public calculateVoltage(adcValue: number): number {
    const maxAdc = this.getMaxAdcValue()
    const clamped = Math.max(0, Math.min(maxAdc, Math.round(adcValue)))
    return Number(((clamped / maxAdc) * this.capabilities.voltage).toFixed(2))
  }

  public reset(): void {
    this.initializePins()
  }

  public getDiagnostics(): readonly SimulationDiagnostic[] {
    return this.diagnostics
  }
}

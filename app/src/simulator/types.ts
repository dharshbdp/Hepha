/**
 * Hepha Virtual Simulation Engine — Type Definitions
 * Defines virtual hardware abstractions, instruction IR, events, and component models.
 */

export type PinMode = 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP'
export type DigitalValue = 0 | 1
export type SimulationStatus = 'idle' | 'running' | 'paused' | 'stopped' | 'error'

export interface VirtualPin {
  id: string
  name: string
  mode: PinMode
  digitalValue: DigitalValue
  analogValue: number // 0 - 1023 (10-bit ADC for Arduino Uno)
  pwmValue: number // 0 - 255 (8-bit PWM)
  isPwmCapable: boolean
  isAnalogCapable: boolean
  lastChangedUs: number
}

export interface BoardCapabilities {
  id: string
  name: string
  voltage: number
  digitalPins: string[]
  analogPins: string[]
  pwmPins: string[]
  adcResolutionBits: number
}

// -------------------------------------------------------------------------
// Component Models
// -------------------------------------------------------------------------

export type VirtualComponentType =
  | 'led'
  | 'button'
  | 'potentiometer'
  | 'ultrasonic'
  | 'pir'
  | 'ldr'
  | 'dht'
  | 'servo'
  | 'relay'
  | 'rgb_led'
  | 'buzzer'
  | 'dc_motor'
  | 'digital_sensor'
  | 'analog_sensor'

export interface BaseVirtualComponentConfig {
  id: string
  type: VirtualComponentType
  name: string
}

export interface VirtualLedConfig extends BaseVirtualComponentConfig {
  type: 'led'
  pin: string
  color?: string
}

export type ButtonPullMode = 'pullup' | 'pulldown' | 'internal_pullup'

export interface VirtualButtonConfig extends BaseVirtualComponentConfig {
  pullMode?: ButtonPullMode
  isLatched?: boolean
  type: 'button'
  pin: string
  activeLow?: boolean // true if using INPUT_PULLUP (default true)
}

export interface VirtualPotentiometerConfig extends BaseVirtualComponentConfig {
  type: 'potentiometer'
  pin: string
  minValue?: number
  maxValue?: number
  currentValue?: number
}

export interface VirtualDigitalSensorConfig extends BaseVirtualComponentConfig {
  type: 'digital_sensor'
  pin: string
  activeHigh?: boolean
}

export interface VirtualAnalogSensorConfig extends BaseVirtualComponentConfig {
  type: 'analog_sensor'
  pin: string
  minValue?: number
  maxValue?: number
  currentValue?: number
}

export interface VirtualUltrasonicConfig extends BaseVirtualComponentConfig {
  type: 'ultrasonic'
  trigPin: string
  echoPin: string
  distanceCm?: number // 2 - 400 cm
}

export interface VirtualPirConfig extends BaseVirtualComponentConfig {
  type: 'pir'
  pin: string
  motionDetected?: boolean
  holdTimeMs?: number // how long motion stays asserted (default 3000ms)
}

export interface VirtualLdrConfig extends BaseVirtualComponentConfig {
  type: 'ldr'
  pin: string
  lux?: number // 0 - 1000 lux (default 300)
  pullDownResistorOhms?: number // default 10000 (10k)
}

export type DhtModel = 'DHT11' | 'DHT22'
export type DhtMetric = 'TEMP_C' | 'TEMP_F' | 'HUMIDITY'

export interface VirtualDhtConfig extends BaseVirtualComponentConfig {
  type: 'dht'
  pin: string
  model: DhtModel
  temperatureC: number
  humidityPercent: number
}

export interface VirtualServoConfig extends BaseVirtualComponentConfig {
  type: 'servo'
  pin: string
  currentAngle?: number // 0 - 180 degrees (default 90)
}

export interface VirtualRelayConfig extends BaseVirtualComponentConfig {
  type: 'relay'
  pin: string
  activeLow?: boolean // default false (Active-HIGH)
  isEnergized?: boolean
}

export interface VirtualRgbLedConfig extends BaseVirtualComponentConfig {
  type: 'rgb_led'
  redPin: string
  greenPin: string
  bluePin: string
  commonAnode?: boolean // default false (Common Cathode)
}

export interface VirtualBuzzerConfig extends BaseVirtualComponentConfig {
  type: 'buzzer'
  pin: string
  mode?: 'active' | 'passive'
  frequencyHz?: number // default 2000 Hz
  isPlaying?: boolean
}

export interface VirtualDcMotorConfig extends BaseVirtualComponentConfig {
  type: 'dc_motor'
  enablePin: string // PWM speed pin
  in1Pin?: string // Direction pin 1
  in2Pin?: string // Direction pin 2
  speed?: number // 0 - 255
  direction?: 'forward' | 'reverse' | 'stopped'
}

export type VirtualComponentConfig =
  | VirtualLedConfig
  | VirtualButtonConfig
  | VirtualPotentiometerConfig
  | VirtualDigitalSensorConfig
  | VirtualAnalogSensorConfig
  | VirtualUltrasonicConfig
  | VirtualPirConfig
  | VirtualLdrConfig
  | VirtualDhtConfig
  | VirtualServoConfig
  | VirtualRelayConfig
  | VirtualRgbLedConfig
  | VirtualBuzzerConfig
  | VirtualDcMotorConfig

export interface VirtualCircuitConfig {
  boardId: string
  components: VirtualComponentConfig[]
}

// -------------------------------------------------------------------------
// Simulation Intermediate Representation (IR)
// -------------------------------------------------------------------------

export type BinaryOp =
  | 'EQ'
  | 'NEQ'
  | 'LT'
  | 'LTE'
  | 'GT'
  | 'GTE'
  | 'AND'
  | 'OR'
  | 'ADD'
  | 'MINUS'
  | 'MULTIPLY'
  | 'DIVIDE'
  | 'MODULO'

export type Expr =
  | { type: 'literal_number'; value: number }
  | { type: 'literal_string'; value: string }
  | { type: 'literal_boolean'; value: boolean }
  | { type: 'variable'; name: string }
  | { type: 'binary_op'; op: BinaryOp; left: Expr; right: Expr }
  | { type: 'unary_not'; expr: Expr }
  | { type: 'read_digital_pin'; pin: string }
  | { type: 'read_analog_pin'; pin: string }
  | { type: 'read_millis' }
  | { type: 'read_micros' }
  | { type: 'read_ultrasonic'; trigPin: string; echoPin: string }
  | { type: 'read_pir'; pin: string }
  | { type: 'read_ldr'; pin: string; mode: 'RAW' | 'PERCENT' }
  | { type: 'read_dht'; pin: string; model: DhtModel; metric: DhtMetric }

export type Instruction =
  | { op: 'PIN_MODE'; pin: string; mode: PinMode; blockId?: string }
  | { op: 'DIGITAL_WRITE'; pin: string; valueExpr: Expr; blockId?: string }
  | { op: 'ANALOG_WRITE'; pin: string; valueExpr: Expr; blockId?: string }
  | { op: 'DELAY'; durationMsExpr: Expr; blockId?: string }
  | { op: 'DELAY_MICROS'; durationUsExpr: Expr; blockId?: string }
  | { op: 'SERIAL_PRINT'; contentExpr: Expr; newline: boolean; blockId?: string }
  | { op: 'SET_VAR'; varName: string; valueExpr: Expr; blockId?: string }
  | {
      op: 'IF_BRANCH'
      conditionExpr: Expr
      thenBody: Instruction[]
      elseBody?: Instruction[]
      blockId?: string
    }
  | {
      op: 'WHILE_LOOP'
      conditionExpr: Expr
      body: Instruction[]
      maxIterations?: number
      blockId?: string
    }
  | {
      op: 'FOR_LOOP'
      varName: string
      fromExpr: Expr
      toExpr: Expr
      byExpr: Expr
      body: Instruction[]
      blockId?: string
    }
  | { op: 'SERVO_WRITE'; pin: string; angleExpr: Expr; blockId?: string }
  | { op: 'RELAY_WRITE'; pin: string; stateExpr: Expr; blockId?: string }
  | { op: 'TONE'; pin: string; frequencyExpr: Expr; durationMsExpr?: Expr; blockId?: string }
  | { op: 'NO_TONE'; pin: string; blockId?: string }
  | {
      op: 'NEOPIXEL_SET_COLOR'
      pin: string
      pixelExpr: Expr
      redExpr: Expr
      greenExpr: Expr
      blueExpr: Expr
      blockId?: string
    }

export interface CompiledSimulationProgram {
  boardId: string
  setup: Instruction[]
  loop: Instruction[]
  diagnostics: SimulationDiagnostic[]
  blockCount: number
}

// -------------------------------------------------------------------------
// Events & Diagnostics
// -------------------------------------------------------------------------

export type DiagnosticSeverity = 'info' | 'warning' | 'error'

export interface SimulationDiagnostic {
  severity: DiagnosticSeverity
  message: string
  blockId?: string
  pin?: string
  componentId?: string
}

export interface SerialEntry {
  id: string
  text: string
  virtualTimeMs: number
  newline: boolean
}

export type SimulationEvent =
  | { type: 'status_change'; status: SimulationStatus; reason?: string }
  | { type: 'gpio_change'; pin: string; pinState: VirtualPin }
  | { type: 'serial_output'; entry: SerialEntry }
  | { type: 'time_tick'; elapsedMs: number; elapsedUs: number }
  | { type: 'diagnostic'; diagnostic: SimulationDiagnostic }
  | { type: 'step_done'; instructionCount: number }
  | { type: 'component_change'; componentId: string; state: Record<string, unknown> }

export type SimulationEventListener = (event: SimulationEvent) => void

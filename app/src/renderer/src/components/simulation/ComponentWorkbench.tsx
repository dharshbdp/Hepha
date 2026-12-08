/**
 * ComponentWorkbench — Virtual Hardware Scene & Interactive Peripherals
 * Renders real stateful component models (LED, Button, Potentiometer,
 * Ultrasonic, PIR Motion, LDR Light, DHT11/DHT22, Servo Motor, Relay Switch,
 * RGB LED, Piezo Buzzer, DC Motor, Digital Sensor, Analog Sensor)
 * on a virtual breadboard.
 */

import React, { useState } from 'react'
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
  ButtonPullMode
} from '@simulator'
import {
  getResistorColorBands,
  formatResistanceOhms,
  type SimulationEngine
} from '@simulator'

interface ComponentWorkbenchProps {
  engine: SimulationEngine
  components: VirtualComponentConfig[]
  onUpdateComponent: (updated: VirtualComponentConfig) => void
  onRemoveComponent: (id: string) => void
  onAddComponent: (type: VirtualComponentConfig['type']) => void
  isAddModalOpen: boolean
  setIsAddModalOpen: (open: boolean) => void
  hideModal?: boolean
}

const DIGITAL_PIN_OPTIONS = [
  '0',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  '11',
  '12',
  '13'
]

const PWM_PIN_OPTIONS = ['3', '5', '6', '9', '10', '11']
const ANALOG_PIN_OPTIONS = ['A0', 'A1', 'A2', 'A3', 'A4', 'A5']

export const ComponentWorkbench: React.FC<ComponentWorkbenchProps> = ({
  engine,
  components,
  onUpdateComponent,
  onRemoveComponent,
  onAddComponent,
  isAddModalOpen,
  setIsAddModalOpen,
  hideModal = false
}) => {
  return (
    <div className="sim-workbench-container">
      <div className="sim-workbench-header">
        <div className="sim-workbench-title-group">
          <span className="sim-pane-title">VIRTUAL HARDWARE WORKBENCH</span>
          <span className="sim-comp-count">{components.length} COMPONENTS</span>
        </div>
        <button
          type="button"
          className="sim-btn-sm"
          onClick={() => setIsAddModalOpen(true)}
          title="Add a new component to the virtual workbench"
        >
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
          >
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          <span>Add</span>
        </button>
      </div>

      {/* Component Cards Grid */}
      <div className="sim-cards-grid">
        {components.length === 0 ? (
          <div className="sim-workbench-empty">
            <div className="sim-empty-icon" aria-hidden="true">
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
              >
                <rect x="2" y="7" width="20" height="14" rx="2" ry="2" />
                <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
              </svg>
            </div>
            <h4>Workbench is Empty</h4>
            <p>
              Add virtual components (LEDs, Servos, Motors, Buzzers, Relays, Sensors) to interact with your code.
            </p>
            <button
              type="button"
              className="sim-btn sim-btn-primary"
              onClick={() => setIsAddModalOpen(true)}
            >
              Add First Component
            </button>
          </div>
        ) : (
          components.map((comp) => {
            switch (comp.type) {
              case 'led':
                return (
                  <LedCard
                    key={comp.id}
                    config={comp as VirtualLedConfig}
                    engine={engine}
                    onPinChange={(pin) => onUpdateComponent({ ...comp, pin })}
                    onRemove={() => onRemoveComponent(comp.id)}
                  />
                )

              case 'button':
                return (
                  <ButtonCard
                    key={comp.id}
                    config={comp as VirtualButtonConfig}
                    engine={engine}
                    onUpdate={(updated) => onUpdateComponent(updated)}
                    onRemove={() => onRemoveComponent(comp.id)}
                  />
                )

              case 'potentiometer':
                return (
                  <PotentiometerCard
                    key={comp.id}
                    config={comp as VirtualPotentiometerConfig}
                    engine={engine}
                    onUpdate={(updated) => onUpdateComponent(updated)}
                    onRemove={() => onRemoveComponent(comp.id)}
                  />
                )

              case 'ultrasonic':
                return (
                  <UltrasonicCard
                    key={comp.id}
                    config={comp as VirtualUltrasonicConfig}
                    engine={engine}
                    onTrigPinChange={(trigPin) => onUpdateComponent({ ...comp, trigPin })}
                    onEchoPinChange={(echoPin) => onUpdateComponent({ ...comp, echoPin })}
                    onRemove={() => onRemoveComponent(comp.id)}
                  />
                )

              case 'pir':
                return (
                  <PirCard
                    key={comp.id}
                    config={comp as VirtualPirConfig}
                    engine={engine}
                    onPinChange={(pin) => onUpdateComponent({ ...comp, pin })}
                    onRemove={() => onRemoveComponent(comp.id)}
                  />
                )

              case 'ldr':
                return (
                  <LdrCard
                    key={comp.id}
                    config={comp as VirtualLdrConfig}
                    engine={engine}
                    onPinChange={(pin) => onUpdateComponent({ ...comp, pin })}
                    onRemove={() => onRemoveComponent(comp.id)}
                  />
                )

              case 'dht':
                return (
                  <DhtCard
                    key={comp.id}
                    config={comp as VirtualDhtConfig}
                    engine={engine}
                    onUpdate={(updated) => onUpdateComponent(updated)}
                    onRemove={() => onRemoveComponent(comp.id)}
                  />
                )

              case 'servo':
                return (
                  <ServoCard
                    key={comp.id}
                    config={comp as VirtualServoConfig}
                    engine={engine}
                    onUpdate={(updated) => onUpdateComponent(updated)}
                    onRemove={() => onRemoveComponent(comp.id)}
                  />
                )

              case 'relay':
                return (
                  <RelayCard
                    key={comp.id}
                    config={comp as VirtualRelayConfig}
                    engine={engine}
                    onUpdate={(updated) => onUpdateComponent(updated)}
                    onRemove={() => onRemoveComponent(comp.id)}
                  />
                )

              case 'rgb_led':
                return (
                  <RgbLedCard
                    key={comp.id}
                    config={comp as VirtualRgbLedConfig}
                    engine={engine}
                    onUpdate={(updated) => onUpdateComponent(updated)}
                    onRemove={() => onRemoveComponent(comp.id)}
                  />
                )

              case 'buzzer':
                return (
                  <BuzzerCard
                    key={comp.id}
                    config={comp as VirtualBuzzerConfig}
                    engine={engine}
                    onPinChange={(pin) => onUpdateComponent({ ...comp, pin })}
                    onRemove={() => onRemoveComponent(comp.id)}
                  />
                )

              case 'dc_motor':
                return (
                  <DcMotorCard
                    key={comp.id}
                    config={comp as VirtualDcMotorConfig}
                    engine={engine}
                    onUpdate={(updated) => onUpdateComponent(updated)}
                    onRemove={() => onRemoveComponent(comp.id)}
                  />
                )

              case 'digital_sensor':
                return (
                  <DigitalSensorCard
                    key={comp.id}
                    config={comp as VirtualDigitalSensorConfig}
                    engine={engine}
                    onPinChange={(pin) => onUpdateComponent({ ...comp, pin })}
                    onRemove={() => onRemoveComponent(comp.id)}
                  />
                )

              case 'analog_sensor':
                return (
                  <AnalogSensorCard
                    key={comp.id}
                    config={comp as VirtualAnalogSensorConfig}
                    engine={engine}
                    onPinChange={(pin) => onUpdateComponent({ ...comp, pin })}
                    onRemove={() => onRemoveComponent(comp.id)}
                  />
                )

              case 'resistor':
                return (
                  <ResistorCard
                    key={comp.id}
                    config={comp as VirtualResistorConfig}
                    engine={engine}
                    onUpdate={(updated) => onUpdateComponent(updated)}
                    onRemove={() => onRemoveComponent(comp.id)}
                  />
                )

              default:
                return null
            }
          })
        )}
      </div>

      {/* Add Component Dialog Modal */}
      {!hideModal && isAddModalOpen && (
        <AddComponentModal
          onAddComponent={onAddComponent}
          onClose={() => setIsAddModalOpen(false)}
        />
      )}
    </div>
  )
}

export interface AddComponentModalProps {
  onAddComponent: (type: VirtualComponentConfig['type']) => void
  onClose: () => void
}

export const AddComponentModal: React.FC<AddComponentModalProps> = ({
  onAddComponent,
  onClose
}) => {
  return (
    <div className="sim-modal-overlay" onClick={onClose}>
      <div className="sim-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="sim-modal-header">
          <h3>Add Virtual Component</h3>
          <button
            type="button"
            className="sim-modal-close"
            onClick={onClose}
            aria-label="Close"
          >
            &times;
          </button>
        </div>
        <div className="sim-modal-body">
          <div className="sim-comp-library-grid">
            <button
              type="button"
              className="sim-lib-btn"
              onClick={() => {
                onAddComponent('resistor')
                onClose()
              }}
            >
              <div className="sim-lib-icon sim-icon-resistor" />
              <div className="sim-lib-text">
                <strong>Resistor (220Ω - 10kΩ)</strong>
                <span>Current-limiting LED safeguard &amp; voltage divider element</span>
              </div>
            </button>

            <button
              type="button"
              className="sim-lib-btn"
              onClick={() => {
                onAddComponent('led')
                onClose()
              }}
            >
              <div className="sim-lib-icon sim-icon-led" />
              <div className="sim-lib-text">
                <strong>LED (Light Emitting Diode)</strong>
                <span>Visual digital or PWM output indicator</span>
              </div>
            </button>

            <button
              type="button"
              className="sim-lib-btn"
              onClick={() => {
                onAddComponent('button')
                onClose()
              }}
            >
              <div className="sim-lib-icon sim-icon-btn" />
              <div className="sim-lib-text">
                <strong>Push Button</strong>
                <span>Tactile digital input (Pull-up, Pull-down, or Internal Pull-up)</span>
              </div>
            </button>

            <button
              type="button"
              className="sim-lib-btn"
              onClick={() => {
                onAddComponent('potentiometer')
                onClose()
              }}
            >
              <div className="sim-lib-icon sim-icon-pot" />
              <div className="sim-lib-text">
                <strong>Potentiometer</strong>
                <span>10-bit analog voltage divider (0 - 1023 ADC / 0.00V - 5.00V)</span>
              </div>
            </button>

            <button
              type="button"
              className="sim-lib-btn"
              onClick={() => {
                onAddComponent('servo')
                onClose()
              }}
            >
              <div className="sim-lib-icon sim-icon-servo" />
              <div className="sim-lib-text">
                <strong>Servo Motor</strong>
                <span>Rotary actuator with simulated 0° to 180° angular position</span>
              </div>
            </button>

            <button
              type="button"
              className="sim-lib-btn"
              onClick={() => {
                onAddComponent('relay')
                onClose()
              }}
            >
              <div className="sim-lib-icon sim-icon-relay" />
              <div className="sim-lib-text">
                <strong>Relay Switch</strong>
                <span>Electromagnetic SPDT switch with energized/open contact state</span>
              </div>
            </button>

            <button
              type="button"
              className="sim-lib-btn"
              onClick={() => {
                onAddComponent('rgb_led')
                onClose()
              }}
            >
              <div className="sim-lib-icon sim-icon-rgb" />
              <div className="sim-lib-text">
                <strong>RGB LED</strong>
                <span>3-channel PWM mixed color display with live swatch</span>
              </div>
            </button>

            <button
              type="button"
              className="sim-lib-btn"
              onClick={() => {
                onAddComponent('buzzer')
                onClose()
              }}
            >
              <div className="sim-lib-icon sim-icon-buzzer" />
              <div className="sim-lib-text">
                <strong>Piezo Buzzer</strong>
                <span>Tone and frequency sound generator with visual waves</span>
              </div>
            </button>

            <button
              type="button"
              className="sim-lib-btn"
              onClick={() => {
                onAddComponent('dc_motor')
                onClose()
              }}
            >
              <div className="sim-lib-icon sim-icon-motor" />
              <div className="sim-lib-text">
                <strong>DC Motor</strong>
                <span>Bidirectional motor with variable PWM speed and H-Bridge pins</span>
              </div>
            </button>

            <button
              type="button"
              className="sim-lib-btn"
              onClick={() => {
                onAddComponent('ultrasonic')
                onClose()
              }}
            >
              <div className="sim-lib-icon sim-icon-us" />
              <div className="sim-lib-text">
                <strong>Ultrasonic Distance Sensor</strong>
                <span>HC-SR04 sonar rangefinder (2 - 400cm, pulse timing)</span>
              </div>
            </button>

            <button
              type="button"
              className="sim-lib-btn"
              onClick={() => {
                onAddComponent('pir')
                onClose()
              }}
            >
              <div className="sim-lib-icon sim-icon-pir" />
              <div className="sim-lib-text">
                <strong>PIR Motion Sensor</strong>
                <span>Infrared motion trigger with hold timer and retrigger modes</span>
              </div>
            </button>

            <button
              type="button"
              className="sim-lib-btn"
              onClick={() => {
                onAddComponent('ldr')
                onClose()
              }}
            >
              <div className="sim-lib-icon sim-icon-ldr" />
              <div className="sim-lib-text">
                <strong>LDR Ambient Light Sensor</strong>
                <span>Photoresistor with calibrated lux-to-ADC voltage curve</span>
              </div>
            </button>

            <button
              type="button"
              className="sim-lib-btn"
              onClick={() => {
                onAddComponent('dht')
                onClose()
              }}
            >
              <div className="sim-lib-icon sim-icon-dht" />
              <div className="sim-lib-text">
                <strong>DHT11 / DHT22 Sensor</strong>
                <span>Digital temperature (°C / °F) and relative humidity (% RH)</span>
              </div>
            </button>

            <button
              type="button"
              className="sim-lib-btn"
              onClick={() => {
                onAddComponent('digital_sensor')
                onClose()
              }}
            >
              <div className="sim-lib-icon sim-icon-ds" />
              <div className="sim-lib-text">
                <strong>Generic Digital Sensor</strong>
                <span>Controllable binary trigger / switch</span>
              </div>
            </button>

            <button
              type="button"
              className="sim-lib-btn"
              onClick={() => {
                onAddComponent('analog_sensor')
                onClose()
              }}
            >
              <div className="sim-lib-icon sim-icon-as" />
              <div className="sim-lib-text">
                <strong>Generic Analog Sensor</strong>
                <span>Variable 0-1023 voltage source</span>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// -------------------------------------------------------------------------
// Component Card Renderers: Core Outputs & Actuators
// -------------------------------------------------------------------------

interface LedCardProps {
  config: VirtualLedConfig
  engine: SimulationEngine
  onPinChange: (pin: string) => void
  onRemove: () => void
}

const LedCard: React.FC<LedCardProps> = ({ config, engine, onPinChange, onRemove }) => {
  const ledState = engine.components.getLedState(config.id)
  const pinObj = engine.board.getPin(config.pin)
  const isPwm = pinObj?.pwmValue !== undefined && pinObj.pwmValue > 0 && pinObj.pwmValue < 255

  return (
    <div className={`sim-card sim-card-led ${ledState.isOn ? 'active' : ''}`}>
      <div className="sim-card-header">
        <div className="sim-card-badge">LED</div>
        <div className="sim-card-title">{config.name}</div>
        <button
          type="button"
          className="sim-card-remove"
          onClick={onRemove}
          title="Remove LED"
          aria-label={`Remove ${config.name}`}
        >
          &times;
        </button>
      </div>

      <div className="sim-card-body">
        <div className="sim-led-visual">
          <div
            className={`sim-led-bulb ${ledState.isOn ? 'on' : 'off'}`}
            style={{
              opacity: ledState.isOn ? (isPwm ? Math.max(0.2, ledState.brightness / 100) : 1) : 0.2
            }}
          >
            <div className="sim-led-glare" />
          </div>
          <div className="sim-led-state-label">
            {ledState.isOn ? (isPwm ? `PWM ${ledState.brightness}%` : 'HIGH (ON)') : 'LOW (OFF)'}
          </div>
        </div>

        <div className="sim-card-control">
          <label htmlFor={`pin-select-${config.id}`}>Pin</label>
          <select
            id={`pin-select-${config.id}`}
            value={config.pin}
            onChange={(e) => onPinChange(e.target.value)}
          >
            {DIGITAL_PIN_OPTIONS.map((p) => (
              <option key={p} value={p}>
                D{p}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  )
}

interface ButtonCardProps {
  config: VirtualButtonConfig
  engine: SimulationEngine
  onUpdate: (updated: VirtualButtonConfig) => void
  onRemove: () => void
}

const ButtonCard: React.FC<ButtonCardProps> = ({ config, engine, onUpdate, onRemove }) => {
  const isPressed = engine.components.isButtonPressed(config.id)
  const isLatched = Boolean(config.isLatched)
  const pullMode: ButtonPullMode =
    config.pullMode ?? (config.activeLow === false ? 'pulldown' : 'pullup')
  const eleState = engine.components.getButtonElectricalState(config.id)

  const handleMouseDown = (): void => {
    if (isLatched) return
    engine.components.setButtonPressed(config.id, true)
  }

  const handleMouseUp = (): void => {
    if (isLatched) return
    engine.components.setButtonPressed(config.id, false)
  }

  const handleToggleLatch = (): void => {
    const nextLatch = !isLatched
    const updated: VirtualButtonConfig = { ...config, isLatched: nextLatch }
    onUpdate(updated)
    engine.components.setButtonPressed(config.id, nextLatch)
  }

  const handlePullModeChange = (newMode: ButtonPullMode): void => {
    const updated: VirtualButtonConfig = {
      ...config,
      pullMode: newMode,
      activeLow: newMode !== 'pulldown'
    }
    onUpdate(updated)
    engine.components.addComponent(updated)
    engine.components.setButtonPressed(config.id, isLatched ? true : isPressed)
  }

  const handlePinChange = (pin: string): void => {
    const updated: VirtualButtonConfig = { ...config, pin }
    onUpdate(updated)
    engine.components.addComponent(updated)
  }

  const voltageStr = eleState.voltage.toFixed(1)
  const levelStr = eleState.digitalValue === 1 ? 'HIGH' : 'LOW'

  return (
    <div className={`sim-card sim-card-btn ${isPressed ? 'pressed' : ''}`}>
      <div className="sim-card-header">
        <div className="sim-card-badge">BUTTON</div>
        <div className="sim-card-title">{config.name}</div>
        <button
          type="button"
          className="sim-card-remove"
          onClick={onRemove}
          title="Remove Button"
          aria-label={`Remove ${config.name}`}
        >
          &times;
        </button>
      </div>

      <div className="sim-card-body">
        <div className="sim-btn-container">
          <button
            type="button"
            className={`sim-push-button ${isPressed ? 'active' : ''} ${isLatched ? 'latched' : ''}`}
            onMouseDown={handleMouseDown}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
            onTouchStart={handleMouseDown}
            onTouchEnd={handleMouseUp}
            title={
              isLatched
                ? 'Button is latched ON. Click Unlock to release.'
                : 'Press and hold to push button'
            }
          >
            <div className="sim-btn-cap" />
          </button>

          <div className="sim-btn-status-group">
            <div className="sim-btn-state-row">
              <span className={`sim-state-indicator ${isPressed ? 'active' : ''}`}>
                {isPressed ? '● PRESSED' : '○ RELEASED'}
              </span>
              <span className="sim-elec-tag">
                {voltageStr}V ({levelStr})
              </span>
            </div>

            <button
              type="button"
              className={`sim-latch-toggle-btn ${isLatched ? 'latched' : ''}`}
              onClick={handleToggleLatch}
              title="Toggle latch to keep button pressed without holding mouse"
            >
              {isLatched ? 'Locked [ON]' : 'Latch [OFF]'}
            </button>
          </div>
        </div>

        <div className="sim-card-controls-row">
          <div className="sim-card-control">
            <label htmlFor={`pin-select-${config.id}`}>Pin</label>
            <select
              id={`pin-select-${config.id}`}
              value={config.pin}
              onChange={(e) => handlePinChange(e.target.value)}
            >
              {DIGITAL_PIN_OPTIONS.map((p) => (
                <option key={p} value={p}>
                  D{p}
                </option>
              ))}
            </select>
          </div>

          <div className="sim-card-control">
            <label htmlFor={`pull-select-${config.id}`}>Resistor Mode</label>
            <select
              id={`pull-select-${config.id}`}
              value={pullMode}
              onChange={(e) => handlePullModeChange(e.target.value as ButtonPullMode)}
            >
              <option value="pullup">Pull-up (HIGH released / LOW pressed)</option>
              <option value="pulldown">Pull-down (LOW released / HIGH pressed)</option>
              <option value="internal_pullup">Internal Pull-up (INPUT_PULLUP)</option>
            </select>
          </div>
        </div>
      </div>
    </div>
  )
}

interface PotentiometerCardProps {
  config: VirtualPotentiometerConfig
  engine: SimulationEngine
  onUpdate: (updated: VirtualPotentiometerConfig) => void
  onRemove: () => void
}

const PotentiometerCard: React.FC<PotentiometerCardProps> = ({
  config,
  engine,
  onUpdate,
  onRemove
}) => {
  const potState = engine.components.getPotentiometerState(config.id)
  const currentVal = potState.value
  const voltage = potState.voltage.toFixed(2)
  const percent = potState.percentage

  const handleValueChange = (newVal: number): void => {
    const clamped = Math.max(0, Math.min(1023, Math.round(newVal)))
    engine.components.setPotentiometerValue(config.id, clamped)
    onUpdate({ ...config, currentValue: clamped })
  }

  const handlePinChange = (pin: string): void => {
    const updated = { ...config, pin }
    onUpdate(updated)
    engine.components.addComponent(updated)
  }

  return (
    <div className="sim-card sim-card-pot">
      <div className="sim-card-header">
        <div className="sim-card-badge">POT</div>
        <div className="sim-card-title">{config.name}</div>
        <button
          type="button"
          className="sim-card-remove"
          onClick={onRemove}
          title="Remove Potentiometer"
          aria-label={`Remove ${config.name}`}
        >
          &times;
        </button>
      </div>

      <div className="sim-card-body">
        <div className="sim-pot-meter">
          <div className="sim-pot-readout">
            <div className="sim-pot-primary">
              <span className="sim-pot-val">{currentVal}</span>
              <span className="sim-pot-raw-label">/ 1023 ADC</span>
            </div>
            <div className="sim-pot-secondary">
              <span className="sim-pot-voltage">{voltage}V</span>
              <span className="sim-pot-percent">{percent}%</span>
            </div>
          </div>

          <input
            type="range"
            min="0"
            max="1023"
            step="1"
            value={currentVal}
            onChange={(e) => handleValueChange(parseInt(e.target.value, 10))}
            className="sim-slider"
            title={`Slide to adjust ADC value: ${currentVal} (0 - 1023)`}
          />

          <div className="sim-pot-presets">
            <button
              type="button"
              className="sim-preset-btn"
              onClick={() => handleValueChange(0)}
              title="Set to minimum (0V)"
            >
              0V (Min)
            </button>
            <button
              type="button"
              className="sim-preset-btn"
              onClick={() => handleValueChange(512)}
              title="Set to midpoint (2.5V)"
            >
              2.5V (Mid)
            </button>
            <button
              type="button"
              className="sim-preset-btn"
              onClick={() => handleValueChange(1023)}
              title="Set to maximum (5.0V)"
            >
              5.0V (Max)
            </button>
          </div>
        </div>

        <div className="sim-card-control">
          <label htmlFor={`pin-select-${config.id}`}>Analog Pin</label>
          <select
            id={`pin-select-${config.id}`}
            value={config.pin}
            onChange={(e) => handlePinChange(e.target.value)}
          >
            {ANALOG_PIN_OPTIONS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  )
}

// -------------------------------------------------------------------------
// v0.4 Actuators: Servo Motor
// -------------------------------------------------------------------------

interface ServoCardProps {
  config: VirtualServoConfig
  engine: SimulationEngine
  onUpdate: (updated: VirtualServoConfig) => void
  onRemove: () => void
}

const ServoCard: React.FC<ServoCardProps> = ({ config, engine, onUpdate, onRemove }) => {
  const servoState = engine.components.getServoState(config.id)
  const angle = servoState.angle

  const handleAngleChange = (newAngle: number): void => {
    const clamped = Math.max(0, Math.min(180, Math.round(newAngle)))
    engine.components.setServoAngle(config.id, clamped)
    onUpdate({ ...config, currentAngle: clamped })
  }

  const handlePinChange = (pin: string): void => {
    const updated = { ...config, pin }
    onUpdate(updated)
    engine.components.addComponent(updated)
  }

  return (
    <div className="sim-card sim-card-servo">
      <div className="sim-card-header">
        <div className="sim-card-badge">SERVO</div>
        <div className="sim-card-title">{config.name}</div>
        <button
          type="button"
          className="sim-card-remove"
          onClick={onRemove}
          title="Remove Servo"
          aria-label={`Remove ${config.name}`}
        >
          &times;
        </button>
      </div>

      <div className="sim-card-body">
        {/* Animated Servo Horn Visual */}
        <div className="sim-servo-visual">
          <div className="sim-servo-dial">
            <div
              className="sim-servo-arm"
              style={{ transform: `rotate(${angle - 90}deg)` }}
              title={`Servo Shaft Angle: ${angle}°`}
            >
              <div className="sim-servo-hub" />
              <div className="sim-servo-horn" />
            </div>
          </div>
          <div className="sim-servo-readout">
            <div className="sim-servo-angle">
              <strong>{angle}°</strong>
            </div>
            <div className="sim-sensor-subtext">{servoState.pulseUs} µs pulse</div>
          </div>
        </div>

        <input
          type="range"
          min="0"
          max="180"
          step="1"
          value={angle}
          onChange={(e) => handleAngleChange(parseInt(e.target.value, 10))}
          className="sim-slider"
          title={`Adjust servo angle: ${angle}° (0 - 180)`}
        />

        <div className="sim-pot-presets">
          <button
            type="button"
            className="sim-preset-btn"
            onClick={() => handleAngleChange(0)}
            title="Rotate to 0 degrees"
          >
            0° (Min)
          </button>
          <button
            type="button"
            className="sim-preset-btn"
            onClick={() => handleAngleChange(90)}
            title="Rotate to center position (90 degrees)"
          >
            90° (Mid)
          </button>
          <button
            type="button"
            className="sim-preset-btn"
            onClick={() => handleAngleChange(180)}
            title="Rotate to 180 degrees"
          >
            180° (Max)
          </button>
        </div>

        <div className="sim-card-control">
          <label htmlFor={`pin-select-${config.id}`}>PWM Pin</label>
          <select
            id={`pin-select-${config.id}`}
            value={config.pin}
            onChange={(e) => handlePinChange(e.target.value)}
          >
            {DIGITAL_PIN_OPTIONS.map((p) => (
              <option key={p} value={p}>
                D{p} {PWM_PIN_OPTIONS.includes(p) ? '★' : ''}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  )
}

// -------------------------------------------------------------------------
// v0.4 Actuators: Relay Switch
// -------------------------------------------------------------------------

interface RelayCardProps {
  config: VirtualRelayConfig
  engine: SimulationEngine
  onUpdate: (updated: VirtualRelayConfig) => void
  onRemove: () => void
}

const RelayCard: React.FC<RelayCardProps> = ({ config, engine, onUpdate, onRemove }) => {
  const relayState = engine.components.getRelayState(config.id)
  const isEnergized = relayState.isEnergized

  const handleToggle = (): void => {
    engine.components.setRelayEnergized(config.id, !isEnergized)
    onUpdate({ ...config, isEnergized: !isEnergized })
  }

  const handleActiveLowToggle = (activeLow: boolean): void => {
    const updated = { ...config, activeLow }
    onUpdate(updated)
    engine.components.addComponent(updated)
  }

  const handlePinChange = (pin: string): void => {
    const updated = { ...config, pin }
    onUpdate(updated)
    engine.components.addComponent(updated)
  }

  return (
    <div className={`sim-card sim-card-relay ${isEnergized ? 'active' : ''}`}>
      <div className="sim-card-header">
        <div className="sim-card-badge">RELAY</div>
        <div className="sim-card-title">{config.name}</div>
        <button
          type="button"
          className="sim-card-remove"
          onClick={onRemove}
          title="Remove Relay"
          aria-label={`Remove ${config.name}`}
        >
          &times;
        </button>
      </div>

      <div className="sim-card-body">
        {/* Schematic Circuit View */}
        <div className="sim-relay-schematic">
          <div className="sim-relay-box">
            <div className={`sim-relay-led ${isEnergized ? 'on' : 'off'}`} title="Coil Status LED" />
            <div className="sim-relay-terminals">
              <span className="sim-terminal com">COM</span>
              <div className={`sim-relay-switch-arm ${isEnergized ? 'no-closed' : 'nc-closed'}`}>
                <div className="sim-arm-line" />
              </div>
              <div className="sim-relay-contacts">
                <span className={`sim-terminal nc ${!isEnergized ? 'active' : ''}`}>NC</span>
                <span className={`sim-terminal no ${isEnergized ? 'active' : ''}`}>NO</span>
              </div>
            </div>
          </div>
          <div className="sim-btn-state-row">
            <span className={`sim-state-indicator ${isEnergized ? 'active' : ''}`}>
              {isEnergized ? '● ENERGIZED (NO CLOSED)' : '○ DE-ENERGIZED (NC CLOSED)'}
            </span>
          </div>
        </div>

        <button
          type="button"
          className={`sim-toggle-btn ${isEnergized ? 'active' : ''}`}
          onClick={handleToggle}
          title="Manually toggle coil state"
        >
          <span>{isEnergized ? 'Coil Active (ON)' : 'Coil Idle (OFF)'}</span>
        </button>

        <div className="sim-card-control-dual">
          <div className="sim-card-control">
            <label htmlFor={`pin-select-${config.id}`}>Pin</label>
            <select
              id={`pin-select-${config.id}`}
              value={config.pin}
              onChange={(e) => handlePinChange(e.target.value)}
            >
              {DIGITAL_PIN_OPTIONS.map((p) => (
                <option key={p} value={p}>
                  D{p}
                </option>
              ))}
            </select>
          </div>

          <div className="sim-card-control">
            <label htmlFor={`logic-select-${config.id}`}>Logic</label>
            <select
              id={`logic-select-${config.id}`}
              value={config.activeLow ? 'low' : 'high'}
              onChange={(e) => handleActiveLowToggle(e.target.value === 'low')}
            >
              <option value="high">Active-HIGH</option>
              <option value="low">Active-LOW</option>
            </select>
          </div>
        </div>
      </div>
    </div>
  )
}

// -------------------------------------------------------------------------
// v0.4 Outputs: RGB LED (3-Channel PWM)
// -------------------------------------------------------------------------

interface RgbLedCardProps {
  config: VirtualRgbLedConfig
  engine: SimulationEngine
  onUpdate: (updated: VirtualRgbLedConfig) => void
  onRemove: () => void
}

const RgbLedCard: React.FC<RgbLedCardProps> = ({ config, engine, onUpdate, onRemove }) => {
  const rgbState = engine.components.getRgbLedState(config.id)

  const handlePinChange = (channel: 'red' | 'green' | 'blue', pin: string): void => {
    const updated = {
      ...config,
      [channel === 'red' ? 'redPin' : channel === 'green' ? 'greenPin' : 'bluePin']: pin
    }
    onUpdate(updated)
    engine.components.addComponent(updated)
  }

  return (
    <div className="sim-card sim-card-rgb">
      <div className="sim-card-header">
        <div className="sim-card-badge">RGB LED</div>
        <div className="sim-card-title">{config.name}</div>
        <button
          type="button"
          className="sim-card-remove"
          onClick={onRemove}
          title="Remove RGB LED"
          aria-label={`Remove ${config.name}`}
        >
          &times;
        </button>
      </div>

      <div className="sim-card-body">
        {/* Blended Multi-color Swatch */}
        <div className="sim-rgb-visual">
          <div
            className="sim-rgb-bulb"
            style={{
              backgroundColor: rgbState.hex,
              boxShadow: rgbState.isOn ? `0 0 16px ${rgbState.hex}` : 'none'
            }}
          >
            <div className="sim-led-glare" />
          </div>
          <div className="sim-rgb-channels">
            <span className="sim-channel-badge r">R: {rgbState.r}</span>
            <span className="sim-channel-badge g">G: {rgbState.g}</span>
            <span className="sim-channel-badge b">B: {rgbState.b}</span>
            <span className="sim-channel-hex">{rgbState.hex.toUpperCase()}</span>
          </div>
        </div>

        <div className="sim-card-control-trio">
          <div className="sim-card-control">
            <label htmlFor={`r-pin-${config.id}`}>Red</label>
            <select
              id={`r-pin-${config.id}`}
              value={config.redPin}
              onChange={(e) => handlePinChange('red', e.target.value)}
            >
              {DIGITAL_PIN_OPTIONS.map((p) => (
                <option key={p} value={p}>
                  D{p}
                </option>
              ))}
            </select>
          </div>

          <div className="sim-card-control">
            <label htmlFor={`g-pin-${config.id}`}>Green</label>
            <select
              id={`g-pin-${config.id}`}
              value={config.greenPin}
              onChange={(e) => handlePinChange('green', e.target.value)}
            >
              {DIGITAL_PIN_OPTIONS.map((p) => (
                <option key={p} value={p}>
                  D{p}
                </option>
              ))}
            </select>
          </div>

          <div className="sim-card-control">
            <label htmlFor={`b-pin-${config.id}`}>Blue</label>
            <select
              id={`b-pin-${config.id}`}
              value={config.bluePin}
              onChange={(e) => handlePinChange('blue', e.target.value)}
            >
              {DIGITAL_PIN_OPTIONS.map((p) => (
                <option key={p} value={p}>
                  D{p}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </div>
  )
}

// -------------------------------------------------------------------------
// v0.4 Sound: Piezo Buzzer
// -------------------------------------------------------------------------

interface BuzzerCardProps {
  config: VirtualBuzzerConfig
  engine: SimulationEngine
  onPinChange: (pin: string) => void
  onRemove: () => void
}

const BuzzerCard: React.FC<BuzzerCardProps> = ({ config, engine, onPinChange, onRemove }) => {
  const buzzerState = engine.components.getBuzzerState(config.id)
  const isPlaying = buzzerState.isPlaying

  const handleTestTone = (): void => {
    if (isPlaying) {
      engine.components.stopTone(config.id)
    } else {
      engine.components.playTone(config.id, 2000)
    }
  }

  return (
    <div className={`sim-card sim-card-buzzer ${isPlaying ? 'active' : ''}`}>
      <div className="sim-card-header">
        <div className="sim-card-badge">BUZZER</div>
        <div className="sim-card-title">{config.name}</div>
        <button
          type="button"
          className="sim-card-remove"
          onClick={onRemove}
          title="Remove Buzzer"
          aria-label={`Remove ${config.name}`}
        >
          &times;
        </button>
      </div>

      <div className="sim-card-body">
        <div className="sim-buzzer-visual">
          <div className={`sim-buzzer-speaker ${isPlaying ? 'sounding' : ''}`} aria-hidden="true">
            <div className="sim-buzzer-cone" />
            <div className="sim-buzzer-waves">
              <span className="wave w1" />
              <span className="wave w2" />
              <span className="wave w3" />
            </div>
          </div>
          <div className="sim-btn-state-row">
            <span className={`sim-state-indicator ${isPlaying ? 'active' : ''}`}>
              {isPlaying ? `● BEEPING (${buzzerState.frequencyHz} Hz)` : '○ SILENT'}
            </span>
          </div>
        </div>

        <button
          type="button"
          className={`sim-toggle-btn ${isPlaying ? 'active' : ''}`}
          onClick={handleTestTone}
          title="Test audio tone"
        >
          <span>{isPlaying ? 'Stop Sound' : 'Play Test Beep'}</span>
        </button>

        <div className="sim-card-control">
          <label htmlFor={`pin-select-${config.id}`}>Pin</label>
          <select
            id={`pin-select-${config.id}`}
            value={config.pin}
            onChange={(e) => onPinChange(e.target.value)}
          >
            {DIGITAL_PIN_OPTIONS.map((p) => (
              <option key={p} value={p}>
                D{p}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  )
}

// -------------------------------------------------------------------------
// v0.4 Actuators: DC Motor
// -------------------------------------------------------------------------

interface DcMotorCardProps {
  config: VirtualDcMotorConfig
  engine: SimulationEngine
  onUpdate: (updated: VirtualDcMotorConfig) => void
  onRemove: () => void
}

const DcMotorCard: React.FC<DcMotorCardProps> = ({ config, engine, onUpdate, onRemove }) => {
  const motorState = engine.components.getDcMotorState(config.id)

  const handleSpeedChange = (speed: number): void => {
    engine.components.setDcMotorSpeed(config.id, speed, motorState.direction)
    onUpdate({ ...config, speed })
  }

  const handleDirectionChange = (dir: 'forward' | 'reverse' | 'stopped'): void => {
    engine.components.setDcMotorSpeed(config.id, motorState.speed, dir)
    onUpdate({ ...config, direction: dir })
  }

  const handlePinChange = (field: 'enablePin' | 'in1Pin' | 'in2Pin', pin: string): void => {
    const updated = { ...config, [field]: pin }
    onUpdate(updated)
    engine.components.addComponent(updated)
  }

  const isSpinning = motorState.speed > 0
  const spinSpeedSec = Math.max(0.1, 2.0 - (motorState.speed / 255) * 1.8)

  return (
    <div className={`sim-card sim-card-motor ${isSpinning ? 'active' : ''}`}>
      <div className="sim-card-header">
        <div className="sim-card-badge">DC MOTOR</div>
        <div className="sim-card-title">{config.name}</div>
        <button
          type="button"
          className="sim-card-remove"
          onClick={onRemove}
          title="Remove Motor"
          aria-label={`Remove ${config.name}`}
        >
          &times;
        </button>
      </div>

      <div className="sim-card-body">
        {/* Animated Motor Fan Blade */}
        <div className="sim-motor-visual">
          <div
            className={`sim-motor-rotor ${isSpinning ? 'spinning' : ''} ${motorState.direction}`}
            style={{
              animationDuration: isSpinning ? `${spinSpeedSec}s` : '0s'
            }}
          >
            <div className="sim-motor-blade b1" />
            <div className="sim-motor-blade b2" />
            <div className="sim-motor-center" />
          </div>
          <div className="sim-motor-readout">
            <div className="sim-motor-speed">
              <strong>{motorState.percentage}%</strong> Speed
            </div>
            <div className="sim-sensor-subtext">{motorState.direction.toUpperCase()}</div>
          </div>
        </div>

        <input
          type="range"
          min="0"
          max="255"
          step="5"
          value={motorState.speed}
          onChange={(e) => handleSpeedChange(parseInt(e.target.value, 10))}
          className="sim-slider"
          title={`Speed: ${motorState.speed} (0 - 255 PWM)`}
        />

        <div className="sim-pot-presets">
          <button
            type="button"
            className="sim-preset-btn"
            onClick={() => handleSpeedChange(0)}
            title="Stop motor"
          >
            Stop (0%)
          </button>
          <button
            type="button"
            className="sim-preset-btn"
            onClick={() => handleSpeedChange(128)}
            title="Set half speed"
          >
            50%
          </button>
          <button
            type="button"
            className="sim-preset-btn"
            onClick={() => handleSpeedChange(255)}
            title="Set full speed"
          >
            100%
          </button>
        </div>

        <div className="sim-card-control-dual">
          <div className="sim-card-control">
            <label htmlFor={`pwm-pin-${config.id}`}>PWM Speed</label>
            <select
              id={`pwm-pin-${config.id}`}
              value={config.enablePin}
              onChange={(e) => handlePinChange('enablePin', e.target.value)}
            >
              {DIGITAL_PIN_OPTIONS.map((p) => (
                <option key={p} value={p}>
                  D{p}
                </option>
              ))}
            </select>
          </div>

          <div className="sim-card-control">
            <label htmlFor={`dir-select-${config.id}`}>Direction</label>
            <select
              id={`dir-select-${config.id}`}
              value={motorState.direction}
              onChange={(e) => handleDirectionChange(e.target.value as 'forward' | 'reverse' | 'stopped')}
            >
              <option value="forward">Forward (CW)</option>
              <option value="reverse">Reverse (CCW)</option>
              <option value="stopped">Stopped</option>
            </select>
          </div>
        </div>
      </div>
    </div>
  )
}

// -------------------------------------------------------------------------
// Sensors (HC-SR04, PIR, LDR, DHT, Digital, Analog)
// -------------------------------------------------------------------------

interface UltrasonicCardProps {
  config: VirtualUltrasonicConfig
  engine: SimulationEngine
  onTrigPinChange: (pin: string) => void
  onEchoPinChange: (pin: string) => void
  onRemove: () => void
}

const UltrasonicCard: React.FC<UltrasonicCardProps> = ({
  config,
  engine,
  onTrigPinChange,
  onEchoPinChange,
  onRemove
}) => {
  const distance = engine.components.getUltrasonicDistance(config.id)
  const echoUs = engine.components.getUltrasonicEchoDurationUs(distance)

  return (
    <div className="sim-card sim-card-us">
      <div className="sim-card-header">
        <div className="sim-card-badge">HC-SR04</div>
        <div className="sim-card-title">{config.name}</div>
        <button
          type="button"
          className="sim-card-remove"
          onClick={onRemove}
          title="Remove Sensor"
          aria-label={`Remove ${config.name}`}
        >
          &times;
        </button>
      </div>

      <div className="sim-card-body">
        <div className="sim-us-display">
          <div className="sim-us-eyes" aria-hidden="true">
            <div className="sim-us-eye trig" title="Transmitter (TRIG)" />
            <div className="sim-us-eye echo" title="Receiver (ECHO)" />
          </div>
          <div className="sim-sensor-dual-readout">
            <div className="sim-us-dist-readout">
              <strong>{distance}</strong> cm
            </div>
            <div className="sim-sensor-subtext">{echoUs} µs echo</div>
          </div>
        </div>

        <input
          type="range"
          min="2"
          max="400"
          step="1"
          value={distance}
          onChange={(e) =>
            engine.components.setUltrasonicDistance(config.id, parseInt(e.target.value, 10))
          }
          className="sim-slider"
          title="Adjust distance between 2cm and 400cm"
        />

        <div className="sim-card-control-dual">
          <div className="sim-card-control">
            <label htmlFor={`trig-select-${config.id}`}>Trig</label>
            <select
              id={`trig-select-${config.id}`}
              value={config.trigPin}
              onChange={(e) => onTrigPinChange(e.target.value)}
            >
              {DIGITAL_PIN_OPTIONS.map((p) => (
                <option key={p} value={p}>
                  D{p}
                </option>
              ))}
            </select>
          </div>

          <div className="sim-card-control">
            <label htmlFor={`echo-select-${config.id}`}>Echo</label>
            <select
              id={`echo-select-${config.id}`}
              value={config.echoPin}
              onChange={(e) => onEchoPinChange(e.target.value)}
            >
              {DIGITAL_PIN_OPTIONS.map((p) => (
                <option key={p} value={p}>
                  D{p}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </div>
  )
}

interface PirCardProps {
  config: VirtualPirConfig
  engine: SimulationEngine
  onPinChange: (pin: string) => void
  onRemove: () => void
}

const PirCard: React.FC<PirCardProps> = ({ config, engine, onPinChange, onRemove }) => {
  const isMotion = engine.components.isPirMotionDetected(config.id)
  const [isLocked, setIsLocked] = useState(false)

  const handleTriggerPulse = (): void => {
    if (isLocked) return
    engine.components.triggerPirMotionPulse(config.id, config.holdTimeMs || 3000)
  }

  const handleToggleLock = (): void => {
    const next = !isLocked
    setIsLocked(next)
    engine.components.setPirMotion(config.id, next)
  }

  return (
    <div className={`sim-card sim-card-pir ${isMotion ? 'active' : ''}`}>
      <div className="sim-card-header">
        <div className="sim-card-badge">PIR MOTION</div>
        <div className="sim-card-title">{config.name}</div>
        <button
          type="button"
          className="sim-card-remove"
          onClick={onRemove}
          title="Remove Sensor"
          aria-label={`Remove ${config.name}`}
        >
          &times;
        </button>
      </div>

      <div className="sim-card-body">
        <div className="sim-pir-visual">
          <div className={`sim-pir-lens ${isMotion ? 'detected' : ''}`} aria-hidden="true">
            <div className="sim-pir-grid" />
          </div>
          <div className="sim-btn-state-row">
            <span className={`sim-state-indicator ${isMotion ? 'active' : ''}`}>
              {isMotion ? '● MOTION DETECTED' : '○ IDLE / CLEAR'}
            </span>
            <span className="sim-elec-tag">{isMotion ? '5.0V (HIGH)' : '0.0V (LOW)'}</span>
          </div>
        </div>

        <div className="sim-btn-presets">
          <button
            type="button"
            className="sim-preset-btn sim-btn-pulse"
            onClick={handleTriggerPulse}
            disabled={isLocked}
            title="Simulate object moving across sensor beam for 3 seconds"
          >
            Trigger Motion Pulse (3s)
          </button>
          <button
            type="button"
            className={`sim-latch-toggle-btn ${isLocked ? 'latched' : ''}`}
            onClick={handleToggleLock}
            title="Lock sensor permanently in motion detected state"
          >
            {isLocked ? 'Lock [ON]' : 'Hold [OFF]'}
          </button>
        </div>

        <div className="sim-card-control">
          <label htmlFor={`pin-select-${config.id}`}>Digital Pin</label>
          <select
            id={`pin-select-${config.id}`}
            value={config.pin}
            onChange={(e) => onPinChange(e.target.value)}
          >
            {DIGITAL_PIN_OPTIONS.map((p) => (
              <option key={p} value={p}>
                D{p}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  )
}

interface LdrCardProps {
  config: VirtualLdrConfig
  engine: SimulationEngine
  onPinChange: (pin: string) => void
  onRemove: () => void
}

const LdrCard: React.FC<LdrCardProps> = ({ config, engine, onPinChange, onRemove }) => {
  const ldrState = engine.components.getLdrState(config.id)

  const handleLuxChange = (lux: number): void => {
    engine.components.setLdrLux(config.id, lux)
  }

  return (
    <div className="sim-card sim-card-ldr">
      <div className="sim-card-header">
        <div className="sim-card-badge">LDR LIGHT</div>
        <div className="sim-card-title">{config.name}</div>
        <button
          type="button"
          className="sim-card-remove"
          onClick={onRemove}
          title="Remove Sensor"
          aria-label={`Remove ${config.name}`}
        >
          &times;
        </button>
      </div>

      <div className="sim-card-body">
        <div className="sim-pot-meter">
          <div className="sim-pot-readout">
            <div className="sim-pot-primary">
              <span className="sim-pot-val">{ldrState.lux} Lux</span>
              <span className="sim-pot-raw-label">({ldrState.adc} ADC)</span>
            </div>
            <div className="sim-pot-secondary">
              <span className="sim-pot-voltage">{ldrState.voltage.toFixed(2)}V</span>
              <span className="sim-pot-percent">{ldrState.percentage}%</span>
            </div>
          </div>

          <input
            type="range"
            min="0"
            max="1000"
            step="5"
            value={ldrState.lux}
            onChange={(e) => handleLuxChange(parseInt(e.target.value, 10))}
            className="sim-slider"
            title={`Adjust ambient illuminance: ${ldrState.lux} Lux`}
          />

          <div className="sim-pot-presets">
            <button
              type="button"
              className="sim-preset-btn"
              onClick={() => handleLuxChange(10)}
              title="Dark room / Night (10 Lux)"
            >
              Dark (10lx)
            </button>
            <button
              type="button"
              className="sim-preset-btn"
              onClick={() => handleLuxChange(300)}
              title="Typical indoor room (300 Lux)"
            >
              Room (300lx)
            </button>
            <button
              type="button"
              className="sim-preset-btn"
              onClick={() => handleLuxChange(700)}
              title="Bright desk lamp (700 Lux)"
            >
              Desk (700lx)
            </button>
            <button
              type="button"
              className="sim-preset-btn"
              onClick={() => handleLuxChange(1000)}
              title="Direct sunlight (1000 Lux)"
            >
              Sun (1000lx)
            </button>
          </div>
        </div>

        <div className="sim-card-control">
          <label htmlFor={`pin-select-${config.id}`}>Analog Pin</label>
          <select
            id={`pin-select-${config.id}`}
            value={config.pin}
            onChange={(e) => onPinChange(e.target.value)}
          >
            {ANALOG_PIN_OPTIONS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  )
}

interface DhtCardProps {
  config: VirtualDhtConfig
  engine: SimulationEngine
  onUpdate: (updated: VirtualDhtConfig) => void
  onRemove: () => void
}

const DhtCard: React.FC<DhtCardProps> = ({ config, engine, onUpdate, onRemove }) => {
  const dhtState = engine.components.getDhtState(config.id)
  const isDht11 = dhtState.model === 'DHT11'

  const minTemp = isDht11 ? 0 : -40
  const maxTemp = isDht11 ? 50 : 80
  const minHum = isDht11 ? 20 : 0
  const maxHum = isDht11 ? 90 : 100

  const handleModelChange = (model: DhtModel): void => {
    const updated: VirtualDhtConfig = { ...config, model }
    onUpdate(updated)
    engine.components.setDhtValues(config.id, dhtState.temperatureC, dhtState.humidityPercent, model)
  }

  const handleTempChange = (temp: number): void => {
    engine.components.setDhtValues(config.id, temp, dhtState.humidityPercent)
    onUpdate({ ...config, temperatureC: temp })
  }

  const handleHumChange = (hum: number): void => {
    engine.components.setDhtValues(config.id, dhtState.temperatureC, hum)
    onUpdate({ ...config, humidityPercent: hum })
  }

  const handlePinChange = (pin: string): void => {
    const updated: VirtualDhtConfig = { ...config, pin }
    onUpdate(updated)
    engine.components.addComponent(updated)
  }

  return (
    <div className="sim-card sim-card-dht">
      <div className="sim-card-header">
        <div className="sim-card-badge">{dhtState.model}</div>
        <div className="sim-card-title">{config.name}</div>
        <button
          type="button"
          className="sim-card-remove"
          onClick={onRemove}
          title="Remove Sensor"
          aria-label={`Remove ${config.name}`}
        >
          &times;
        </button>
      </div>

      <div className="sim-card-body">
        <div className="sim-dht-section">
          <div className="sim-pot-readout">
            <span className="sim-sensor-label">TEMPERATURE</span>
            <div className="sim-pot-primary">
              <span className="sim-pot-val">{dhtState.temperatureC}°C</span>
              <span className="sim-pot-raw-label">/ {dhtState.temperatureF}°F</span>
            </div>
          </div>
          <input
            type="range"
            min={minTemp}
            max={maxTemp}
            step="1"
            value={dhtState.temperatureC}
            onChange={(e) => handleTempChange(parseInt(e.target.value, 10))}
            className="sim-slider"
            title={`Temperature: ${dhtState.temperatureC}°C`}
          />
        </div>

        <div className="sim-dht-section">
          <div className="sim-pot-readout">
            <span className="sim-sensor-label">HUMIDITY</span>
            <span className="sim-pot-val">{dhtState.humidityPercent}% RH</span>
          </div>
          <input
            type="range"
            min={minHum}
            max={maxHum}
            step="1"
            value={dhtState.humidityPercent}
            onChange={(e) => handleHumChange(parseInt(e.target.value, 10))}
            className="sim-slider"
            title={`Humidity: ${dhtState.humidityPercent}% RH`}
          />
        </div>

        <div className="sim-card-control-dual">
          <div className="sim-card-control">
            <label htmlFor={`model-select-${config.id}`}>Model</label>
            <select
              id={`model-select-${config.id}`}
              value={dhtState.model}
              onChange={(e) => handleModelChange(e.target.value as DhtModel)}
            >
              <option value="DHT11">DHT11</option>
              <option value="DHT22">DHT22</option>
            </select>
          </div>

          <div className="sim-card-control">
            <label htmlFor={`pin-select-${config.id}`}>Data Pin</label>
            <select
              id={`pin-select-${config.id}`}
              value={config.pin}
              onChange={(e) => handlePinChange(e.target.value)}
            >
              {DIGITAL_PIN_OPTIONS.map((p) => (
                <option key={p} value={p}>
                  D{p}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </div>
  )
}

interface DigitalSensorCardProps {
  config: VirtualDigitalSensorConfig
  engine: SimulationEngine
  onPinChange: (pin: string) => void
  onRemove: () => void
}

const DigitalSensorCard: React.FC<DigitalSensorCardProps> = ({
  config,
  engine,
  onPinChange,
  onRemove
}) => {
  const isActive = engine.components.isDigitalSensorActive(config.id)

  return (
    <div className={`sim-card sim-card-ds ${isActive ? 'active' : ''}`}>
      <div className="sim-card-header">
        <div className="sim-card-badge">DIGITAL SENSOR</div>
        <div className="sim-card-title">{config.name}</div>
        <button
          type="button"
          className="sim-card-remove"
          onClick={onRemove}
          title="Remove Sensor"
          aria-label={`Remove ${config.name}`}
        >
          &times;
        </button>
      </div>

      <div className="sim-card-body">
        <div className="sim-sensor-toggle">
          <button
            type="button"
            className={`sim-toggle-btn ${isActive ? 'active' : ''}`}
            onClick={() => engine.components.setDigitalSensorActive(config.id, !isActive)}
          >
            <span>{isActive ? 'HIGH (1)' : 'LOW (0)'}</span>
          </button>
        </div>

        <div className="sim-card-control">
          <label htmlFor={`pin-select-${config.id}`}>Pin</label>
          <select
            id={`pin-select-${config.id}`}
            value={config.pin}
            onChange={(e) => onPinChange(e.target.value)}
          >
            {DIGITAL_PIN_OPTIONS.map((p) => (
              <option key={p} value={p}>
                D{p}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  )
}

interface AnalogSensorCardProps {
  config: VirtualAnalogSensorConfig
  engine: SimulationEngine
  onPinChange: (pin: string) => void
  onRemove: () => void
}

const AnalogSensorCard: React.FC<AnalogSensorCardProps> = ({
  config,
  engine,
  onPinChange,
  onRemove
}) => {
  const currentVal = engine.components.getAnalogSensorValue(config.id)

  return (
    <div className="sim-card sim-card-as">
      <div className="sim-card-header">
        <div className="sim-card-badge">ANALOG SENSOR</div>
        <div className="sim-card-title">{config.name}</div>
        <button
          type="button"
          className="sim-card-remove"
          onClick={onRemove}
          title="Remove Sensor"
          aria-label={`Remove ${config.name}`}
        >
          &times;
        </button>
      </div>

      <div className="sim-card-body">
        <div className="sim-pot-meter">
          <div className="sim-pot-readout">
            <span className="sim-pot-val">Reading: {currentVal}</span>
          </div>

          <input
            type="range"
            min="0"
            max="1023"
            step="1"
            value={currentVal}
            onChange={(e) =>
              engine.components.setAnalogSensorValue(config.id, parseInt(e.target.value, 10))
            }
            className="sim-slider"
          />
        </div>

        <div className="sim-card-control">
          <label htmlFor={`pin-select-${config.id}`}>Pin</label>
          <select
            id={`pin-select-${config.id}`}
            value={config.pin}
            onChange={(e) => onPinChange(e.target.value)}
          >
            {ANALOG_PIN_OPTIONS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  )
}

// -------------------------------------------------------------------------
// v0.6 Passive Component: Axial Resistor
// -------------------------------------------------------------------------

interface ResistorCardProps {
  config: VirtualResistorConfig
  engine: SimulationEngine
  onUpdate: (updated: VirtualResistorConfig) => void
  onRemove: () => void
}

const RESISTOR_PRESETS = [220, 330, 1000, 4700, 10000]

const ResistorCard: React.FC<ResistorCardProps> = ({
  config,
  engine,
  onUpdate,
  onRemove
}) => {
  const resState = engine.components.getResistorState(config.id)
  const bands = getResistorColorBands(resState.resistanceOhms)

  const handleOhmsChange = (ohms: number): void => {
    const clamped = Math.max(1, Math.min(10_000_000, Math.round(ohms)))
    engine.components.setResistorOhms(config.id, clamped)
    onUpdate({ ...config, resistanceOhms: clamped })
  }

  return (
    <div className="sim-card sim-card-resistor">
      <div className="sim-card-header">
        <div className="sim-card-badge">RESISTOR</div>
        <div className="sim-card-title">{config.name}</div>
        <button
          type="button"
          className="sim-card-remove"
          onClick={onRemove}
          title="Remove Resistor"
          aria-label={`Remove ${config.name}`}
        >
          &times;
        </button>
      </div>

      <div className="sim-card-body">
        {/* Axial Resistor Graphic with EIA Color Bands */}
        <div className="sim-resistor-visual">
          <div className="sim-resistor-lead" />
          <div className="sim-resistor-body">
            {bands.map((col, idx) => (
              <span
                key={`band-${idx}`}
                className="sim-resistor-band"
                style={{ backgroundColor: col }}
              />
            ))}
          </div>
          <div className="sim-resistor-lead" />
          <div className="sim-resistor-value">
            <strong>{formatResistanceOhms(resState.resistanceOhms)}</strong>
            <span className="sim-sensor-subtext">0.25W ±5%</span>
          </div>
        </div>

        <div className="sim-pot-presets">
          {RESISTOR_PRESETS.map((val) => (
            <button
              key={val}
              type="button"
              className={`sim-preset-btn ${resState.resistanceOhms === val ? 'active' : ''}`}
              onClick={() => handleOhmsChange(val)}
              title={`Set to ${formatResistanceOhms(val)}`}
            >
              {formatResistanceOhms(val)}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

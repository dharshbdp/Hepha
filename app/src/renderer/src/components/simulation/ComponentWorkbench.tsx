/**
 * ComponentWorkbench — Virtual Hardware Scene & Interactive Peripherals
 * Renders real stateful component models (LED, Button, Potentiometer,
 * Digital Sensor, Analog Sensor, Ultrasonic Sensor) on a virtual breadboard.
 */

import React from 'react'
import type {
  VirtualComponentConfig,
  VirtualLedConfig,
  VirtualButtonConfig,
  VirtualPotentiometerConfig,
  VirtualDigitalSensorConfig,
  VirtualAnalogSensorConfig,
  VirtualUltrasonicConfig,
  ButtonPullMode
} from '@simulator'
import type { SimulationEngine } from '@simulator'

interface ComponentWorkbenchProps {
  engine: SimulationEngine
  components: VirtualComponentConfig[]
  onUpdateComponent: (updated: VirtualComponentConfig) => void
  onRemoveComponent: (id: string) => void
  onAddComponent: (type: VirtualComponentConfig['type']) => void
  isAddModalOpen: boolean
  setIsAddModalOpen: (open: boolean) => void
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

const ANALOG_PIN_OPTIONS = ['A0', 'A1', 'A2', 'A3', 'A4', 'A5']

export const ComponentWorkbench: React.FC<ComponentWorkbenchProps> = ({
  engine,
  components,
  onUpdateComponent,
  onRemoveComponent,
  onAddComponent,
  isAddModalOpen,
  setIsAddModalOpen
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
              Add virtual LEDs, buttons, potentiometers, or ultrasonic sensors to interact with your
              code.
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

              default:
                return null
            }
          })
        )}
      </div>

      {/* Add Component Dialog Modal */}
      {isAddModalOpen && (
        <div className="sim-modal-overlay" onClick={() => setIsAddModalOpen(false)}>
          <div className="sim-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="sim-modal-header">
              <h3>Add Virtual Component</h3>
              <button
                type="button"
                className="sim-modal-close"
                onClick={() => setIsAddModalOpen(false)}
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
                    onAddComponent('led')
                    setIsAddModalOpen(false)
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
                    setIsAddModalOpen(false)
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
                    setIsAddModalOpen(false)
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
                    onAddComponent('ultrasonic')
                    setIsAddModalOpen(false)
                  }}
                >
                  <div className="sim-lib-icon sim-icon-us" />
                  <div className="sim-lib-text">
                    <strong>Ultrasonic Distance Sensor</strong>
                    <span>HC-SR04 sonar rangefinder (2 - 400cm)</span>
                  </div>
                </button>

                <button
                  type="button"
                  className="sim-lib-btn"
                  onClick={() => {
                    onAddComponent('digital_sensor')
                    setIsAddModalOpen(false)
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
                    setIsAddModalOpen(false)
                  }}
                >
                  <div className="sim-lib-icon sim-icon-as" />
                  <div className="sim-lib-text">
                    <strong>Generic Analog Sensor</strong>
                    <span>Variable 0-1023 voltage source (LDR/MQ2)</span>
                  </div>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// -------------------------------------------------------------------------
// Component Card Renderers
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
        {/* Visual LED Graphic */}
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

        {/* Pin Connection Selector */}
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

  return (
    <div className="sim-card sim-card-us">
      <div className="sim-card-header">
        <div className="sim-card-badge">SONAR</div>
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
            <div className="sim-us-eye trig" title="Transmitter" />
            <div className="sim-us-eye echo" title="Receiver" />
          </div>
          <div className="sim-us-dist-readout">
            <strong>{distance}</strong> cm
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

/**
 * SimulationWorkspace — Main Simulation Environment Workspace
 * Assembles Toolbar, Interactive Component Workbench, Live GPIO Inspector,
 * Virtual Serial Monitor, and Diagnostics into a cohesive desktop workspace.
 */

import React, { useState, useEffect, useCallback } from 'react'
import * as Blockly from 'blockly'
import {
  SimulationEngine,
  DEMO_PROJECT_BLINK,
  type SimulationStatus,
  type VirtualComponentConfig,
  type VirtualPin,
  type SerialEntry,
  type SimulationDiagnostic,
  type SimulationDemoProject,
  type VirtualCircuitConfig,
  type CircuitWire,
  type CircuitValidationIssue,
  type MnaSolveResult
} from '@simulator'
import { SimulationToolbar } from './SimulationToolbar'
import { ComponentWorkbench, AddComponentModal } from './ComponentWorkbench'
import { GpioInspector } from './GpioInspector'
import { VirtualSerialMonitor } from './VirtualSerialMonitor'
import { SimulationDiagnostics } from './SimulationDiagnostics'
import { CircuitWorkspace } from './circuit'

interface SimulationWorkspaceProps {
  workspaceRef: React.RefObject<Blockly.WorkspaceSvg | null>
  blockCount: number
  boardId: string
  circuitConfig?: VirtualCircuitConfig
  onCircuitConfigChange?: (config: VirtualCircuitConfig) => void
  onLoadWorkspaceState?: (state: Record<string, unknown>) => void
}

export const SimulationWorkspace: React.FC<SimulationWorkspaceProps> = ({
  workspaceRef,
  blockCount,
  boardId,
  circuitConfig,
  onCircuitConfigChange,
  onLoadWorkspaceState
}) => {
  const [components, setComponents] = useState<VirtualComponentConfig[]>(() => {
    if (circuitConfig?.components && circuitConfig.components.length > 0) {
      return circuitConfig.components as VirtualComponentConfig[]
    }
    // Default initial component is D13 LED
    return [...DEMO_PROJECT_BLINK.circuitConfig.components]
  })

  const [engine] = useState(() => {
    const eng = new SimulationEngine(boardId)
    const initialComps =
      circuitConfig?.components && circuitConfig.components.length > 0
        ? (circuitConfig.components as VirtualComponentConfig[])
        : [...DEMO_PROJECT_BLINK.circuitConfig.components]
    eng.loadCircuitConfig({
      boardId,
      components: initialComps
    })
    return eng
  })

  // State hooks
  const [status, setStatus] = useState<SimulationStatus>(engine.getStatus())
  const [virtualTime, setVirtualTime] = useState<string>('00:00:00.000')
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(engine.getSpeed())
  const [pins, setPins] = useState<VirtualPin[]>(engine.board.getAllPins())
  const [serialEntries, setSerialEntries] = useState<readonly SerialEntry[]>([])
  const [diagnostics, setDiagnostics] = useState<SimulationDiagnostic[]>([])
  const [activeInspectorTab, setActiveInspectorTab] = useState<'gpio' | 'serial' | 'diag'>('gpio')
  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false)
  const [viewMode, setViewMode] = useState<'circuit' | 'workbench'>(
    () => circuitConfig?.viewMode || 'circuit'
  )
  const [wires, setWires] = useState<CircuitWire[]>(
    () =>
      circuitConfig?.wires || [
        { id: 'w_init_1', fromTerminal: 'board:13', toTerminal: 'bb:15a', color: '#3b82f6' },
        { id: 'w_init_2', fromTerminal: 'bb:16a', toTerminal: 'board:GND_1', color: '#18181b' }
      ]
  )
  const [circuitIssues, setCircuitIssues] = useState<CircuitValidationIssue[]>([])
  const [mnaResult, setMnaResult] = useState<MnaSolveResult | null>(null)
  const [selectedComponentId, setSelectedComponentId] = useState<string | null>(null)

  // Subscribe to engine events
  useEffect(() => {
    const unsubscribe = engine.subscribe((event) => {
      switch (event.type) {
        case 'status_change':
          setStatus(event.status)
          break

        case 'time_tick':
          setVirtualTime(engine.clock.formatTime())
          break

        case 'gpio_change':
          setPins(engine.board.getAllPins())
          break

        case 'serial_output':
          setSerialEntries([...engine.serial.getEntries()])
          break

        case 'diagnostic':
          setDiagnostics((prev) => [...prev, event.diagnostic])
          break

        case 'step_done':
          setPins(engine.board.getAllPins())
          setVirtualTime(engine.clock.formatTime())
          break

        case 'component_change':
          // Force re-render of component states
          setPins(engine.board.getAllPins())
          break
      }
    })

    return () => {
      unsubscribe()
      engine.stop()
    }
  }, [engine])

  // Sync workspace blocks into engine on start or compile
  const syncWorkspaceToEngine = useCallback((): boolean => {
    const ws = workspaceRef.current
    if (!ws) return false
    const program = engine.loadProgram(ws, boardId)
    setDiagnostics([...program.diagnostics])
    setPins(engine.board.getAllPins())
    return program.loop.length > 0 || program.setup.length > 0
  }, [engine, workspaceRef, boardId])

  const handleStart = (): void => {
    const hasBlocks = syncWorkspaceToEngine()
    if (!hasBlocks) return
    engine.start()
  }

  const handlePause = (): void => {
    engine.pause()
  }

  const handleResume = (): void => {
    engine.resume()
  }

  const handleStep = (): void => {
    if (status === 'idle' || status === 'stopped') {
      syncWorkspaceToEngine()
    }
    engine.step()
  }

  const handleReset = (): void => {
    engine.reset(false)
    setStatus('idle')
    setVirtualTime('00:00:00.000')
    setPins(engine.board.getAllPins())
    setSerialEntries([])
  }

  const handleStop = (): void => {
    engine.stop()
    setStatus('stopped')
  }

  const handleSpeedChange = (speed: number): void => {
    setSpeedMultiplier(speed)
    engine.setSpeed(speed)
  }

  const handleAddComponent = (type: VirtualComponentConfig['type']): void => {
    const count = components.filter((c) => c.type === type).length + 1
    let newComp: VirtualComponentConfig

    switch (type) {
      case 'led':
        newComp = {
          id: `led_${Date.now()}`,
          type: 'led',
          name: `LED ${count}`,
          pin: '13',
          color: '#22c55e'
        }
        break
      case 'button':
        newComp = {
          id: `btn_${Date.now()}`,
          type: 'button',
          name: `Button ${count}`,
          pin: '2',
          pullMode: 'pullup',
          activeLow: true
        }
        break
      case 'potentiometer':
        newComp = {
          id: `pot_${Date.now()}`,
          type: 'potentiometer',
          name: `Potentiometer ${count}`,
          pin: 'A0',
          currentValue: 512
        }
        break
      case 'ultrasonic':
        newComp = {
          id: `us_${Date.now()}`,
          type: 'ultrasonic',
          name: `Ultrasonic Sensor`,
          trigPin: '9',
          echoPin: '10',
          distanceCm: 50
        }
        break
      case 'digital_sensor':
        newComp = {
          id: `ds_${Date.now()}`,
          type: 'digital_sensor',
          name: `Digital Sensor ${count}`,
          pin: '4',
          activeHigh: true
        }
        break
      case 'analog_sensor':
        newComp = {
          id: `as_${Date.now()}`,
          type: 'analog_sensor',
          name: `Analog Sensor ${count}`,
          pin: 'A1',
          currentValue: 300
        }
        break
      case 'pir':
        newComp = {
          id: `pir_${Date.now()}`,
          type: 'pir',
          name: `PIR Motion ${count}`,
          pin: '2',
          motionDetected: false,
          holdTimeMs: 3000
        }
        break
      case 'ldr':
        newComp = {
          id: `ldr_${Date.now()}`,
          type: 'ldr',
          name: `LDR Light ${count}`,
          pin: 'A0',
          lux: 300
        }
        break
      case 'dht':
        newComp = {
          id: `dht_${Date.now()}`,
          type: 'dht',
          name: `DHT11 Sensor ${count}`,
          pin: '4',
          model: 'DHT11',
          temperatureC: 24,
          humidityPercent: 50
        }
        break
      case 'servo':
        newComp = {
          id: `servo_${Date.now()}`,
          type: 'servo',
          name: `Servo ${count}`,
          pin: '9',
          currentAngle: 90
        }
        break
      case 'relay':
        newComp = {
          id: `relay_${Date.now()}`,
          type: 'relay',
          name: `Relay ${count}`,
          pin: '7',
          activeLow: false
        }
        break
      case 'rgb_led':
        newComp = {
          id: `rgb_${Date.now()}`,
          type: 'rgb_led',
          name: `RGB LED ${count}`,
          redPin: '9',
          greenPin: '10',
          bluePin: '11',
          commonAnode: false
        }
        break
      case 'buzzer':
        newComp = {
          id: `bz_${Date.now()}`,
          type: 'buzzer',
          name: `Buzzer ${count}`,
          pin: '8',
          mode: 'passive',
          frequencyHz: 2000
        }
        break
      case 'dc_motor':
        newComp = {
          id: `dcm_${Date.now()}`,
          type: 'dc_motor',
          name: `DC Motor ${count}`,
          enablePin: '6',
          in1Pin: '7',
          in2Pin: '8',
          speed: 0,
          direction: 'stopped'
        }
        break
      case 'resistor':
        newComp = {
          id: `res_${Date.now()}`,
          type: 'resistor',
          name: `Resistor ${count}`,
          resistanceOhms: 220
        }
        break
    }

    const updated = [...components, newComp]
    setComponents(updated)
    engine.components.addComponent(newComp)
    setPins(engine.board.getAllPins())

    const diags = engine.components.validateComponentPins()
    if (diags.length > 0) {
      setDiagnostics((prev) => [...prev, ...diags])
    }

    onCircuitConfigChange?.({
      boardId,
      components: updated,
      wires,
      viewMode
    })
  }

  const handleUpdateComponent = (updatedComp: VirtualComponentConfig): void => {
    const updated = components.map((c) => (c.id === updatedComp.id ? updatedComp : c))
    setComponents(updated)
    engine.components.addComponent(updatedComp)
    setPins(engine.board.getAllPins())

    const diags = engine.components.validateComponentPins()
    if (diags.length > 0) {
      setDiagnostics((prev) => [...prev, ...diags])
    }

    onCircuitConfigChange?.({
      boardId,
      components: updated,
      wires,
      viewMode
    })
  }

  const handleRemoveComponent = (id: string): void => {
    const updated = components.filter((c) => c.id !== id)
    setComponents(updated)
    engine.components.removeComponent(id)
    setPins(engine.board.getAllPins())

    const diags = engine.components.validateComponentPins()
    if (diags.length > 0) {
      setDiagnostics((prev) => [...prev, ...diags])
    }

    onCircuitConfigChange?.({
      boardId,
      components: updated,
      wires,
      viewMode
    })
  }

  const handleLoadDemo = (demo: SimulationDemoProject): void => {
    engine.stop()
    if (onLoadWorkspaceState && demo.workspace) {
      onLoadWorkspaceState(demo.workspace)
    }

    setComponents([...demo.circuitConfig.components])
    engine.loadCircuitConfig(demo.circuitConfig)
    setPins(engine.board.getAllPins())
    setSerialEntries([])
    setDiagnostics([])

    const prog = engine.loadProgram(demo.workspace, demo.boardId)
    setDiagnostics([...prog.diagnostics])

    onCircuitConfigChange?.({
      boardId: demo.boardId,
      components: demo.circuitConfig.components,
      wires: demo.circuitConfig.wires ?? wires,
      viewMode
    })
  }

  const handleCircuitAnalysis = useCallback(
    (issues: CircuitValidationIssue[], mna: MnaSolveResult): void => {
      setCircuitIssues(issues)
      setMnaResult(mna)
    },
    []
  )

  // Check active Blockly blocks for UART / PWM usage to inform circuit checks
  const compiledProg = engine.getProgram()
  const hasSerialPrint = Boolean(
    compiledProg &&
      [...compiledProg.setup, ...compiledProg.loop].some((ins) => ins.op === 'SERIAL_PRINT')
  )
  const pwmActivePins = compiledProg
    ? Array.from(
        new Set(
          [...compiledProg.setup, ...compiledProg.loop]
            .filter((ins) => ins.op === 'ANALOG_WRITE')
            .map((ins) => (ins as { pin: string }).pin)
        )
      )
    : []

  const totalDiagCount = diagnostics.length + circuitIssues.length

  const isWorkspaceEmpty = blockCount === 0

  return (
    <div className="sim-workspace-root">
      {/* Simulation Execution Toolbar */}
      <SimulationToolbar
        status={status}
        virtualTimeFormatted={virtualTime}
        speedMultiplier={speedMultiplier}
        onStart={handleStart}
        onPause={handlePause}
        onResume={handleResume}
        onStep={handleStep}
        onReset={handleReset}
        onStop={handleStop}
        onSpeedChange={handleSpeedChange}
        onLoadDemo={handleLoadDemo}
        onAddComponentClick={() => setIsAddModalOpen(true)}
        isWorkspaceEmpty={isWorkspaceEmpty}
      />

      {/* Main Simulation Viewport: Dual Column Layout */}
      <div className="sim-main-viewport">
        {/* Left Column: Interactive Circuit Canvas or Component Workbench */}
        <section className="sim-left-pane">
          <div className="sim-view-mode-tabs">
            <button
              type="button"
              className={`sim-view-tab-btn ${viewMode === 'circuit' ? 'active' : ''}`}
              onClick={() => {
                setViewMode('circuit')
                onCircuitConfigChange?.({
                  boardId,
                  components,
                  wires,
                  viewMode: 'circuit'
                })
              }}
              title="Interactive 2D breadboard and Arduino wiring canvas"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="2" y="2" width="20" height="8" rx="2" />
                <rect x="2" y="14" width="20" height="8" rx="2" />
                <line x1="6" y1="6" x2="6.01" y2="6" />
                <line x1="6" y1="18" x2="6.01" y2="18" />
              </svg>
              <span>Circuit Breadboard</span>
            </button>
            <button
              type="button"
              className={`sim-view-tab-btn ${viewMode === 'workbench' ? 'active' : ''}`}
              onClick={() => {
                setViewMode('workbench')
                onCircuitConfigChange?.({
                  boardId,
                  components,
                  wires,
                  viewMode: 'workbench'
                })
              }}
              title="Slot-based interactive hardware component cards"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="3" width="7" height="7" rx="1" />
                <rect x="14" y="3" width="7" height="7" rx="1" />
                <rect x="14" y="14" width="7" height="7" rx="1" />
                <rect x="3" y="14" width="7" height="7" rx="1" />
              </svg>
              <span>Component Cards</span>
            </button>
          </div>

          {viewMode === 'circuit' ? (
            <CircuitWorkspace
              engine={engine}
              components={components}
              pins={pins}
              wires={wires}
              hasSerialPrint={hasSerialPrint}
              pwmActivePins={pwmActivePins}
              selectedComponentId={selectedComponentId}
              onSelectComponent={setSelectedComponentId}
              onUpdateComponent={handleUpdateComponent}
              onRemoveComponent={handleRemoveComponent}
              onAddComponent={handleAddComponent}
              onWiresChange={(updatedWires) => {
                setWires(updatedWires)
                onCircuitConfigChange?.({
                  boardId,
                  components,
                  wires: updatedWires,
                  viewMode
                })
              }}
              onCircuitAnalysis={handleCircuitAnalysis}
              onOpenDiagnosticsTab={() => setActiveInspectorTab('diag')}
              setIsAddModalOpen={setIsAddModalOpen}
            />
          ) : (
            <ComponentWorkbench
              engine={engine}
              components={components}
              onUpdateComponent={handleUpdateComponent}
              onRemoveComponent={handleRemoveComponent}
              onAddComponent={handleAddComponent}
              isAddModalOpen={isAddModalOpen}
              setIsAddModalOpen={setIsAddModalOpen}
              hideModal={true}
            />
          )}
        </section>

        {/* Right Column: Tabbed Inspector (GPIO, Serial Monitor, Diagnostics) */}
        <section className="sim-right-pane">
          {/* Tab Switcher */}
          <div className="sim-inspector-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeInspectorTab === 'gpio'}
              className={`sim-tab-btn ${activeInspectorTab === 'gpio' ? 'active' : ''}`}
              onClick={() => setActiveInspectorTab('gpio')}
            >
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <rect x="2" y="2" width="20" height="20" rx="3" />
                <path d="M7 2v4M12 2v4M17 2v4M7 18v4M12 18v4M17 18v4M2 7h4M2 12h4M2 17h4M18 7h4M18 12h4M18 17h4" />
              </svg>
              <span>GPIO Registers</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeInspectorTab === 'serial'}
              className={`sim-tab-btn ${activeInspectorTab === 'serial' ? 'active' : ''}`}
              onClick={() => setActiveInspectorTab('serial')}
            >
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <polyline points="4 17 10 11 4 5" />
                <line x1="12" y1="19" x2="20" y2="19" />
              </svg>
              <span>Serial Monitor</span>
              {serialEntries.length > 0 && (
                <span className="sim-tab-badge">{serialEntries.length}</span>
              )}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeInspectorTab === 'diag'}
              className={`sim-tab-btn ${activeInspectorTab === 'diag' ? 'active' : ''}`}
              onClick={() => setActiveInspectorTab('diag')}
            >
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                <line x1="12" y1="9" x2="12" y2="13" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
              <span>Diagnostics</span>
              {totalDiagCount > 0 && <span className="sim-tab-badge">{totalDiagCount}</span>}
            </button>
          </div>

          {/* Tab Content Panes */}
          <div className="sim-tab-content">
            {activeInspectorTab === 'gpio' && <GpioInspector board={engine.board} pins={pins} />}
            {activeInspectorTab === 'serial' && (
              <VirtualSerialMonitor
                serial={engine.serial}
                entries={serialEntries}
                onClear={() => {
                  engine.serial.clear()
                  setSerialEntries([])
                }}
              />
            )}
            {activeInspectorTab === 'diag' && (
              <SimulationDiagnostics
                diagnostics={diagnostics}
                circuitIssues={circuitIssues}
                mnaResult={mnaResult}
                onClear={() => setDiagnostics([])}
                onSelectComponent={(compId) => {
                  setSelectedComponentId(compId)
                  setViewMode('circuit')
                }}
              />
            )}
          </div>
        </section>
      </div>

      {/* Shared Add Component Modal across Circuit Breadboard & Component Cards */}
      {isAddModalOpen && (
        <AddComponentModal
          onAddComponent={handleAddComponent}
          onClose={() => setIsAddModalOpen(false)}
        />
      )}
    </div>
  )
}

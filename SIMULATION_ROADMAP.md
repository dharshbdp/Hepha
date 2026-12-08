# Hepha — Simulation Subsystem Roadmap

> **Status:** Active Evolution Roadmap  
> **Scope:** Independent simulation milestones (v0.1 to v1.0) advancing Hepha's virtual hardware, circuit modeling, and simulation engine.

---

## 1. Vision & Architecture

Hepha's simulation engine allows developers, educators, and makers to design, test, and debug embedded IoT logic entirely in software before touching physical hardware.

The simulation subsystem evolves along two architectural axes:
1. **From Component Workbench to True Circuit Workspace**: Transitioning from slot-based component cards to an interactive 2D breadboard circuit builder with a genuine underlying electrical netlist and connectivity model.
2. **From Interpreted Visual Logic to Native Firmware Execution**: Progressing from interpreting Blockly instructions in an event-driven virtual runtime to compiling C++ sketches and executing binary firmware inside cycle-accurate microcontroller simulators.

```text
┌────────────────────────────────────────────────────────────────────────┐
│                        HEPHA SIMULATION SUBSYSTEM                      │
├────────────────────────────────────────────────────────────────────────┤
│  [UI Layer]                                                            │
│  Interactive Breadboard Canvas • Component Palette • Wiring Inspector  │
│  GPIO Register Monitor • Oscilloscope / Serial Stream • Event Timeline │
├────────────────────────────────────────────────────────────────────────┤
│  [Circuit Intelligence Layer]                                          │
│  Netlist Solver • Short-Circuit Guard • Floating Pin & Polarity Checks │
│  Missing Resistor Warnings • Voltage Domain Compatibility Validation   │
├────────────────────────────────────────────────────────────────────────┤
│  [Simulation Engine Layer]                                             │
│  ┌──────────────────────────────────┬────────────────────────────────┐ │
│  │ Tier 1: Virtual Runtime (v0.1-v0.8) │ Tier 2: Firmware Engine (v0.9+)│ │
│  │ - Interpreted Blockly AST / IR   │ - Compiled C++ ELF/HEX Binary  │ │
│  │ - Virtual Board & GPIO Registers │ - Wokwi / AVR8js / Renode Core │ │
│  │ - Deterministic Virtual Clock    │ - Cycle-accurate peripherals   │ │
│  └──────────────────────────────────┴────────────────────────────────┘ │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Milestone Sequence

| Milestone | Deliverable | Status | Focus |
| :--- | :--- | :---: | :--- |
| **v0.1** | LED Simulation & Core Runtime | **Completed** | Virtual board, GPIO registers, run/pause/step controls, virtual LED |
| **v0.2** | Interactive Inputs & Stateful Hardware | **Completed** | Push buttons (pull-up/down), 10-bit ADC potentiometer, dynamic inspector |
| **v0.3** | Environmental & Complex Sensors | **Completed** | Ultrasonic (HC-SR04), PIR motion, DHT11/22, LDR light sensor |
| **v0.4** | Actuators, Sound & Color | **Completed** | Servo motor, DC motor, Piezo buzzer, RGB LED, Relay |
| **v0.5** | Virtual Breadboard & Circuit Wiring | **Completed** | 2D canvas, drag-and-drop, wiring netlist, auto-pin mapping |
| **v0.6** | Electrical Validation & Diagnostics | **Completed** | MNA DC solver, Resistor model, pin/rail shorts, voltage & polarity checks |
| **v0.7** | Protocols, Buses & Interrupts | **Next** | I2C, SPI, UART, PWM duty cycles, external and timer interrupts |
| **v0.8** | Event Timeline & Trace Debugging | Planned | Time-stamped GPIO change graph, sensor event stream, serial timeline |
| **v0.9** | Firmware-Level Execution Prototype | Planned | Research and integration of Wokwi/Renode for compiled Arduino C++ |
| **v1.0** | Mature Simulation Subsystem | Planned | Production-grade unified circuit solver, firmware engine, full exports |

---

## 3. Phase-Wise Details

### Phase 1: Interactive Components & Stateful Virtual Hardware (v0.1 – v0.4)

The foundation of the simulator. Rather than decorative animations, every component maintains genuine electrical and digital state that drives the simulation loop.

#### Implemented (v0.1 & v0.2)
- **Virtual Board & Clock**: Microsecond-resolution deterministic virtual clock, independent of host UI tick rate.
- **GPIO Register Inspector**: Real-time visualization of pin modes (`INPUT`, `OUTPUT`, `INPUT_PULLUP`, `ANALOG_INPUT`), digital states (`HIGH`/`LOW`), analog readings (`0–1023`), and computed voltages.
- **LED Component**: Stateful virtual LED with configurable pin and visual luminance.
- **Push Button**: Interactive momentary and latching push button supporting external pull-down (active-HIGH), external pull-up (active-LOW), and internal pull-up modes. Dynamically alters executing Blockly programs.
- **Potentiometer**: 10-bit analog potentiometer with responsive slider, 0–1023 ADC clamping, linear 5V ADC-to-voltage conversion, and direct feedback into simulated `analogRead()` instructions.

#### Implemented Sensors (v0.3)
- **Ultrasonic Sensor (HC-SR04)**:
  - Adjustable obstacle distance slider (2 cm to 400 cm).
  - Accurate trigger pulse timing and echo pulse duration calculation based on speed of sound ($t = d \times 58.2\,\mu\text{s}$).
  - Full execution support for `sensor_ultrasonic` Blockly blocks.
- **PIR Motion Sensor**:
  - Interactive motion toggle button with simulated trigger hold pulse timer (3s) and persistent hold lock.
  - Active-HIGH (5V) digital input signal driving assigned digital pins and `sensor_pir` blocks.
- **DHT11 / DHT22 Sensor**:
  - Dual sliders for temperature (-40°C to 80°C) and relative humidity (0% to 100% RH) with model selector (`DHT11` vs `DHT22`).
  - Metric reads for `TEMP_C`, `TEMP_F` ($F = (C \times 9/5) + 32$), and `HUMIDITY` through `sensor_dht` blocks.
- **LDR (Light Dependent Resistor)**:
  - Ambient lux slider (0 - 1000 Lux) with preset buttons (Dark, Room, Desk, Sun).
  - Physically modeled GL5528 photocell with 10k pull-down voltage divider formula feeding ADC (0-1023) and percentage (0-100%) to `sensor_light_ldr` blocks.

#### Implemented Actuators, Sound & Color (v0.4)
- **Servo Motor**:
  - Rotating servo horn dial (0° to 180°) dynamically responding to program execution and interactive slider.
  - Standard RC pulse duration modeling ($544\,\mu\text{s} \text{ at } 0^\circ \text{ to } 2400\,\mu\text{s} \text{ at } 180^\circ$) with preset buttons.
  - Executes `actuator_servo` and `SERVO_WRITE` instructions.
- **Relay Switch**:
  - Single-pole double-throw (SPDT) electromechanical relay with coil status indicator and animated contact schematic.
  - Configurable Active-HIGH vs Active-LOW logic levels with NO (normally open) and NC (normally closed) contact states.
  - Executes `actuator_relay` and `RELAY_WRITE` instructions.
- **RGB LED**:
  - Independent 3-channel PWM duty cycle color mixing (Red, Green, Blue pins) with live blended color swatch rendering.
  - Common Cathode vs Common Anode polarity inversion and `#RRGGBB` hex readout.
  - Executes `neopixel_set_color` and `NEOPIXEL_SET_COLOR` instructions.
- **Piezo Buzzer**:
  - Audio tone and variable frequency tracking ($20\text{--}20000\,\text{Hz}$) with animated sound wave visualizer.
  - Supports both passive buzzer frequency generation and active buzzer HIGH/LOW beeping.
  - Executes `TONE`, `NO_TONE`, and digital buzzer actuation.
- **DC Motor**:
  - Rotating rotor visualizer with variable RPM animation matching PWM speed ($0\text{--}255$ / percentage).
  - Dual-pin H-Bridge logic (`in1Pin`, `in2Pin`) supporting forward (CW), reverse (CCW), and stopped (brake) states.
  - Responds to `enablePin` PWM writes and direction pins.

---

### Phase 2: Virtual Circuit Builder & Breadboard Wiring (v0.5)

Evolve from a slot-based hardware workbench into an interactive schematic/breadboard canvas.

```text
       VIRTUAL CIRCUIT WORKSPACE

  ┌──────────────────────────────────────┐
  │                                      │
  │       ┌──────────────┐               │
  │       │  ARDUINO UNO │               │
  │       │              │               │
  │       │ D13      5V  ├──────┐        │
  │       │ GND          │      │        │
  │       └──────────────┘      │        │
  │                             │        │
  │                         ┌───┴───┐    │
  │                         │  LED  │    │
  │                         └───┬───┘    │
  │                             │        │
  │                          RESISTOR    │
  │                             │        │
  │                            GND       │
  │                                      │
  └──────────────────────────────────────┘
```

#### Implemented Key Capabilities (v0.5)
- **2D Visual Canvas & View Switcher**: Instant switching between "Circuit Breadboard" (interactive wiring canvas) and "Component Cards" (workbench view) in `SimulationWorkspace`.
- **Arduino Uno R3 Vector Model**: Accurate board vector graphics with interactive pin sockets (D0–D13, Power 5V/3.3V/GND, Analog A0–A5), built-in D13 LED (L), and power indicators.
- **Half-Size 400-Point Breadboard**: Dual power rails (+ / -), 30 terminal rows (a-e and f-j separated by center trough), and dynamic internal metal strip continuity illumination on hover.
- **Interactive Jumper Wires**: Click-to-route natural cubic Bezier jumper wires with wire color palette (Red 5V, Black GND, Blue, Yellow, Green, Orange 3.3V, Purple, White) and real-time cursor drafting.
- **Underlying Netlist Model (`CircuitNetlistEngine`)**: Electrical node graph tracking pin interconnections, component terminals, internal breadboard buses, and voltage rails.
- **Automatic Pin Synchronization**: Jumper wires automatically deduce and update MCU pin mappings for LEDs, buttons, potentiometers, ultrasonic sensors, servos, relays, RGB LEDs, buzzers, and DC motors.
- **Real-Time Active Signal Animation**: Wires and terminal sockets carrying active HIGH or PWM voltage glow and animate a moving energy pulse during simulation runtime.
- **Circuit Safety Auditing**: Detects direct 5V-to-GND fatal short circuits, LED missing series resistors, and reverse polarity.

---

### Phase 3: Circuit Intelligence & Electrical Validation (v0.6)

Hepha should understand and audit the circuit, not merely render it visually.

#### Implemented Circuit Intelligence & Diagnostics (v0.6)
- **Modified Nodal Analysis (MNA) DC Solver (`circuitSolver.ts`)**: Real nodal conductance & voltage-source incidence matrix solver (`solveCircuitMna`) with partial-pivoted Gaussian elimination, iterative piecewise-linear LED diode convergence, SPICE $G_{min}$ shunts, and floating subgraph detection. See [CIRCUIT_SOLVER_EVALUATION.md](docs/CIRCUIT_SOLVER_EVALUATION.md).
- **Resistor Component & 4-Band Color Encoding**: Placeable axial Resistor (`VirtualResistorConfig`) on breadboard/workbench with live EIA 4-band color rings and configurable values (`220 Ω`, `330 Ω`, `1 kΩ`, `4.7 kΩ`, `10 kΩ`).
- **Multi-Board Profiles (`VirtualBoard`)**: Dynamic pin capabilities, reference voltage (`5.0V` vs `3.3V`), 10/12-bit ADC scaling, and ESP32 input-only pin (`GPIO 34–39`) enforcement for Arduino Uno R3, ESP32 DevKit, and Raspberry Pi Pico.
- **Pin Collisions & Resource Conflicts**: Detects shorted GPIO nets, multiple sensor output drivers, digital-only pins wired to analog sensors, input-only pins wired to outputs, and Uno Timer1 (Servo vs D9/D10) / Timer2 (Buzzer vs D3/D11) / UART (D0/D1) conflicts.
- **Short-Circuit Detection**: Catches `5V`/`3.3V` to `GND`, `5V`-to-`3.3V`, breadboard `+`/`-` bus shorts, active `OUTPUT` pin shorts, and pressed pull-less button shorts.
- **Missing Ground & Floating Nodes**: Flags ungrounded peripherals, unpowered/ungrounded breadboard rails, and isolated subcircuits with no DC path to ground.
- **Current & Resistor Safeguards**: Traces passive resistor paths and solved MNA forward currents to detect bare LEDs/RGB LEDs without series current-limiting resistors.
- **Polarity & Voltage Domain Validation**: Detects LED/Buzzer/RGB/Module reverse polarity, `5V` overvoltage into `3.3V` GPIOs (including HC-SR04 5V Echo warnings), `3.3V` undervoltage on 5V coils/servos, and GPIO high-current overdraw.
- **Interactive Audit & Diagnostics UI**: Real-time Canvas Audit pill, MNA telemetry tooltip voltages, Selected Component quick inspector, and categorized Fix suggestions in `SimulationDiagnostics`.

---

### Phase 4: Advanced Protocols, Bus Simulation & Observability (v0.7 – v0.8)

#### Bus & Communication Simulation (v0.7)
- **I2C Protocol Simulation**: 7-bit addressing, master-slave acknowledge bits, multi-byte register read/write sequences for OLED displays (SSD1306) and sensors (BME280).
- **SPI Simulation**: High-speed synchronous peripheral interface with MOSI, MISO, SCK, and CS line handling.
- **UART / Multiple Serials**: SoftwareSerial and secondary hardware UART channels simulating bidirectional data streams.
- **Interrupts**: Edge-triggered external interrupts (`attachInterrupt` on RISING/FALLING/CHANGE) and timer interrupt callbacks.
- **Hardware PWM Timers**: Cycle-accurate frequency and duty-cycle generation for motor controllers and audio.

#### Event Timeline & Observability (v0.8)
- **Timeline Strip**: Interactive multi-track timeline recording digital transitions, analog curves, serial messages, and block execution events.
- **State Scrubbing**: Step backwards and forwards through virtual time to diagnose transient glitches.
- **Execution Breakpoints**: Pause simulation upon specific pin state changes or serial print conditions.

---

### Phase 5: Firmware-Level Simulation (v0.9 – v1.0)

Bridging visual logic with real compiled firmware execution.

#### Two-Tier Execution Model
1. **Tier 1 (Blockly Interpretation)**: Instant, zero-compile execution for rapid iterative visual learning.
2. **Tier 2 (Binary Firmware Emulation)**:
   - Generate standard Arduino C++ code from Blockly or code editor.
   - Invoke `arduino-cli` to compile into an AVR / Xtensa / ARM ELF/HEX binary.
   - Launch binary inside an embedded emulator (evaluating **Wokwi Elements / AVR8js**, **Renode**, or **Simavr**).
   - Bridge emulator GPIO, UART, and timer events directly to Hepha's virtual breadboard and circuit components.

#### Research & Decision Gates
- Evaluate licensing and bundle footprint of candidate engines:
  - **AVR8js**: Fast, lightweight JavaScript AVR emulator ideal for Arduino Uno/Nano.
  - **Wokwi Custom Chip / Engine API**: Feature-rich, supports ESP32, RP2040, and AVR.
  - **Renode**: Industrial multi-architecture simulator with deep hardware bus fidelity.
- Benchmark startup latency, memory overhead, and communication bandwidth between Electron Main and the simulator process.

---

## 4. Design & Engineering Principles

1. **Strict Monochromatic Aesthetic**: Maintain Hepha's cohesive slate/zinc monochromatic visual style. Interactive inputs and wires use subtle, high-contrast indicators without gaudy multi-color clutter.
2. **Sandboxed Execution**: Virtual hardware and simulation state run in an isolated execution sandbox, completely separated from physical COM port handlers and real flashing toolchains.
3. **No Decorative Placeholders**: Every UI element must be backed by true simulation logic or electrical rules. If a component is displayed, its state must affect or be affected by program execution.
4. **Deterministic & Testable**: Simulation behavior must be 100% reproducible across test runs, independent of operating system or host CPU performance.


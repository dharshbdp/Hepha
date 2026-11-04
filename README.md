# Hepha

> **A visual IoT development environment that translates visual logic blocks into compiled embedded hardware firmware through AI-assisted programming.**

---

## Overview

Hepha (derived from *Hephaestus*, the Greek mythological god of divine blacksmithing, artisans, and mechanical invention) is a desktop application designed to make microcontroller and IoT development accessible, visual, and reliable. By bridging visual block programming with real-world embedded hardware and AI guidance, Hepha enables learners, hobbyists, and developers to build embedded systems without getting blocked by toolchain configuration or boilerplate syntax errors.

---

## Milestone v1.0 — Production Release (Completed)

All roadmap milestones (**v0.1**, **v0.2**, **v0.3**, **v0.4**, **v0.5**, **v0.6**, **v0.7**, and **v1.0**) are complete:

- [x] **v0.1: Hardware Link & Serial Core**:
  - Electron 39 + React 19 + TypeScript + Vite desktop app running on Windows.
  - Auto-detection and listing of connected COM ports (Arduino Uno/Nano, ESP32, Raspberry Pi Pico).
  - Robust serial connection manager (`9600` to `230400` baud) with connection lifecycle states.
  - Live auto-scrolling Serial Monitor console with line ending selectors and timestamping.
- [x] **v0.2: Visual Logic & Block Canvas**:
  - Google Blockly integration using the modern Zelos renderer with a monochromatic engineering theme.
  - Microcontroller block taxonomy: GPIO (Digital, Analog, PWM), Timing (`delay`, `millis`), Actuators (Servo, Relay), Displays (WS2812B NeoPixel), and Sensors (HC-SR04, DHT11/22, LDR, PIR, MQ-2).
  - Dual-pane real-time code generators producing compilable **Arduino C++** and **MicroPython**.
- [x] **v0.3: Embedded Compilation & One-Click Flashing**:
  - Headless `arduino-cli` embedded toolchain integration with core indexer (`arduino:avr`, `esp32:esp32`, `rp2040:rp2040`).
  - One-click compile and flash pipeline with temporary sketch cache and automatic port unlocking.
  - Human-friendly compiler error translator for cryptic `gcc` and `avrdude` messages.
- [x] **v0.4: Live Telemetry Dashboard & Project Storage**:
  - Multi-format serial telemetry parser (JSON, Key-Value, and CSV).
  - Real-time HTML5 Canvas oscilloscope with auto-scaling Y-axis, channel filter chips, and metric cards (Latest, Min, Avg, Max).
  - Native `.hepha` project file format (with backward-compatible support for `.circuitforge` files) with save, open, dirty state tracking, and keyboard shortcuts (`Ctrl+S`, `Ctrl+O`, `Ctrl+N`).
  - Built-in Starter Project Library with 5 one-click loadable templates (Blink & Fade, Obstacle Avoidance, Weather Station, RGB Mood Lamp, Gas & Smoke Detector).
- [x] **v0.5: Code-to-Blocks Bidirectional Sync**:
  - Interactive & editable code editor with line numbers gutter, scroll sync, and tab indentation.
  - Deterministic AST reverse transpiler converting Arduino C++ back into visual Blockly blocks.
  - Zero-loss `raw_cpp_code` fallback block preserving custom or unmapped C++ statements.
  - Setup boilerplate filtering for automatic actuator and serial initialization.
  - "Update Blocks from Code" action button, sync status badge (`In Sync` / `Modified`), and `Ctrl+Shift+B` shortcut.
- [x] **v0.6: AI Hardware Copilot and Assistant**:
  - **Context-Aware Circuit Explainer**: Plain-English program flow and step-by-step breadboard wiring generation.
  - **Natural Language to Block Synthesis**: Prompt-to-Blocks modal turning natural language descriptions directly into connected Blockly workspaces.
  - **Circuit and Pin Conflict Diagnostics**: Static rules engine detecting pin reuse, Serial UART collisions, PWM conflicts, ESP32 input-only violations, and voltage domain hazards.
  - **Real-Time Visual Feedback & Upload Guard**: Direct Blockly warning badges, Action Ribbon diagnostics badge (`PINS VALID` / `WARNINGS` / `PIN CONFLICTS`), and pre-flight upload guard preventing dangerous flashing.
- [x] **v0.7: AI-Powered Code-to-Blocks Transpiler**:
  - **LLM-Assisted Reverse Transpiler**: Converts complex, multi-function, multi-library Arduino sketches into clean visual blocks.
  - **Deep Symbol & Constant Mapping**: Extracts hardware pins from `#define` macros and global constants.
  - **Side-by-Side Review Diff**: Visual split review modal showing C++ sketch, mapped hardware chips, block fidelity score, and diff preview before applying.
  - **Dual Placement Options**: "Replace Active Canvas" or "Append Below Existing" with automatic baud rate synchronization.
  - **Deterministic Offline Fallback**: Guaranteed offline AST conversion when offline or without an API key.
- [x] **v1.0: Production Packaging and Standalone Distribution**:
  - **Multi-Platform Bundles**: Windows NSIS setup installer and standalone Portable `.exe`, macOS DMG and ZIP, Linux AppImage and DEB.
  - **Automated CI/CD Release Pipeline**: GitHub Actions workflow triggered on version tags building and publishing cross-platform release artifacts automatically.
  - **Offline-First Architecture**: 100% bundled offline Blockly libraries, starter projects, and embedded toolchain fallback without external CDN dependencies.

For the complete multi-phase architecture and development log, refer to [ROADMAP.md](./ROADMAP.md). For the simulation engine roadmap and virtual hardware milestones, refer to [SIMULATION_ROADMAP.md](./SIMULATION_ROADMAP.md).

---

## Roadmap Overview

- **v0.1**: Hardware Link and Serial Core (Completed)
- **v0.2**: Visual Logic and Block Canvas (Completed)
- **v0.3**: Embedded Compilation and One-Click Flashing (Completed)
- **v0.4**: Live Telemetry Dashboard and Project Storage (Completed)
- **v0.5**: Code-to-Blocks Bidirectional Sync (Completed)
- **v0.6**: AI Hardware Copilot and Assistant (Completed)
- **v0.7**: AI-Powered Code-to-Blocks Transpiler (Completed)
- **v1.0**: Production Packaging and Polished Release (Completed)

See [ROADMAP.md](./ROADMAP.md) for detailed tasks and architecture breakdown.

---

## Simulation Subsystem Roadmap (Active)

- **v0.1**: LED Simulation & Core Runtime (Completed)
- **v0.2**: Interactive Inputs & Stateful Virtual Hardware (Completed)
- **v0.3**: Environmental & Complex Sensors (Completed)
- **v0.4**: Actuators, Sound & Color (Next)
- **v0.5**: Virtual Breadboard & Circuit Wiring (Planned)
- **v0.6**: Electrical Validation & Circuit Diagnostics (Planned)
- **v0.7**: Protocols, Buses & Interrupts (Planned)
- **v0.8**: Event Timeline & Trace Debugging (Planned)
- **v0.9**: Firmware-Level Execution Prototype (Planned)
- **v1.0**: Mature Simulation Subsystem (Planned)

See [SIMULATION_ROADMAP.md](./SIMULATION_ROADMAP.md) for detailed phases, component models, and virtual execution tiers.

---

## Repository Structure

```text
Hepha/
├── app/                        # Electron desktop application
│   ├── src/
│   │   ├── main/               # Electron Main Process (OS, serial & hardware I/O)
│   │   ├── preload/            # Context isolation bridge (IPC safe APIs)
│   │   ├── renderer/           # React + TypeScript frontend UI
│   │   ├── core/               # Blockly definitions, generators & validators
│   │   ├── hardware/           # Board definitions & pin mappings
│   │   └── shared/             # Shared IPC types and contracts
│   ├── electron.vite.config.ts # Vite configuration for main/preload/renderer
│   ├── package.json            # Desktop app dependencies and scripts
│   └── tsconfig.json           # TypeScript configuration
├── ROADMAP.md                  # Project roadmap and architecture phases
├── README.md                   # Project overview and quickstart guide
└── LICENSE                     # MIT License
```

---

## Getting Started (Windows Development)

### Prerequisites
- **Node.js**: LTS version recommended (v24 or v22).
- **Windows PowerShell**

> **Note for Windows PowerShell Users**:
> If PowerShell script execution policy restricts running `npm.ps1`, invoke npm via `npm.cmd`.

### Running the App Locally

1. **Navigate to the app directory**:
   ```powershell
   cd Z:\Hepha\app
   ```

2. **Install dependencies**:
   ```powershell
   npm.cmd install
   ```

3. **Start the development server with live reload**:
   ```powershell
   npm.cmd run dev
   ```

4. **Build production bundles**:
   ```powershell
   npm.cmd run build
   ```

5. **Package standalone desktop distributions**:
   ```powershell
   # Windows NSIS installer & Portable .exe
   npm.cmd run build:win

   # Portable standalone executable only
   npm.cmd run build:portable

   # Unpacked application directory (for inspection & local execution)
   npm.cmd run build:unpack

   # macOS (DMG & ZIP)
   npm.cmd run build:mac

   # Linux (AppImage & DEB)
   npm.cmd run build:linux
   ```

---

## License

Hepha is licensed under the
**Hepha Non-Commercial Source-Available License, Version 1.0**.

The source code is available for personal, educational, academic,
research, experimentation, and other permitted non-commercial use.

Commercial use requires prior written permission from the copyright
holder.

See the [LICENSE](LICENSE) file for the complete license terms.

# Circuit Solver Architecture Evaluation (v0.6)

> **Purpose:** Technical evaluation of circuit simulation solver candidates for Phase 3 Circuit Intelligence, balancing electrical fidelity, Electron desktop bundling reliability, latency, and determinism.

---

## 1. Candidate Engines Evaluated

| Engine / Approach | Mechanism | Pros | Cons / Risks in Electron |
| :--- | :--- | :--- | :--- |
| **TypeScript MNA DC Solver (`circuitSolver.ts`)** | Modified Nodal Analysis ($Ax=z$) with Gaussian partial pivoting, SPICE-style $G_{min}$ shunts, and iterative piecewise-linear diode convergence | Zero native/WASM dependencies; deterministic sub-millisecond solves ($< 0.2\,\text{ms}$ per UI frame); tight bidirectional coupling with `VirtualBoard` GPIO modes (`OUTPUT` 25$\Omega$, `INPUT_PULLUP` 35k$\Omega$, `INPUT` High-Z) and Blockly IR | DC steady-state and piecewise-linear loads; reactive AC/LC transient waveforms deferred to Phase 4 / SPICE integration |
| **`ngspice` / `ngspice-wasm`** | Full Berkeley SPICE 3f5 compiled to WebAssembly | Complete nonlinear transistor (BJT/MOSFET), capacitor, inductor transient fidelity | Multi-megabyte WASM binary, asynchronous Emscripten FS/worker marshaling overhead, complex build/preload constraints across Windows/macOS/Linux Electron targets |
| **`lcapy` (Python Symbolic)** | SymPy-based symbolic netlist Laplace/nodal solver | Exact symbolic transfer functions | Requires Python runtime subprocess + heavy SymPy bundle; unsuitable for real-time interactive Electron drag-and-drop |
| **Falstad-style Java/JS Stamp Loop** | Per-timestep trapezoidal MNA integration | Interactive reactive RC/RL transients | Fixed timestep matrix factorizations every ms; best deferred to Phase 4/5 when hardware timers/interrupts/reactive loads require transient stepping |

---

## 2. Selected Decision for v0.6

Hepha implements a **deterministic Modified Nodal Analysis (MNA) DC solver** directly in TypeScript ([circuitSolver.ts](../app/src/simulator/circuitSolver.ts)) integrated tightly with `CircuitNetlistEngine`:

1. **Supernode Contraction**: Zero-ohm breadboard spring clips, power buses, and jumper wires contract into unified electrical supernodes via BFS.
2. **True Nodal Matrix Solution**: Conductance ($G$) and voltage-source incidence ($B, C, D$) stamps solve nodal voltages ($V_i$) and branch currents ($I_b$) simultaneously via partial-pivoted Gaussian elimination.
3. **Non-Singular Short-Circuit Modeling**: Voltage rails include realistic low internal ESR ($0.05\,\Omega$) and MCU outputs include CMOS driver impedance ($\approx 25\,\Omega$), enabling exact current calculation during dead shorts ($> 2.0\,\text{A}$) and GPIO pin contention without matrix singularities.
4. **Iterative Piecewise-Linear LEDs**: Converges diode forward bias ($V_f \approx 2.0\text{--}3.0\,\text{V}$, $R_d = 15\,\Omega$) vs reverse cutoff ($10\,\text{M}\Omega$) within $\le 12$ iterations to compute true LED currents (identifying missing series resistors quantitatively when $I_F > 25\,\text{mA}$).
5. **Topological Isolation Detection**: Reachability traversal identifies isolated floating subgraphs lacking a DC path to system GND before matrix stamping.

When **Phase 4–5 (`v0.7`–`v0.9`)** introduces transient RC timing, op-amps, transistors, and binary firmware execution, MNA matrices naturally extend to trapezoidal transient stepping or delegate netlists into a worker-isolated `ngspice-wasm` / AVR emulator backend without changing the `CircuitNetlistEngine` interface.

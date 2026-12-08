/**
 * SimulationDiagnostics — Circuit Intelligence & Runtime Diagnostics Panel
 * Section 9 + Phase 3 (v0.6) Electrical Validation & Circuit Diagnostics:
 * Displays live netlist/MNA electrical validation issues (short circuits, pin conflicts,
 * missing ground, voltage domain mismatches, polarity errors, missing resistors,
 * unsupported combinations, unconnected pins) alongside runtime execution diagnostics.
 */

import React from 'react'
import type {
  SimulationDiagnostic,
  CircuitValidationIssue,
  MnaSolveResult,
  CircuitIssueCategory
} from '@simulator'

interface SimulationDiagnosticsProps {
  diagnostics: readonly SimulationDiagnostic[]
  circuitIssues?: readonly CircuitValidationIssue[]
  mnaResult?: MnaSolveResult | null
  onClear: () => void
  onSelectComponent?: (componentId: string) => void
}

const CATEGORY_LABELS: Record<CircuitIssueCategory, string> = {
  short_circuit: 'SHORT CIRCUIT',
  pin_conflict: 'PIN CONFLICT',
  missing_ground: 'MISSING GROUND',
  voltage_mismatch: 'VOLTAGE DOMAIN',
  reverse_polarity: 'POLARITY',
  missing_resistor: 'MISSING RESISTOR',
  unsupported_combination: 'COMPATIBILITY',
  unconnected_pin: 'UNCONNECTED PIN',
  floating_node: 'FLOATING NODE',
  overcurrent: 'OVERCURRENT'
}

export const SimulationDiagnostics: React.FC<SimulationDiagnosticsProps> = ({
  diagnostics,
  circuitIssues = [],
  mnaResult,
  onClear,
  onSelectComponent
}) => {
  const errorCount =
    diagnostics.filter((d) => d.severity === 'error').length +
    circuitIssues.filter((c) => c.severity === 'error').length
  const warningCount =
    diagnostics.filter((d) => d.severity === 'warning').length +
    circuitIssues.filter((c) => c.severity === 'warning').length

  const totalCount = diagnostics.length + circuitIssues.length

  return (
    <div className="sim-diagnostics-panel">
      <div className="sim-diag-header">
        <div className="sim-diag-title-group">
          <span className="sim-pane-title">CIRCUIT &amp; RUNTIME DIAGNOSTICS</span>
          <div className="sim-diag-counts">
            <span className={`sim-diag-badge ${errorCount > 0 ? 'badge-error' : 'badge-zero'}`}>
              {errorCount} ERRORS
            </span>
            <span className={`sim-diag-badge ${warningCount > 0 ? 'badge-warning' : 'badge-zero'}`}>
              {warningCount} WARNINGS
            </span>
          </div>
        </div>

        <button
          type="button"
          className="sim-btn-xs"
          onClick={onClear}
          disabled={diagnostics.length === 0}
          title="Clear runtime diagnostics list (circuit issues auto-clear when fixed)"
        >
          Clear Logs
        </button>
      </div>

      {/* MNA DC Solver Telemetry Summary Strip */}
      {mnaResult && (
        <div className="sim-mna-summary-bar">
          <span className={`sim-mna-status ${mnaResult.converged ? 'ok' : 'warn'}`}>
            {mnaResult.converged ? '● MNA Solver Converged' : '○ MNA Solver Partial'}
          </span>
          <span className="sim-mna-meta">
            {mnaResult.nodes.length} nodes • {mnaResult.componentCurrents.size} active loads
            {mnaResult.floatingTerminals.size > 0
              ? ` • ${mnaResult.floatingTerminals.size} floating terminals`
              : ''}
          </span>
        </div>
      )}

      <div className="sim-diag-list">
        {totalCount === 0 ? (
          <div className="sim-diag-empty">
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <polyline points="20 6 9 17 4 12" />
            </svg>
            <span>
              No circuit faults, pin conflicts, or electrical warnings detected. Circuit verified.
            </span>
          </div>
        ) : (
          <>
            {/* Live Circuit Intelligence Audit Results */}
            {circuitIssues.map((issue) => (
              <div
                key={issue.id}
                className={`sim-diag-item item-${issue.severity} ${issue.componentId ? 'clickable' : ''}`}
                onClick={() => issue.componentId && onSelectComponent?.(issue.componentId)}
              >
                <div className="sim-diag-icon">
                  {issue.severity === 'error' ? '✕' : issue.severity === 'warning' ? '⚠' : 'ℹ'}
                </div>
                <div className="sim-diag-content">
                  <div className="sim-diag-title-row">
                    <span className={`sim-category-tag cat-${issue.category}`}>
                      {CATEGORY_LABELS[issue.category] || issue.category.toUpperCase()}
                    </span>
                    <strong className="sim-diag-title">{issue.title}</strong>
                  </div>
                  <div className="sim-diag-msg">{issue.message}</div>
                  {issue.suggestedFix && (
                    <div className="sim-diag-fix">
                      <strong>Fix:</strong> {issue.suggestedFix}
                    </div>
                  )}
                  {(issue.pins?.length || issue.componentId) && (
                    <div className="sim-diag-meta">
                      {issue.pins?.map((p) => (
                        <span key={p} className="meta-tag">
                          Pin: {p}
                        </span>
                      ))}
                      {issue.componentId && (
                        <span className="meta-tag">Comp: {issue.componentId}</span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {/* Runtime Execution Diagnostics */}
            {diagnostics.map((diag, idx) => (
              <div key={`${diag.message}_${idx}`} className={`sim-diag-item item-${diag.severity}`}>
                <div className="sim-diag-icon">
                  {diag.severity === 'error' ? '✕' : diag.severity === 'warning' ? '⚠' : 'ℹ'}
                </div>
                <div className="sim-diag-content">
                  <div className="sim-diag-msg">{diag.message}</div>
                  {(diag.pin || diag.blockId) && (
                    <div className="sim-diag-meta">
                      {diag.pin && <span className="meta-tag">Pin: {diag.pin}</span>}
                      {diag.blockId && <span className="meta-tag">Block ID: {diag.blockId}</span>}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  )
}

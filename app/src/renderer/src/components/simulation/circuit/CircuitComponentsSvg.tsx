/**
 * CircuitComponentsSvg — Vector Renderers for Placeable Circuit Components
 * Phase 2 Circuit Builder (v0.5)
 *
 * Provides physical representations with interactive connection leads/terminals for:
 * LED, Resistor, Push Button, Potentiometer, HC-SR04, PIR, Servo, Relay, RGB LED, Buzzer, DC Motor.
 */

import React from 'react'
import {
  type VirtualComponentConfig,
  getResistorColorBands,
  formatResistanceOhms
} from '@simulator'

export interface CircuitComponentSvgProps {
  config: VirtualComponentConfig
  x: number
  y: number
  rotation?: number
  isSelected?: boolean
  isLit?: boolean
  issueSeverity?: 'error' | 'warning' | 'info'
  currentMa?: number
  activeTerminalId?: string | null
  onTerminalClick?: (terminalId: string, clientX: number, clientY: number) => void
  onTerminalHover?: (terminalId: string | null) => void
  onSelectComponent?: (id: string) => void
  onDragStart?: (id: string, e: React.MouseEvent) => void
}

export const CircuitComponentSvg: React.FC<CircuitComponentSvgProps> = ({
  config,
  x,
  y,
  rotation = 0,
  isSelected = false,
  isLit = false,
  issueSeverity,
  currentMa,
  activeTerminalId,
  onTerminalClick,
  onTerminalHover,
  onSelectComponent,
  onDragStart
}) => {
  const compId = config.id

  const renderTerminal = (
    termName: string,
    tx: number,
    ty: number,
    label: string,
    color = '#94a3b8'
  ): React.JSX.Element => {
    const fullId = `comp:${compId}:${termName}`
    const isSelected = activeTerminalId === fullId

    return (
      <g
        className="component-terminal"
        onClick={(e) => {
          e.stopPropagation()
          onTerminalClick?.(fullId, e.clientX, e.clientY)
        }}
        onMouseEnter={() => onTerminalHover?.(fullId)}
        onMouseLeave={() => onTerminalHover?.(null)}
        style={{ cursor: 'pointer' }}
      >
        <circle
          cx={tx}
          cy={ty}
          r={isSelected ? 5.5 : 3.8}
          fill={isSelected ? '#3b82f6' : '#27272a'}
          stroke={isSelected ? '#60a5fa' : color}
          strokeWidth={isSelected ? 2 : 1.2}
        />
        <circle cx={tx} cy={ty} r="1.5" fill="#09090b" />
        <text
          x={tx}
          y={ty + 10}
          fill="#cbd5e1"
          fontSize="6.5"
          fontFamily="monospace"
          fontWeight="bold"
          textAnchor="middle"
        >
          {label}
        </text>
      </g>
    )
  }

  return (
    <g
      transform={`translate(${x}, ${y}) rotate(${rotation})`}
      className="circuit-placed-component"
      onClick={(e) => {
        e.stopPropagation()
        onSelectComponent?.(compId)
      }}
      onMouseDown={(e) => onDragStart?.(compId, e)}
      style={{ cursor: 'move' }}
    >
      {/* Selected / Diagnostic Outline Halo */}
      {isSelected && (
        <rect
          x="-32"
          y="-34"
          width="64"
          height="78"
          rx="6"
          fill="none"
          stroke="#3b82f6"
          strokeWidth="1.2"
          strokeDasharray="3,2"
          pointerEvents="none"
        />
      )}

      {/* Diagnostic Warning / Error Badge */}
      {(issueSeverity === 'error' || issueSeverity === 'warning') && (
        <g transform="translate(22, -24)" pointerEvents="none">
          <circle
            r="7"
            fill={issueSeverity === 'error' ? '#dc2626' : '#d97706'}
            stroke="#18181b"
            strokeWidth="1.2"
          />
          <text
            y="3"
            fill="#ffffff"
            fontSize="9"
            fontWeight="bold"
            fontFamily="sans-serif"
            textAnchor="middle"
          >
            !
          </text>
        </g>
      )}

      {/* Component Specific Visuals */}
      {config.type === 'resistor' && (() => {
        const ohms = config.resistanceOhms || 220
        const bands = getResistorColorBands(ohms)
        return (
          <g>
            {/* Metal Axial Leads */}
            <path d="M -15,25 L -15,0 L 15,0 L 15,25" fill="none" stroke="#94a3b8" strokeWidth="1.8" />
            {/* Ceramic Beige Body */}
            <rect x="-12" y="-6" width="24" height="12" rx="4" fill="#d6c5a3" stroke="#8c7a5b" strokeWidth="1" />
            {/* 4 EIA Color Bands */}
            <rect x="-8" y="-6" width="2.5" height="12" fill={bands[0]} />
            <rect x="-3" y="-6" width="2.5" height="12" fill={bands[1]} />
            <rect x="2" y="-6" width="2.5" height="12" fill={bands[2]} />
            <rect x="7" y="-6" width="2" height="12" fill={bands[3]} />

            {/* Terminals: T1 (-15, 25), T2 (+15, 25) matching 2-hole 30px breadboard span */}
            {renderTerminal('t1', -15, 25, 'R1', '#94a3b8')}
            {renderTerminal('t2', 15, 25, 'R2', '#94a3b8')}

            <text x="0" y="-12" fill="#cbd5e1" fontSize="8" fontFamily="monospace" fontWeight="bold" textAnchor="middle">
              {formatResistanceOhms(ohms)}
            </text>
          </g>
        )
      })()}

      {config.type === 'led' && (
        <g>
          {/* LED Leads (aligned to 15px 1-column breadboard pitch: -7.5 / +7.5) */}
          <line x1="-7.5" y1="20" x2="-7.5" y2="40" stroke="#94a3b8" strokeWidth="1.8" />
          <line x1="7.5" y1="20" x2="7.5" y2="40" stroke="#94a3b8" strokeWidth="1.8" />

          {/* Lit Glow Halo */}
          {isLit && (
            <circle
              cx="0"
              cy="12"
              r="20"
              fill={config.color || '#22c55e'}
              opacity="0.35"
              filter="blur(5px)"
            />
          )}

          {/* LED 5mm Dome */}
          <path
            d="M -13,18 C -13,3 13,3 13,18 Z"
            fill={config.color || '#ef4444'}
            stroke={isLit ? '#ffffff' : '#52525b'}
            strokeWidth={isLit ? '1.2' : '0.8'}
            opacity={isLit ? '1' : '0.65'}
          />
          {/* Base Rim */}
          <rect x="-15" y="18" width="30" height="4" rx="1.5" fill={config.color || '#ef4444'} stroke="#334155" strokeWidth="0.5" />
          {/* Dome Glare */}
          <ellipse cx="-3.5" cy="11" rx="4" ry="2.5" fill="#ffffff" opacity="0.4" />

          {/* Terminals: Anode (Left, +), Cathode (Right, -) */}
          {renderTerminal('anode', -7.5, 40, '+', '#ef4444')}
          {renderTerminal('cathode', 7.5, 40, '-', '#3b82f6')}

          <text x="0" y="-4" fill="#94a3b8" fontSize="8" fontFamily="sans-serif" textAnchor="middle">
            {config.name}{currentMa && currentMa > 0.1 ? ` (${currentMa}mA)` : ''}
          </text>
        </g>
      )}

      {config.type === 'button' && (
        <g>
          {/* Tactile Switch Casing */}
          <rect x="-20" y="-20" width="40" height="40" rx="4" fill="#27272a" stroke="#52525b" strokeWidth="1.5" />
          {/* Circular Button Cap */}
          <circle cx="0" cy="0" r="12" fill="#18181b" stroke="#71717a" strokeWidth="1" />
          <circle cx="0" cy="0" r="8" fill="#3f3f46" />

          {/* 4 Terminals: 1A, 1B, 2A, 2B */}
          {renderTerminal('t1a', -26, -10, '1A')}
          {renderTerminal('t1b', 26, -10, '1B')}
          {renderTerminal('t2a', -26, 10, '2A')}
          {renderTerminal('t2b', 26, 10, '2B')}

          <text x="0" y="-25" fill="#94a3b8" fontSize="8" fontFamily="sans-serif" textAnchor="middle">
            {config.name}
          </text>
        </g>
      )}

      {config.type === 'potentiometer' && (
        <g>
          {/* Potentiometer Body */}
          <circle cx="0" cy="0" r="22" fill="#334155" stroke="#64748b" strokeWidth="1.5" />
          <circle cx="0" cy="0" r="14" fill="#1e293b" stroke="#94a3b8" strokeWidth="1" />
          {/* Wiper Pointer */}
          <line x1="0" y1="0" x2="0" y2="-12" stroke="#f8fafc" strokeWidth="2" strokeLinecap="round" />

          {/* 3 Terminals: VCC (1), WIPER (2), GND (3) */}
          {renderTerminal('vcc', -18, 30, 'VCC', '#ef4444')}
          {renderTerminal('sig', 0, 30, 'SIG', '#eab308')}
          {renderTerminal('gnd', 18, 30, 'GND', '#3b82f6')}

          <text x="0" y="-28" fill="#94a3b8" fontSize="8" fontFamily="sans-serif" textAnchor="middle">
            {config.name}
          </text>
        </g>
      )}

      {config.type === 'ultrasonic' && (
        <g>
          {/* PCB Plate */}
          <rect x="-45" y="-20" width="90" height="42" rx="4" fill="#0284c7" stroke="#38bdf8" strokeWidth="1.5" />
          {/* Dual Transducer Cylinders (Ears) */}
          <circle cx="-22" cy="0" r="14" fill="#94a3b8" stroke="#cbd5e1" strokeWidth="1.5" />
          <circle cx="-22" cy="0" r="8" fill="#475569" />
          <circle cx="22" cy="0" r="14" fill="#94a3b8" stroke="#cbd5e1" strokeWidth="1.5" />
          <circle cx="22" cy="0" r="8" fill="#475569" />

          {/* 4 Pin Header: VCC, TRIG, ECHO, GND */}
          {renderTerminal('vcc', -22, 28, 'VCC', '#ef4444')}
          {renderTerminal('trig', -7, 28, 'TRIG', '#3b82f6')}
          {renderTerminal('echo', 8, 28, 'ECHO', '#22c55e')}
          {renderTerminal('gnd', 23, 28, 'GND', '#18181b')}

          <text x="0" y="-25" fill="#94a3b8" fontSize="8" fontFamily="sans-serif" textAnchor="middle">
            HC-SR04
          </text>
        </g>
      )}

      {config.type === 'pir' && (
        <g>
          {/* PIR PCB Base */}
          <rect x="-30" y="-25" width="60" height="50" rx="3" fill="#15803d" stroke="#22c55e" strokeWidth="1" />
          {/* Round Fresnel Dome Lens */}
          <circle cx="0" cy="-2" r="18" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1.5" />
          <circle cx="0" cy="-2" r="12" fill="#f1f5f9" stroke="#cbd5e1" strokeWidth="0.8" />

          {/* 3 Header Pins: VCC, OUT, GND */}
          {renderTerminal('vcc', -16, 32, 'VCC', '#ef4444')}
          {renderTerminal('out', 0, 32, 'OUT', '#eab308')}
          {renderTerminal('gnd', 16, 32, 'GND', '#18181b')}

          <text x="0" y="-30" fill="#94a3b8" fontSize="8" fontFamily="sans-serif" textAnchor="middle">
            PIR Motion
          </text>
        </g>
      )}

      {config.type === 'servo' && (
        <g>
          {/* Servo Motor Black Housing */}
          <rect x="-24" y="-30" width="48" height="60" rx="4" fill="#18181b" stroke="#3f3f46" strokeWidth="1.5" />
          {/* Mounting Flanges */}
          <rect x="-32" y="-12" width="64" height="6" rx="1.5" fill="#27272a" />
          {/* White Rotating Horn */}
          <circle cx="0" cy="-12" r="10" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1" />
          <rect x="-3" y="-28" width="6" height="20" rx="2" fill="#f8fafc" />

          {/* 3-Wire Terminal: GND, VCC, PWM */}
          {renderTerminal('gnd', -15, 38, 'GND', '#18181b')}
          {renderTerminal('vcc', 0, 38, 'VCC', '#ef4444')}
          {renderTerminal('pwm', 15, 38, 'SIG', '#f97316')}

          <text x="0" y="-35" fill="#94a3b8" fontSize="8" fontFamily="sans-serif" textAnchor="middle">
            SG90 Servo
          </text>
        </g>
      )}

      {config.type === 'relay' && (
        <g>
          {/* Relay Module Base */}
          <rect x="-35" y="-30" width="70" height="60" rx="3" fill="#1e3a8a" stroke="#3b82f6" strokeWidth="1.5" />
          {/* Blue Songle Relay Box */}
          <rect x="-28" y="-24" width="56" height="34" rx="2" fill="#1d4ed8" stroke="#60a5fa" strokeWidth="1" />
          <text x="0" y="-6" fill="#f8fafc" fontSize="8" fontWeight="bold" fontFamily="monospace" textAnchor="middle">
            RELAY 5V
          </text>

          {/* Control Pins: VCC, GND, IN */}
          {renderTerminal('vcc', -18, 36, 'VCC', '#ef4444')}
          {renderTerminal('gnd', 0, 36, 'GND', '#18181b')}
          {renderTerminal('in', 18, 36, 'IN', '#3b82f6')}

          <text x="0" y="-35" fill="#94a3b8" fontSize="8" fontFamily="sans-serif" textAnchor="middle">
            {config.name}
          </text>
        </g>
      )}

      {config.type === 'rgb_led' && (
        <g>
          {/* RGB LED Clear Bulb */}
          <circle cx="0" cy="0" r="16" fill="rgba(255, 255, 255, 0.25)" stroke="#ffffff" strokeWidth="1.2" />
          <circle cx="0" cy="0" r="10" fill="rgba(255, 255, 255, 0.4)" />

          {/* 4 Leads: R, Common, G, B */}
          {renderTerminal('r', -21, 28, 'R', '#ef4444')}
          {renderTerminal('common', -7, 28, config.commonAnode ? '+' : '-', '#94a3b8')}
          {renderTerminal('g', 7, 28, 'G', '#22c55e')}
          {renderTerminal('b', 21, 28, 'B', '#3b82f6')}

          <text x="0" y="-22" fill="#94a3b8" fontSize="8" fontFamily="sans-serif" textAnchor="middle">
            RGB LED
          </text>
        </g>
      )}

      {config.type === 'buzzer' && (
        <g>
          {/* Piezo Buzzer Cylinder */}
          <circle cx="0" cy="0" r="18" fill="#18181b" stroke="#52525b" strokeWidth="1.5" />
          <circle cx="0" cy="0" r="5" fill="#09090b" />
          <text x="10" y="-8" fill="#ef4444" fontSize="10" fontWeight="bold">+</text>

          {/* Terminals: POS (+), NEG (-) */}
          {renderTerminal('pos', -10, 26, '+', '#ef4444')}
          {renderTerminal('neg', 10, 26, '-', '#18181b')}

          <text x="0" y="-24" fill="#94a3b8" fontSize="8" fontFamily="sans-serif" textAnchor="middle">
            Buzzer
          </text>
        </g>
      )}

      {config.type === 'dc_motor' && (
        <g>
          {/* Silver Motor Housing */}
          <rect x="-20" y="-22" width="40" height="44" rx="6" fill="#94a3b8" stroke="#cbd5e1" strokeWidth="1.5" />
          {/* Shaft Rotor */}
          <rect x="-4" y="-34" width="8" height="12" rx="1" fill="#e2e8f0" stroke="#64748b" strokeWidth="0.8" />

          {/* Enable, In1, In2, GND */}
          {renderTerminal('enable', -18, 30, 'EN', '#eab308')}
          {renderTerminal('in1', -6, 30, 'IN1', '#3b82f6')}
          {renderTerminal('in2', 6, 30, 'IN2', '#22c55e')}
          {renderTerminal('gnd', 18, 30, 'GND', '#18181b')}

          <text x="0" y="-38" fill="#94a3b8" fontSize="8" fontFamily="sans-serif" textAnchor="middle">
            DC Motor
          </text>
        </g>
      )}
    </g>
  )
}


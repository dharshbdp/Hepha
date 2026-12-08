/**
 * ArduinoUnoSvg — Interactive Vector Arduino Uno R3 Board
 * Phase 2 Circuit Builder (v0.5)
 *
 * Renders an accurate, monochromatic-styled Arduino Uno R3 board with:
 * - Digital pin headers (D0 - D13, GND, AREF)
 * - Power headers (3.3V, 5V, GND, VIN, RESET, IOREF)
 * - Analog headers (A0 - A5)
 * - Onboard LEDs: Power (ON), Pin 13 (L), Serial (TX, RX)
 * - ATmega328P DIP package, crystal, USB-B port, reset button
 * - Interactive terminal hit targets for click-to-wire connections.
 */

import React from 'react'
import type { VirtualPin } from '@simulator'

export interface ArduinoUnoSvgProps {
  x: number
  y: number
  pins: VirtualPin[]
  boardName?: string
  logicVoltage?: number
  activeTerminalId?: string | null
  onTerminalClick?: (terminalId: string, clientX: number, clientY: number) => void
  onTerminalHover?: (terminalId: string | null) => void
}

export const ArduinoUnoSvg: React.FC<ArduinoUnoSvgProps> = ({
  x,
  y,
  pins,
  boardName = 'Arduino Uno R3',
  logicVoltage = 5.0,
  activeTerminalId,
  onTerminalClick,
  onTerminalHover
}) => {
  // Pin states
  const pin13 = pins.find((p) => p.id === '13')
  const isLOn = pin13 ? pin13.digitalValue === 1 || pin13.pwmValue > 0 : false

  // Digital Header Sockets (Top)
  // Pin sequence from right to left: D0(RX), D1(TX), D2, D3, D4, D5, D6, D7, GAP, D8, D9, D10, D11, D12, D13, GND, AREF
  const digitalPins = [
    { id: 'board:0', label: '0', isPwm: false },
    { id: 'board:1', label: '1', isPwm: false },
    { id: 'board:2', label: '2', isPwm: false },
    { id: 'board:3', label: '~3', isPwm: true },
    { id: 'board:4', label: '4', isPwm: false },
    { id: 'board:5', label: '~5', isPwm: true },
    { id: 'board:6', label: '~6', isPwm: true },
    { id: 'board:7', label: '7', isPwm: false },
    // Gap between D7 and D8
    { id: 'board:8', label: '8', isPwm: false },
    { id: 'board:9', label: '~9', isPwm: true },
    { id: 'board:10', label: '~10', isPwm: true },
    { id: 'board:11', label: '~11', isPwm: true },
    { id: 'board:12', label: '12', isPwm: false },
    { id: 'board:13', label: '13', isPwm: false },
    { id: 'board:GND_3', label: 'GND', isPwm: false },
    { id: 'board:AREF', label: 'AREF', isPwm: false }
  ]

  // Power Header Sockets (Bottom Left)
  const powerPins = [
    { id: 'board:IOREF', label: 'IOREF' },
    { id: 'board:RESET', label: 'RESET' },
    { id: 'board:3.3V', label: '3.3V' },
    { id: 'board:5V', label: '5V' },
    { id: 'board:GND_1', label: 'GND' },
    { id: 'board:GND_2', label: 'GND' },
    { id: 'board:VIN', label: 'VIN' }
  ]

  // Analog Header Sockets (Bottom Right)
  const analogPins = [
    { id: 'board:A0', label: 'A0' },
    { id: 'board:A1', label: 'A1' },
    { id: 'board:A2', label: 'A2' },
    { id: 'board:A3', label: 'A3' },
    { id: 'board:A4', label: 'A4' },
    { id: 'board:A5', label: 'A5' }
  ]

  return (
    <g transform={`translate(${x}, ${y})`} className="circuit-board-uno">
      {/* Outer PCB Shadow */}
      <rect
        x="2"
        y="4"
        width="340"
        height="230"
        rx="10"
        fill="rgba(0, 0, 0, 0.45)"
        filter="blur(4px)"
      />

      {/* Main PCB Surface (Dark Tech Palette) */}
      <rect
        x="0"
        y="0"
        width="340"
        height="230"
        rx="8"
        fill="#1e293b"
        stroke="#334155"
        strokeWidth="2"
      />

      {/* Mounting Holes */}
      <circle cx="16" cy="50" r="4.5" fill="#0f172a" stroke="#475569" strokeWidth="1.5" />
      <circle cx="16" cy="190" r="4.5" fill="#0f172a" stroke="#475569" strokeWidth="1.5" />
      <circle cx="320" cy="20" r="4.5" fill="#0f172a" stroke="#475569" strokeWidth="1.5" />
      <circle cx="320" cy="160" r="4.5" fill="#0f172a" stroke="#475569" strokeWidth="1.5" />

      {/* USB-B Metal Socket */}
      <rect
        x="-14"
        y="30"
        width="38"
        height="48"
        rx="3"
        fill="#64748b"
        stroke="#94a3b8"
        strokeWidth="1.5"
      />
      <rect x="-10" y="36" width="30" height="36" rx="2" fill="#334155" />

      {/* DC Barrel Jack */}
      <rect
        x="-14"
        y="140"
        width="44"
        height="44"
        rx="4"
        fill="#0f172a"
        stroke="#334155"
        strokeWidth="1.5"
      />
      <circle cx="8" cy="162" r="5" fill="#475569" />

      {/* Reset Tactile Button */}
      <rect x="36" y="22" width="16" height="16" rx="3" fill="#334155" stroke="#475569" strokeWidth="1" />
      <circle cx="44" cy="30" r="4" fill="#dc2626" />

      {/* 16MHz Crystal Oscillator */}
      <rect x="80" y="76" width="12" height="24" rx="4" fill="#94a3b8" stroke="#cbd5e1" strokeWidth="1" />

      {/* ATmega328P DIP-28 Microcontroller */}
      <rect x="180" y="90" width="120" height="42" rx="3" fill="#090d16" stroke="#334155" strokeWidth="1.5" />
      {/* Chip Pins */}
      {Array.from({ length: 14 }).map((_, i) => (
        <React.Fragment key={`ic-pin-${i}`}>
          <rect x={186 + i * 8} y="85" width="4" height="6" fill="#94a3b8" />
          <rect x={186 + i * 8} y="131" width="4" height="6" fill="#94a3b8" />
        </React.Fragment>
      ))}
      <circle cx="186" cy="111" r="2.5" fill="#334155" />
      <text x="240" y="115" fill="#64748b" fontSize="8" fontFamily="monospace" textAnchor="middle" fontWeight="bold">
        ATmega328P-PU
      </text>

      {/* Board Label Text */}
      <text x="75" y="125" fill="#f8fafc" fontSize="13" fontWeight="bold" fontFamily="sans-serif">
        {boardName.toLowerCase().includes('esp32')
          ? 'ESP32'
          : boardName.toLowerCase().includes('pico')
            ? 'PI PICO'
            : 'ARDUINO'}
      </text>
      <text x="75" y="140" fill="#38bdf8" fontSize="10" fontWeight="bold" fontFamily="monospace">
        {boardName.toLowerCase().includes('esp32')
          ? 'DEVKIT'
          : boardName.toLowerCase().includes('pico')
            ? 'RP2040'
            : 'UNO R3'}
      </text>
      <rect x="74" y="148" width="46" height="14" rx="3" fill="#0f172a" stroke="#334155" strokeWidth="1" />
      <text
        x="97"
        y="158"
        fill={logicVoltage <= 3.5 ? '#f97316' : '#22c55e'}
        fontSize="8"
        fontWeight="bold"
        fontFamily="monospace"
        textAnchor="middle"
      >
        {logicVoltage.toFixed(1)}V LOGIC
      </text>

      {/* Onboard Status LEDs */}
      {/* Power LED (ON) */}
      <circle cx="150" cy="65" r="3" fill="#22c55e" stroke="#16a34a" strokeWidth="1" />
      <text x="156" y="68" fill="#94a3b8" fontSize="7" fontFamily="monospace">ON</text>

      {/* Pin 13 LED (L) */}
      <circle
        cx="150"
        cy="80"
        r="3"
        fill={isLOn ? '#eab308' : '#334155'}
        stroke={isLOn ? '#ca8a04' : '#1e293b'}
        strokeWidth="1"
        style={{
          filter: isLOn ? 'drop-shadow(0 0 4px #facc15)' : 'none',
          transition: 'all 0.1s ease'
        }}
      />
      <text x="156" y="83" fill="#94a3b8" fontSize="7" fontFamily="monospace">L</text>

      {/* ------------------------------------------------------------------ */}
      {/* TOP HEADER: DIGITAL PINS 0 - 13, GND, AREF                        */}
      {/* ------------------------------------------------------------------ */}
      <rect x="80" y="6" width="248" height="18" rx="2" fill="#090d16" stroke="#334155" strokeWidth="1" />
      <text x="175" y="32" fill="#64748b" fontSize="7.5" fontFamily="monospace" fontWeight="bold" textAnchor="middle">
        DIGITAL (PWM ~)
      </text>

      {digitalPins.map((dp, idx) => {
        // Offset coordinates from right to left
        // Index 0 (D0) is on right (approx x = 314), Index 15 (AREF) is on left (approx x = 90)
        // Note standard Uno has a 0.16" gap between pin 7 and pin 8
        const hasGap = idx >= 8
        const posX = 314 - idx * 14.5 - (hasGap ? 6 : 0)
        const posY = 15
        const isSelected = activeTerminalId === dp.id

        return (
          <g
            key={dp.id}
            className="terminal-target"
            onClick={(e) => onTerminalClick?.(dp.id, e.clientX, e.clientY)}
            onMouseEnter={() => onTerminalHover?.(dp.id)}
            onMouseLeave={() => onTerminalHover?.(null)}
            style={{ cursor: 'pointer' }}
          >
            {/* Terminal Socket Outer */}
            <circle
              cx={posX}
              cy={posY}
              r={isSelected ? 6 : 4.5}
              fill={isSelected ? '#3b82f6' : '#1e293b'}
              stroke={isSelected ? '#60a5fa' : '#475569'}
              strokeWidth={isSelected ? 2 : 1}
            />
            {/* Pin Hole */}
            <circle cx={posX} cy={posY} r="2" fill="#000000" />

            {/* Label */}
            <text
              x={posX}
              y={posY - 9}
              fill={dp.isPwm ? '#38bdf8' : '#94a3b8'}
              fontSize="6.5"
              fontFamily="monospace"
              fontWeight="bold"
              textAnchor="middle"
            >
              {dp.label}
            </text>
          </g>
        )
      })}

      {/* ------------------------------------------------------------------ */}
      {/* BOTTOM LEFT HEADER: POWER PINS (5V, 3.3V, GND, VIN, RESET)        */}
      {/* ------------------------------------------------------------------ */}
      <rect x="80" y="206" width="112" height="18" rx="2" fill="#090d16" stroke="#334155" strokeWidth="1" />
      <text x="136" y="200" fill="#64748b" fontSize="7.5" fontFamily="monospace" fontWeight="bold" textAnchor="middle">
        POWER
      </text>

      {powerPins.map((pp, idx) => {
        const posX = 88 + idx * 14.5
        const posY = 215
        const isSelected = activeTerminalId === pp.id

        return (
          <g
            key={pp.id}
            className="terminal-target"
            onClick={(e) => onTerminalClick?.(pp.id, e.clientX, e.clientY)}
            onMouseEnter={() => onTerminalHover?.(pp.id)}
            onMouseLeave={() => onTerminalHover?.(null)}
            style={{ cursor: 'pointer' }}
          >
            <circle
              cx={posX}
              cy={posY}
              r={isSelected ? 6 : 4.5}
              fill={isSelected ? '#ef4444' : pp.id === 'board:5V' ? '#27272a' : '#1e293b'}
              stroke={isSelected ? '#f87171' : '#475569'}
              strokeWidth={isSelected ? 2 : 1}
            />
            <circle cx={posX} cy={posY} r="2" fill="#000000" />
            <text
              x={posX}
              y={posY + 12}
              fill={pp.label === '5V' ? '#ef4444' : pp.label === '3.3V' ? '#f97316' : '#94a3b8'}
              fontSize="6"
              fontFamily="monospace"
              fontWeight="bold"
              textAnchor="middle"
            >
              {pp.label}
            </text>
          </g>
        )
      })}

      {/* ------------------------------------------------------------------ */}
      {/* BOTTOM RIGHT HEADER: ANALOG IN PINS (A0 - A5)                      */}
      {/* ------------------------------------------------------------------ */}
      <rect x="220" y="206" width="98" height="18" rx="2" fill="#090d16" stroke="#334155" strokeWidth="1" />
      <text x="269" y="200" fill="#64748b" fontSize="7.5" fontFamily="monospace" fontWeight="bold" textAnchor="middle">
        ANALOG IN
      </text>

      {analogPins.map((ap, idx) => {
        const posX = 230 + idx * 14.5
        const posY = 215
        const isSelected = activeTerminalId === ap.id

        return (
          <g
            key={ap.id}
            className="terminal-target"
            onClick={(e) => onTerminalClick?.(ap.id, e.clientX, e.clientY)}
            onMouseEnter={() => onTerminalHover?.(ap.id)}
            onMouseLeave={() => onTerminalHover?.(null)}
            style={{ cursor: 'pointer' }}
          >
            <circle
              cx={posX}
              cy={posY}
              r={isSelected ? 6 : 4.5}
              fill={isSelected ? '#eab308' : '#1e293b'}
              stroke={isSelected ? '#facc15' : '#475569'}
              strokeWidth={isSelected ? 2 : 1}
            />
            <circle cx={posX} cy={posY} r="2" fill="#000000" />
            <text
              x={posX}
              y={posY + 12}
              fill="#eab308"
              fontSize="6.5"
              fontFamily="monospace"
              fontWeight="bold"
              textAnchor="middle"
            >
              {ap.label}
            </text>
          </g>
        )
      })}
    </g>
  )
}


import { useState, useRef, useEffect, useCallback } from 'react'
import * as Blockly from 'blockly'
import BlocklyWorkspace from '../components/BlocklyWorkspace'
import { arduinoGenerator, micropythonGenerator } from '@core/compiler'
import { loadWorkspace, serializeWorkspace } from '@core/graph/graphSerializer'
import { SUPPORTED_BOARDS } from '@hardware'
import type {
  CompileResult,
  HephaProject,
  BlockSynthesisResult,
  AiTranspileResult
} from '@shared/types'
import { useSerial, useTheme, useTelemetry } from '../hooks'
import { TelemetryDashboard } from '../components/TelemetryDashboard'
import { CodeEditor } from '../components/CodeEditor'
import { CopilotPanel } from '../components/CopilotPanel'
import { codeToBlocks } from '@core/parser'
import StarterLibraryModal from '../components/StarterLibraryModal'
import PromptToBlocksModal from '../components/PromptToBlocksModal'
import AiTranspileModal from '../components/AiTranspileModal'
import type { StarterProject } from '../data/starterProjects'
import {
  diagnoseCircuit,
  applyBlocklyWarningBadges,
  type CircuitDiagnosticsResult
} from '@core/validation'
import { SimulationWorkspace } from '../components/simulation'
import type { VirtualCircuitConfig } from '@simulator'

const BAUD_RATES = [9600, 19200, 38400, 57600, 115200, 230400]

export function EditorPage(): React.JSX.Element {
  const [theme, toggleTheme] = useTheme()
  const {
    ports,
    selectedPort,
    setSelectedPort,
    selectedBaud,
    setSelectedBaud,
    connectionState,
    logs,
    isScanning,
    refreshPorts,
    toggleConnection,
    sendData,
    clearLogs
  } = useSerial()

  // Layout & Workspace states
  const [appVersion, setAppVersion] = useState<string>('1.0.0')
  const [viewMode, setViewMode] = useState<'split' | 'canvas' | 'terminal' | 'simulate'>('split')
  const [activeTab, setActiveTab] = useState<
    'terminal' | 'code' | 'device' | 'build' | 'telemetry' | 'copilot'
  >('terminal')
  const [blockCount, setBlockCount] = useState<number>(0)
  const [copiedCode, setCopiedCode] = useState<boolean>(false)
  const [simulationConfig, setSimulationConfig] = useState<VirtualCircuitConfig | undefined>()

  // Inspector width measurement and responsive tab overflow menu
  const inspectorHeaderRef = useRef<HTMLDivElement>(null)
  const [inspectorWidth, setInspectorWidth] = useState<number>(600)
  const [isOverflowOpen, setIsOverflowOpen] = useState<boolean>(false)
  const overflowRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!inspectorHeaderRef.current) return
    const el = inspectorHeaderRef.current
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          setInspectorWidth(entry.contentRect.width)
        }
      }
    })
    ro.observe(el)
    setInspectorWidth(el.clientWidth || 600)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    if (!isOverflowOpen) return
    const handleOutsideClick = (e: MouseEvent): void => {
      if (overflowRef.current && !overflowRef.current.contains(e.target as Node)) {
        setIsOverflowOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [isOverflowOpen])

  // Sourced dynamically from Electron main process
  useEffect(() => {
    if (window.api?.getAppVersion) {
      window.api
        .getAppVersion()
        .then((ver) => {
          if (ver) setAppVersion(ver)
        })
        .catch(() => {})
    }
  }, [])

  // Resizable Split Pane Divider state
  const [splitRatio, setSplitRatio] = useState<number>(() => {
    try {
      const saved =
        localStorage.getItem('hepha_split_ratio') ||
        localStorage.getItem('circuitforge_split_ratio')
      if (saved) {
        const val = parseFloat(saved)
        if (!isNaN(val) && val >= 20 && val <= 80) return val
      }
    } catch {
      // ignore
    }
    return 58 // Default 58% canvas, 42% inspector
  })

  const [isDraggingSplit, setIsDraggingSplit] = useState<boolean>(false)
  const splitContainerRef = useRef<HTMLElement | null>(null)

  const handleSplitMouseDown = (e: React.MouseEvent): void => {
    e.preventDefault()
    setIsDraggingSplit(true)
  }

  const handleSplitDoubleClick = (): void => {
    setSplitRatio(58)
    try {
      localStorage.setItem('hepha_split_ratio', '58')
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    if (!isDraggingSplit) return

    const handleMouseMove = (e: MouseEvent): void => {
      if (!splitContainerRef.current) return
      const rect = splitContainerRef.current.getBoundingClientRect()
      const x = e.clientX - rect.left
      const percentage = (x / rect.width) * 100
      // Clamp between 20% and 80%
      const clamped = Math.min(Math.max(percentage, 20), 80)
      setSplitRatio(clamped)
    }

    const handleMouseUp = (): void => {
      setIsDraggingSplit(false)
      setSplitRatio((prev) => {
        try {
          localStorage.setItem('hepha_split_ratio', prev.toString())
        } catch {
          // ignore
        }
        return prev
      })
    }

    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', handleMouseUp)
    document.body.classList.add('cf-resizing')

    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
      document.body.classList.remove('cf-resizing')
    }
  }, [isDraggingSplit])

  // Real-Time Sensor Telemetry Hook
  const telemetry = useTelemetry()
  const [selectedBoard, setSelectedBoard] = useState<string>('arduino_uno')
  const [selectedLanguage, setSelectedLanguage] = useState<'cpp' | 'python'>('cpp')
  const [cppCode, setCppCode] = useState<string>('')
  const [pythonCode, setPythonCode] = useState<string>('')

  // Build & Toolchain states
  const [isCompiling, setIsCompiling] = useState<boolean>(false)
  const [isUploading, setIsUploading] = useState<boolean>(false)
  const [buildStatus, setBuildStatus] = useState<'success' | 'error' | null>(null)
  const [buildStats, setBuildStats] = useState<CompileResult | null>(null)
  const [lastError, setLastError] = useState<string | null>(null)
  const [compilerLogs, setCompilerLogs] = useState<string[]>([])
  const [diagnostics, setDiagnostics] = useState<CircuitDiagnosticsResult | null>(null)

  // Project Management States (Milestone v0.4 Phase 10)
  const [projectName, setProjectName] = useState<string>('Untitled Project')
  const [currentFilePath, setCurrentFilePath] = useState<string | null>(null)
  const [isDirty, setIsDirty] = useState<boolean>(false)
  const [isStarterModalOpen, setIsStarterModalOpen] = useState<boolean>(false)
  const [isPromptModalOpen, setIsPromptModalOpen] = useState<boolean>(false)
  const [isTranspileModalOpen, setIsTranspileModalOpen] = useState<boolean>(false)
  const [projectNotification, setProjectNotification] = useState<string | null>(null)

  const isProgrammaticLoadRef = useRef<boolean>(false)

  // Terminal input & settings
  const [sendText, setSendText] = useState<string>('')
  const [lineEnding, setLineEnding] = useState<string>('\r\n')
  const [autoScroll, setAutoScroll] = useState<boolean>(true)
  const [showTimestamps, setShowTimestamps] = useState<boolean>(true)

  const logEndRef = useRef<HTMLDivElement>(null)
  const workspaceRef = useRef<Blockly.WorkspaceSvg | null>(null)

  const showNotification = (msg: string): void => {
    setProjectNotification(msg)
    setTimeout(() => setProjectNotification(null), 3000)
  }

  // Auto-scroll terminal log
  useEffect(() => {
    if (autoScroll && activeTab === 'terminal') {
      logEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [logs, autoScroll, activeTab])

  // Subscribe to toolchain compiler logs
  useEffect(() => {
    if (!window.api?.onToolchainLog) return
    const unsubscribe = window.api.onToolchainLog((log: string) => {
      setCompilerLogs((prev) => [...prev, log.trimEnd()])
    })
    return () => unsubscribe()
  }, [])

  // Transmit command to device
  const handleSend = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (!sendText || connectionState.status !== 'connected') return

    const success = await sendData(sendText, lineEnding)
    if (success) {
      setSendText('')
    }
  }

  // Code-to-Blocks Two-Way Sync (Milestone v0.5)
  const [isCodeEdited, setIsCodeEdited] = useState<boolean>(false)

  const handleCodeChange = (newCode: string): void => {
    if (selectedLanguage === 'cpp') {
      setCppCode(newCode)
    } else {
      setPythonCode(newCode)
    }
    setIsCodeEdited(true)
  }

  const handleUpdateBlocks = (): void => {
    if (!workspaceRef.current) return
    const code = selectedLanguage === 'cpp' ? cppCode : pythonCode
    isProgrammaticLoadRef.current = true
    const result = codeToBlocks(code, selectedLanguage, workspaceRef.current)

    if (result.success) {
      setIsCodeEdited(false)
      setIsDirty(true)
      if (result.baudRate && BAUD_RATES.includes(result.baudRate)) {
        setSelectedBaud(result.baudRate)
        arduinoGenerator.setBaudRate(result.baudRate)
        showNotification(
          `Updated ${result.blockCount} visual blocks & synced baud to ${result.baudRate} bps`
        )
      } else {
        showNotification(`Updated ${result.blockCount} visual blocks from code`)
      }
    } else {
      const errMsg = result.errors?.join('; ') || 'Failed to parse code into visual blocks'
      showNotification(`Parse Error: ${errMsg}`)
    }
  }

  // Baud rate change handler
  const handleBaudChange = (newBaud: number): void => {
    setSelectedBaud(newBaud)
    arduinoGenerator.setBaudRate(newBaud)
    showNotification(`Baud rate set to ${newBaud} bps`)
  }

  // Auto-sync baud rate changes to Arduino generator & C++ sketch
  useEffect(() => {
    arduinoGenerator.setBaudRate(selectedBaud)
    if (workspaceRef.current && !isCodeEdited) {
      try {
        const cpp = arduinoGenerator.workspaceToCode(workspaceRef.current, selectedBaud)
        setCppCode(cpp)
      } catch (err) {
        console.error('Failed to regenerate code on baud rate change:', err)
      }
    } else if (isCodeEdited) {
      setCppCode((prev) =>
        prev.replace(/Serial\.begin\s*\(\s*\d+\s*\)/g, `Serial.begin(${selectedBaud})`)
      )
    }
  }, [selectedBaud, isCodeEdited])

  // Blockly workspace change handler, hardware diagnostics & live dual code generator
  const handleWorkspaceChange = useCallback(
    (workspace: Blockly.WorkspaceSvg): void => {
      const count = workspace.getAllBlocks(false).length
      setBlockCount(count)
      if (isProgrammaticLoadRef.current) {
        isProgrammaticLoadRef.current = false
      } else {
        setIsDirty(true)
      }

      // Milestone v0.6 Phase 15: Run static hardware rules engine and annotate blocks with warning badges
      try {
        const diag = diagnoseCircuit(workspace, selectedBoard)
        applyBlocklyWarningBadges(workspace, diag)
        setDiagnostics(diag)
      } catch (diagErr) {
        console.error('Failed to run circuit diagnostics:', diagErr)
      }

      try {
        const cpp = arduinoGenerator.workspaceToCode(workspace, selectedBaud)
        setCppCode(cpp)
      } catch (err) {
        console.error('Failed to generate Arduino C++ code:', err)
      }
      try {
        const py = micropythonGenerator.workspaceToCode(workspace)
        setPythonCode(py)
      } catch (err) {
        console.error('Failed to generate MicroPython code:', err)
      }
      setIsCodeEdited(false)
    },
    [selectedBaud, selectedBoard]
  )

  // Synchronize circuit diagnostics when target board changes
  useEffect(() => {
    if (workspaceRef.current) {
      try {
        const diag = diagnoseCircuit(workspaceRef.current, selectedBoard)
        applyBlocklyWarningBadges(workspaceRef.current, diag)
        setDiagnostics(diag)
      } catch (diagErr) {
        console.error('Failed to update circuit diagnostics on board change:', diagErr)
      }
    }
  }, [selectedBoard])

  // Project Operations: New, Save, Save As, Open, Load Template
  const handleNewProject = (): void => {
    if (isDirty && !window.confirm('You have unsaved changes. Create a new project anyway?')) {
      return
    }
    isProgrammaticLoadRef.current = true
    workspaceRef.current?.clear()
    setBlockCount(0)
    setDiagnostics(null)
    setSimulationConfig(undefined)
    setProjectName('Untitled Project')
    setCurrentFilePath(null)
    setIsDirty(false)
    showNotification('New project created')
  }

  const handleSaveProject = async (saveAs = false): Promise<void> => {
    if (!workspaceRef.current) return
    const serialized = serializeWorkspace(workspaceRef.current)
    const projectData: HephaProject = {
      formatVersion: '1.0',
      name: projectName,
      boardId: selectedBoard,
      baudRate: selectedBaud,
      workspace: serialized.state,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      ...(simulationConfig ? { simulation: simulationConfig } : {})
    }

    const targetPath = saveAs ? undefined : currentFilePath || undefined
    const result = await window.api.saveProject(projectData, targetPath)

    if (result.success && result.filePath) {
      setCurrentFilePath(result.filePath)
      const baseName =
        result.filePath
          .split(/[\\/]/)
          .pop()
          ?.replace(/\.(hepha|circuitforge)$/i, '') || projectName
      setProjectName(baseName)
      setIsDirty(false)
      const ext = result.filePath.endsWith('.circuitforge') ? '.circuitforge' : '.hepha'
      showNotification(`Saved: ${baseName}${ext}`)
    } else if (result.error) {
      showNotification(`Save Error: ${result.error}`)
    }
  }

  const handleOpenProject = async (): Promise<void> => {
    if (isDirty && !window.confirm('You have unsaved changes. Open another project anyway?')) {
      return
    }
    const result = await window.api.openProject()
    if (result.success && result.project && result.filePath) {
      isProgrammaticLoadRef.current = true
      if (workspaceRef.current) {
        loadWorkspace(workspaceRef.current, {
          version: '1.0',
          timestamp: result.project.updatedAt,
          blockCount: 0,
          state: result.project.workspace
        })
      }
      setProjectName(result.project.name || 'Untitled Project')
      setCurrentFilePath(result.filePath)
      if (result.project.boardId) {
        setSelectedBoard(result.project.boardId)
      }
      if (result.project.baudRate) {
        setSelectedBaud(result.project.baudRate)
      }
      if (result.project.simulation) {
        setSimulationConfig(result.project.simulation as VirtualCircuitConfig)
      } else {
        setSimulationConfig(undefined)
      }
      setIsDirty(false)
      showNotification(`Opened: ${result.project.name}`)
    } else if (result.error) {
      showNotification(`Open Error: ${result.error}`)
    }
  }

  const handleSelectStarterProject = (starter: StarterProject): void => {
    if (isDirty && !window.confirm('You have unsaved changes. Load this template anyway?')) {
      return
    }
    isProgrammaticLoadRef.current = true
    if (workspaceRef.current) {
      loadWorkspace(workspaceRef.current, {
        version: '1.0',
        timestamp: starter.project.updatedAt,
        blockCount: 0,
        state: starter.project.workspace
      })
    }
    setProjectName(starter.name)
    setCurrentFilePath(null)
    setSelectedBoard(starter.boardId)
    setSelectedBaud(starter.baudRate)
    if (starter.project.simulation) {
      setSimulationConfig(starter.project.simulation as VirtualCircuitConfig)
    } else {
      setSimulationConfig(undefined)
    }
    setIsDirty(false)
    setIsStarterModalOpen(false)
    showNotification(`Loaded template: ${starter.name}`)
  }

  // Apply synthesized blocks from natural language prompt (Milestone v0.6 Phase 14)
  const handleApplySynthesizedBlocks = (
    result: BlockSynthesisResult,
    mode: 'replace' | 'append'
  ): void => {
    const workspace = workspaceRef.current
    if (!workspace) return

    isProgrammaticLoadRef.current = true

    try {
      if (mode === 'replace') {
        workspace.clear()
        const workspaceState = {
          blocks: {
            languageVersion: 0,
            blocks: result.blocks
          }
        }
        Blockly.serialization.workspaces.load(workspaceState, workspace)
      } else {
        // Calculate vertical position below existing blocks
        const topBlocks = workspace.getTopBlocks(false)
        let maxY = 48
        for (const b of topBlocks) {
          const pos = b.getRelativeToSurfaceXY()
          const height = b.getHeightWidth().height
          const bottom = pos.y + height
          if (bottom > maxY) {
            maxY = bottom
          }
        }

        const targetY = maxY + 64
        for (const b of result.blocks) {
          const blockState = {
            ...b,
            x: 48,
            y: targetY
          } as unknown as Blockly.serialization.blocks.State
          Blockly.serialization.blocks.append(blockState, workspace)
        }
      }

      setIsDirty(true)
      showNotification(
        `Synthesized ${result.blocks.length} visual blocks (${result.source === 'gemini' ? 'Gemini AI' : 'Offline Engine'})`
      )
    } catch (err: unknown) {
      console.error('Failed to apply synthesized blocks:', err)
      showNotification(`Error applying blocks: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  // Apply transpiled blocks from external sketch (Milestone v0.7 Phase 16)
  const handleApplyTranspiledBlocks = (
    result: AiTranspileResult,
    mode: 'replace' | 'append'
  ): void => {
    const workspace = workspaceRef.current
    if (!workspace) return

    isProgrammaticLoadRef.current = true

    try {
      if (mode === 'replace') {
        workspace.clear()
        const workspaceState = {
          blocks: {
            languageVersion: 0,
            blocks: result.blocks
          }
        }
        Blockly.serialization.workspaces.load(workspaceState, workspace)
      } else {
        // Calculate vertical position below existing blocks
        const topBlocks = workspace.getTopBlocks(false)
        let maxY = 48
        for (const b of topBlocks) {
          const pos = b.getRelativeToSurfaceXY()
          const height = b.getHeightWidth().height
          const bottom = pos.y + height
          if (bottom > maxY) {
            maxY = bottom
          }
        }

        const targetY = maxY + 64
        for (const b of result.blocks) {
          const blockState = {
            ...b,
            x: 48,
            y: targetY
          } as unknown as Blockly.serialization.blocks.State
          Blockly.serialization.blocks.append(blockState, workspace)
        }
      }

      // If sketch had a detected baud rate, sync it to UI and hardware
      if (result.detectedBaudRate && BAUD_RATES.includes(result.detectedBaudRate)) {
        handleBaudChange(result.detectedBaudRate)
      }

      setIsDirty(true)
      showNotification(
        `Transpiled ${result.blocks.length} visual blocks (${result.source === 'gemini' ? 'Gemini AI' : 'Offline AST'})`
      )
    } catch (err: unknown) {
      console.error('Failed to apply transpiled blocks:', err)
      showNotification(`Error applying blocks: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  // Keyboard Shortcuts: Ctrl+S (Save), Ctrl+Shift+S (Save As), Ctrl+O (Open), Ctrl+N (New), Ctrl+Shift+B (Update Blocks), Ctrl+K (AI Prompt), Ctrl+Shift+T (AI Transpile)
  const projectHandlersRef = useRef({
    handleSaveProject,
    handleOpenProject,
    handleNewProject,
    handleUpdateBlocks,
    handleOpenPromptModal: () => setIsPromptModalOpen(true),
    handleOpenTranspileModal: () => setIsTranspileModalOpen(true)
  })

  useEffect(() => {
    projectHandlersRef.current = {
      handleSaveProject,
      handleOpenProject,
      handleNewProject,
      handleUpdateBlocks,
      handleOpenPromptModal: () => setIsPromptModalOpen(true),
      handleOpenTranspileModal: () => setIsTranspileModalOpen(true)
    }
  })

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        if (e.shiftKey) {
          projectHandlersRef.current.handleSaveProject(true)
        } else {
          projectHandlersRef.current.handleSaveProject(false)
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault()
        projectHandlersRef.current.handleOpenProject()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault()
        projectHandlersRef.current.handleNewProject()
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        projectHandlersRef.current.handleUpdateBlocks()
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 't') {
        e.preventDefault()
        projectHandlersRef.current.handleOpenTranspileModal()
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === 'k' || (e.shiftKey && e.key.toLowerCase() === 'a'))
      ) {
        e.preventDefault()
        projectHandlersRef.current.handleOpenPromptModal()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  // Clear workspace canvas
  const handleClearCanvas = (): void => {
    if (workspaceRef.current) {
      workspaceRef.current.clear()
      setBlockCount(0)
      setDiagnostics(null)
      setIsDirty(true)
    }
  }

  // Zoom to fit / Center
  const handleZoomFit = (): void => {
    if (workspaceRef.current) {
      workspaceRef.current.zoomToFit()
    }
  }

  const activeCode = selectedLanguage === 'cpp' ? cppCode : pythonCode

  const handleExportCode = (): void => {
    const isPy = selectedLanguage === 'python'
    const filename = isPy ? 'main.py' : 'hepha_sketch.ino'
    const mimeType = isPy ? 'text/x-python;charset=utf-8' : 'text/plain;charset=utf-8'
    const blob = new Blob([activeCode], { type: mimeType })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const copyGeneratedCode = (): void => {
    navigator.clipboard.writeText(activeCode)
    setCopiedCode(true)
    setTimeout(() => setCopiedCode(false), 2000)
  }

  const isConnected = connectionState.status === 'connected'
  const isConnecting = connectionState.status === 'connecting'
  const activePortDetails = ports.find((p) => p.path === (connectionState.path || selectedPort))
  const activeBoard = SUPPORTED_BOARDS.find((b) => b.id === selectedBoard) || SUPPORTED_BOARDS[0]

  // Compile / Verify handler
  const handleCompile = async (): Promise<void> => {
    if (isCompiling || isUploading || !window.api) return
    setIsCompiling(true)
    setBuildStatus(null)
    setLastError(null)
    setActiveTab('build')
    setCompilerLogs((prev) => [
      ...prev,
      `[START] Initiating code verification on ${activeBoard.name}...`
    ])

    try {
      const result = await window.api.compileSketch(cppCode, activeBoard.fqbn)
      if (result.success) {
        setBuildStatus('success')
        setBuildStats(result)
        setCompilerLogs((prev) => [
          ...prev,
          `[DONE] Build succeeded! Program size: ${result.binarySize || 'N/A'} bytes.`
        ])
      } else {
        setBuildStatus('error')
        setLastError(result.humanError || result.stderr)
        setCompilerLogs((prev) => [...prev, `[FAILED] Compilation terminated with errors.`])
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      setBuildStatus('error')
      setLastError(msg)
      setCompilerLogs((prev) => [...prev, `[ERROR] ${msg}`])
    } finally {
      setIsCompiling(false)
    }
  }

  // Upload / Flash handler
  const handleUpload = async (): Promise<void> => {
    if (isCompiling || isUploading || !window.api) return
    if (!selectedPort) {
      setLastError('No serial port selected. Connect your board and select a COM port first.')
      setActiveTab('build')
      return
    }

    // Milestone v0.6 Phase 15: Hardware Pin Conflict Pre-Flight Guard
    if (diagnostics?.hasErrors) {
      const errorList = diagnostics.conflicts
        .filter((c) => c.severity === 'error')
        .map((c) => `• ${c.title}`)
        .join('\n')
      const proceed = window.confirm(
        `Hardware Pin Conflicts Detected (${diagnostics.errorCount}):\n\n${errorList}\n\nFlashing conflicting pin assignments may cause electrical contention, signal latching, or bootloader lockouts.\n\nDo you want to upload anyway?`
      )
      if (!proceed) {
        setActiveTab('copilot')
        return
      }
    }

    setIsUploading(true)
    setBuildStatus(null)
    setLastError(null)
    setActiveTab('build')
    setCompilerLogs((prev) => [
      ...prev,
      `[START] Initiating compile and upload to ${selectedPort} (${activeBoard.name})...`
    ])

    try {
      const result = await window.api.uploadSketch(cppCode, activeBoard.fqbn, selectedPort)
      if (result.success) {
        setBuildStatus('success')
        setCompilerLogs((prev) => [
          ...prev,
          `[DONE] Firmware flashed successfully! Resuming serial telemetry...`
        ])
      } else {
        setBuildStatus('error')
        setLastError(result.humanError || result.stderr)
        setCompilerLogs((prev) => [...prev, `[FAILED] Upload failed.`])
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      setBuildStatus('error')
      setLastError(msg)
      setCompilerLogs((prev) => [...prev, `[ERROR] ${msg}`])
    } finally {
      setIsUploading(false)
    }
  }

  return (
    <div className="cf-app">
      {/* Top Header Panel: 2-Line Architecture */}
      <header className="cf-header">
        {/* Line 1: Basic Functions, View Modes, Status & Theme */}
        <div className="cf-header-row cf-header-row-top">
          {/* Brand & Project Controls */}
          <div className="cf-brand-group">
            <div className="cf-brand">
              <span className="cf-brand-icon" aria-hidden="true">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="4" y="4" width="16" height="16" rx="2" />
                  <rect x="9" y="9" width="6" height="6" />
                  <line x1="9" y1="1" x2="9" y2="4" />
                  <line x1="15" y1="1" x2="15" y2="4" />
                  <line x1="9" y1="20" x2="9" y2="23" />
                  <line x1="15" y1="20" x2="15" y2="23" />
                  <line x1="20" y1="9" x2="23" y2="9" />
                  <line x1="20" y1="14" x2="23" y2="14" />
                  <line x1="1" y1="9" x2="4" y2="9" />
                  <line x1="1" y1="14" x2="4" y2="14" />
                </svg>
              </span>
              <span className="cf-brand-title">Hepha</span>
              <span className="cf-brand-version">v{appVersion}</span>
            </div>

            <div className="cf-project-divider" />

            {/* Project File Management */}
            <div className="cf-project-bar">
              <div className="cf-project-title-box">
                <input
                  type="text"
                  className="cf-project-name-input"
                  value={projectName}
                  onChange={(e) => {
                    setProjectName(e.target.value)
                    setIsDirty(true)
                  }}
                  title="Click to rename project"
                />
                {isDirty && <span className="cf-dirty-dot" title="Unsaved changes" />}
              </div>

              {/* Project Management Actions */}
              <div className="cf-project-btn-group" role="group" aria-label="Project actions">
                <button
                  className="cf-btn-project"
                  onClick={handleNewProject}
                  title="New Project (Ctrl+N)"
                >
                  New
                </button>
                <button
                  className="cf-btn-project"
                  onClick={handleOpenProject}
                  title="Open Project (Ctrl+O)"
                >
                  Open
                </button>
                <button
                  className={`cf-btn-project cf-btn-project-save ${isDirty ? 'is-dirty' : ''}`}
                  onClick={() => handleSaveProject(false)}
                  title="Save Project (Ctrl+S)"
                >
                  Save
                </button>
                <button
                  className="cf-btn-project"
                  onClick={() => handleSaveProject(true)}
                  title="Save As... (Ctrl+Shift+S)"
                >
                  Save As
                </button>
                <button
                  className="cf-btn-project cf-btn-project-templates"
                  onClick={() => setIsStarterModalOpen(true)}
                  title="Browse Starter Project Templates"
                >
                  <svg
                    width="11"
                    height="11"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                  </svg>
                  <span>Templates</span>
                </button>
              </div>

              <div className="cf-toolbar-divider" aria-hidden="true" />

              {/* AI Actions Group */}
              <div className="cf-ai-btn-group" role="group" aria-label="AI actions">
                <button
                  className="cf-btn-ai"
                  onClick={() => setIsPromptModalOpen(true)}
                  title="Prompt-to-Blocks: Synthesize visual blocks from natural language (Ctrl+K)"
                >
                  <svg
                    width="11"
                    height="11"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                  </svg>
                  <span>AI Prompt</span>
                </button>
                <button
                  className="cf-btn-ai"
                  onClick={() => setIsTranspileModalOpen(true)}
                  title="AI Code-to-Blocks Transpiler: Convert arbitrary Arduino C++ sketches into visual blocks (Ctrl+Shift+T)"
                >
                  <svg
                    width="11"
                    height="11"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polyline points="16 18 22 12 16 6" />
                    <polyline points="8 6 2 12 8 18" />
                  </svg>
                  <span>AI Transpile</span>
                </button>
              </div>
            </div>
          </div>

          {/* Center Layout View Mode Controls */}
          <div className="cf-view-modes" role="group" aria-label="Layout view mode">
            <button
              className={`cf-view-btn ${viewMode === 'split' ? 'active' : ''}`}
              onClick={() => setViewMode('split')}
              title="Split View (Canvas + Terminal)"
            >
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <line x1="12" y1="3" x2="12" y2="21" />
              </svg>
              <span>Split</span>
            </button>
            <button
              className={`cf-view-btn ${viewMode === 'canvas' ? 'active' : ''}`}
              onClick={() => setViewMode('canvas')}
              title="Full Visual Canvas"
            >
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="3" y="3" width="7" height="7" />
                <rect x="14" y="3" width="7" height="7" />
                <rect x="14" y="14" width="7" height="7" />
                <rect x="3" y="14" width="7" height="7" />
              </svg>
              <span>Canvas</span>
            </button>
            <button
              className={`cf-view-btn ${viewMode === 'terminal' ? 'active' : ''}`}
              onClick={() => setViewMode('terminal')}
              title="Full Console & Telemetry"
            >
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="4 17 10 11 4 5" />
                <line x1="12" y1="19" x2="20" y2="19" />
              </svg>
              <span>Console</span>
            </button>
            <button
              className={`cf-view-btn ${viewMode === 'simulate' ? 'active' : ''}`}
              onClick={() => setViewMode('simulate')}
              title="Virtual Hardware Simulation Mode"
            >
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polygon points="5 3 19 12 5 21 5 3" />
              </svg>
              <span>Simulate</span>
            </button>
          </div>

          {/* Right Controls: Connection Status Badge & Theme Switcher */}
          <div className="cf-top-meta">
            <div className={`cf-status-badge cf-status-${connectionState.status}`}>
              <span className="cf-status-dot" aria-hidden="true" />
              <span className="cf-status-text">{connectionState.status.toUpperCase()}</span>
            </div>

            <button
              className="cf-btn-theme"
              onClick={toggleTheme}
              title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`}
              aria-label={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`}
            >
              {theme === 'dark' ? (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 7c-2.76 0-5 2.24-5 5s2.24 5 5 5 5-2.24 5-5-2.24-5-5-5zM2 13h2c.55 0 1-.45 1-1s-.45-1-1-1H2c-.55 0-1 .45-1 1s.45 1 1 1zm18 0h2c.55 0 1-.45 1-1s-.45-1-1-1h-2c-.55 0-1 .45-1 1s.45 1 1 1zM11 2v2c0 .55.45 1 1 1s1-.45 1-1V2c0-.55-.45-1-1-1s-1 .45-1 1zm0 18v2c0 .55.45 1 1 1s1-.45 1-1v-2c0-.55-.45-1-1-1s-1 .45-1 1zM5.99 4.58a.996.996 0 00-1.41 0 .996.996 0 000 1.41l1.06 1.06c.39.39 1.03.39 1.41 0s.39-1.03 0-1.41L5.99 4.58zm12.37 12.37a.996.996 0 00-1.41 0 .996.996 0 000 1.41l1.06 1.06c.39.39 1.03.39 1.41 0s.39-1.03 0-1.41l-1.06-1.06zm1.06-10.96a.996.996 0 00-1.41-1.41l-1.06 1.06c-.39.39-.39 1.03 0 1.41s1.03.39 1.41 0l1.06-1.06zM7.05 18.36a.996.996 0 00-1.41-1.41l-1.06 1.06c-.39.39-.39 1.03 0 1.41s1.03.39 1.41 0l1.06-1.06z" />
                </svg>
              ) : (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12.3 2a10 10 0 0 0-.19 14 9.92 9.92 0 0 0 7.9 4 9.59 9.59 0 0 0 1.99-.21A10 10 0 1 1 12.3 2z" />
                </svg>
              )}
            </button>
          </div>
        </div>

        {/* Line 2: Action Ribbon - Code Verification, Upload & Board Functions */}
        <div className="cf-header-row cf-header-row-bottom">
          {/* Left: Code Verification & Upload Actions */}
          <div className="cf-action-group">
            <button
              className="cf-btn-action cf-btn-verify"
              onClick={handleCompile}
              disabled={isCompiling || isUploading || blockCount === 0}
              title="Verify / Compile visual code (Check syntax & build)"
            >
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="20 6 9 17 4 12" />
              </svg>
              <span>{isCompiling ? 'Verifying...' : 'Verify'}</span>
            </button>

            <button
              className="cf-btn-action cf-btn-upload"
              onClick={handleUpload}
              disabled={isCompiling || isUploading || blockCount === 0 || !selectedPort}
              title={
                !selectedPort
                  ? 'Connect a microcontroller and select a COM port to upload'
                  : 'Compile and Upload sketch to microcontroller'
              }
            >
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="5" y1="12" x2="19" y2="12" />
                <polyline points="12 5 19 12 12 19" />
              </svg>
              <span>{isUploading ? 'Uploading...' : 'Upload'}</span>
            </button>

            <button
              type="button"
              className={`cf-btn-action cf-btn-simulate-action ${viewMode === 'simulate' ? 'active' : ''}`}
              onClick={() => setViewMode(viewMode === 'simulate' ? 'split' : 'simulate')}
              title={
                viewMode === 'simulate'
                  ? 'Exit Simulation Mode (Return to Split View)'
                  : 'Launch Virtual Hardware Simulation Mode'
              }
            >
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polygon points="5 3 19 12 5 21 5 3" />
              </svg>
              <span>{viewMode === 'simulate' ? 'Exit Sim' : 'Simulate'}</span>
            </button>

            {/* Static Hardware Diagnostics Status Badge (Milestone v0.6 Phase 15) */}
            {diagnostics && blockCount > 0 && (
              <button
                type="button"
                className={`cf-btn-action cf-diagnostics-ribbon-badge ${
                  diagnostics.hasErrors
                    ? 'cf-diag-error'
                    : diagnostics.hasWarnings
                      ? 'cf-diag-warning'
                      : 'cf-diag-valid'
                }`}
                onClick={() => setActiveTab('copilot')}
                title={`${diagnostics.summary} (Click to inspect in Copilot)`}
              >
                <span className="cf-diag-dot" />
                <span>
                  {diagnostics.hasErrors
                    ? `${diagnostics.errorCount} PIN CONFLICT${diagnostics.errorCount > 1 ? 'S' : ''}`
                    : diagnostics.hasWarnings
                      ? `${diagnostics.warningCount} WARNING${diagnostics.warningCount > 1 ? 'S' : ''}`
                      : 'PINS OK'}
                </span>
              </button>
            )}
          </div>

          {/* Right: Board & Hardware Serial Functions */}
          <div className="cf-hardware-bar">
            {/* Target Board Selector */}
            <div className="cf-control cf-control-board">
              <label htmlFor="cf-board-select">BOARD</label>
              <select
                id="cf-board-select"
                value={selectedBoard}
                onChange={(e) => setSelectedBoard(e.target.value)}
                title={`Target Board: ${SUPPORTED_BOARDS.find((b) => b.id === selectedBoard)?.name || selectedBoard}`}
              >
                {SUPPORTED_BOARDS.map((b) => (
                  <option key={b.id} value={b.id} title={b.name}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Port Selector */}
            {(() => {
              const currentPortObj = ports.find((p) => p.path === selectedPort)
              const portTitle = currentPortObj
                ? currentPortObj.friendlyName && currentPortObj.friendlyName !== currentPortObj.path
                  ? `${currentPortObj.friendlyName} (${currentPortObj.path})`
                  : currentPortObj.path
                : selectedPort || 'Select Serial COM Port'
              return (
                <div className="cf-control cf-control-port" title={portTitle}>
                  <label htmlFor="cf-port-select">PORT</label>
                  <select
                    id="cf-port-select"
                    value={selectedPort}
                    onChange={(e) => setSelectedPort(e.target.value)}
                    disabled={isConnected || isConnecting}
                    title={portTitle}
                  >
                    {ports.length === 0 ? (
                      <option value="">No Ports Detected</option>
                    ) : (
                      ports.map((p) => {
                        const optTitle =
                          p.friendlyName && p.friendlyName !== p.path
                            ? `${p.friendlyName} (${p.path})`
                            : p.path
                        return (
                          <option key={p.path} value={p.path} title={optTitle}>
                            {optTitle}
                          </option>
                        )
                      })
                    )}
                  </select>
                </div>
              )
            })()}

            {/* Refresh Ports Button */}
            <button
              className="cf-btn-sm cf-btn-refresh-ports"
              onClick={refreshPorts}
              disabled={isScanning || isConnected || isConnecting}
              title="Scan for connected hardware"
            >
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21 2v6h-6" />
                <path d="M3 12a9 9 0 0 1 15-6.7L21 8" />
                <path d="M3 22v-6h6" />
                <path d="M21 12a9 9 0 0 1-15 6.7L3 16" />
              </svg>
              <span>{isScanning ? 'Scanning' : 'Refresh'}</span>
            </button>

            {/* Baud Rate Picker */}
            <div className="cf-control cf-control-baud">
              <label htmlFor="cf-baud-select">BAUD</label>
              <select
                id="cf-baud-select"
                value={selectedBaud}
                onChange={(e) => handleBaudChange(Number(e.target.value))}
                disabled={isConnected || isConnecting}
                title={`Baud Rate: ${selectedBaud} bps`}
              >
                {BAUD_RATES.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>

            {/* Connect / Disconnect Action Button */}
            <button
              className={`cf-btn cf-btn-connect-toggle ${isConnected ? 'cf-btn-disconnect' : 'cf-btn-primary'}`}
              onClick={toggleConnection}
              disabled={isConnecting || (!selectedPort && !isConnected)}
              title={
                isConnected
                  ? 'Disconnect from current serial port'
                  : !selectedPort
                    ? 'Select a port to connect'
                    : `Connect to ${selectedPort} at ${selectedBaud} bps`
              }
            >
              {isConnecting ? 'Connecting' : isConnected ? 'Disconnect' : 'Connect'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Dual-Pane Workspace */}
      <main className={`cf-main-split view-${viewMode}`} ref={splitContainerRef}>
        {/* Simulation Workspace Mode */}
        {viewMode === 'simulate' && (
          <SimulationWorkspace
            key={selectedBoard}
            workspaceRef={workspaceRef}
            blockCount={blockCount}
            boardId={selectedBoard}
            circuitConfig={simulationConfig}
            onCircuitConfigChange={(cfg) => {
              setSimulationConfig(cfg)
              setIsDirty(true)
            }}
            onLoadWorkspaceState={(state) => {
              if (workspaceRef.current) {
                isProgrammaticLoadRef.current = true
                loadWorkspace(workspaceRef.current, {
                  version: '1.0',
                  timestamp: new Date().toISOString(),
                  blockCount: 0,
                  state
                })
                setIsDirty(true)
              }
            }}
          />
        )}

        {/* Left Pane: Visual Block Canvas */}
        <section
          className="cf-canvas-pane"
          style={
            viewMode === 'split'
              ? { flex: `0 0 ${splitRatio}%`, maxWidth: `${splitRatio}%` }
              : undefined
          }
        >
          <div className="cf-canvas-header">
            <div className="cf-canvas-title-group">
              <span className="cf-pane-title">VISUAL LOGIC CANVAS</span>
              <span className="cf-badge">{blockCount} BLOCKS</span>
            </div>
            <div className="cf-canvas-actions">
              <button
                className="cf-btn-sm"
                onClick={handleZoomFit}
                title="Zoom canvas to fit all blocks"
              >
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M15 3h6v6" />
                  <path d="M9 21H3v-6" />
                  <path d="M21 3l-7 7" />
                  <path d="M3 21l7-7" />
                </svg>
                <span>Fit</span>
              </button>
              <button
                className="cf-btn-sm"
                onClick={handleClearCanvas}
                disabled={blockCount === 0}
                title="Clear all blocks from canvas"
              >
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="3 6 5 6 21 6" />
                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                </svg>
                <span>Clear</span>
              </button>
            </div>
          </div>

          <div className="cf-canvas-body">
            <BlocklyWorkspace
              theme={theme}
              workspaceRef={workspaceRef}
              onWorkspaceChange={handleWorkspaceChange}
            />
            {blockCount === 0 && (
              <div className="cf-canvas-empty-state">
                <div className="cf-canvas-empty-card">
                  <div className="cf-canvas-empty-icon" aria-hidden="true">
                    <svg
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <rect x="3" y="3" width="7" height="7" rx="1" />
                      <rect x="14" y="3" width="7" height="7" rx="1" />
                      <rect x="14" y="14" width="7" height="7" rx="1" />
                      <rect x="3" y="14" width="7" height="7" rx="1" />
                    </svg>
                  </div>
                  <h3 className="cf-canvas-empty-title">Visual Logic Canvas Ready</h3>
                  <p className="cf-canvas-empty-desc">
                    Drag hardware blocks from the toolbox on the left to build firmware, or
                    initialize with a starter template.
                  </p>
                  <div className="cf-canvas-empty-actions">
                    <button
                      type="button"
                      className="cf-btn cf-btn-secondary cf-btn-empty-action"
                      onClick={() => setIsStarterModalOpen(true)}
                    >
                      <svg
                        width="12"
                        height="12"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                        <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                      </svg>
                      <span>Browse Templates</span>
                    </button>
                    <button
                      type="button"
                      className="cf-btn cf-btn-secondary cf-btn-empty-action"
                      onClick={() => setIsPromptModalOpen(true)}
                    >
                      <svg
                        width="12"
                        height="12"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                      </svg>
                      <span>Prompt with AI</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Resizable Divider (Visible only in Split View) */}
        {viewMode === 'split' && (
          <div
            className={`cf-split-resizer ${isDraggingSplit ? 'dragging' : ''}`}
            onMouseDown={handleSplitMouseDown}
            onDoubleClick={handleSplitDoubleClick}
            role="separator"
            aria-orientation="vertical"
            title="Drag to resize panels (Double-click to reset to 58%)"
          />
        )}

        {/* Right Pane: Inspector & Engineering Tools */}
        <section
          className="cf-inspector-pane"
          style={viewMode === 'split' ? { flex: '1 1 0%', minWidth: 0 } : undefined}
        >
          {/* Tab Switcher */}
          {(() => {
            type TabId = 'terminal' | 'code' | 'build' | 'telemetry' | 'device' | 'copilot'
            const allTabs: {
              id: TabId
              label: string
              badge?: React.ReactNode
              dot?: React.ReactNode
            }[] = [
              {
                id: 'terminal',
                label: 'MONITOR',
                badge: <span className="cf-tab-badge">{logs.length}</span>
              },
              {
                id: 'code',
                label: 'CODE'
              },
              {
                id: 'build',
                label: 'BUILD',
                dot: buildStatus && (
                  <span
                    className={`cf-tab-dot ${buildStatus === 'success' ? 'cf-dot-success' : 'cf-dot-error'}`}
                  />
                )
              },
              {
                id: 'telemetry',
                label: 'TELEMETRY',
                badge:
                  telemetry.channels.length > 0 ? (
                    <span className="cf-tab-badge">{telemetry.channels.length}</span>
                  ) : undefined
              },
              {
                id: 'device',
                label: 'DEVICE'
              },
              {
                id: 'copilot',
                label: 'AI COPILOT',
                badge:
                  diagnostics && diagnostics.hasErrors ? (
                    <span
                      className="cf-tab-badge cf-tab-badge-error"
                      title={`${diagnostics.errorCount} pin conflicts`}
                    >
                      {diagnostics.errorCount}
                    </span>
                  ) : diagnostics && !diagnostics.hasErrors && diagnostics.hasWarnings ? (
                    <span
                      className="cf-tab-badge cf-tab-badge-warning"
                      title={`${diagnostics.warningCount} warnings`}
                    >
                      {diagnostics.warningCount}
                    </span>
                  ) : undefined
              }
            ]

            let visibleTabs = allTabs
            let overflowTabs: typeof allTabs = []

            if (inspectorWidth < 390) {
              const maxVisible = inspectorWidth >= 320 ? 4 : inspectorWidth >= 250 ? 3 : 2
              const isActiveInFirstN = allTabs.slice(0, maxVisible).some((t) => t.id === activeTab)

              if (isActiveInFirstN) {
                visibleTabs = allTabs.slice(0, maxVisible)
                overflowTabs = allTabs.slice(maxVisible)
              } else {
                const activeTabObj = allTabs.find((t) => t.id === activeTab)!
                const firstNMinusOne = allTabs.slice(0, maxVisible - 1)
                const remaining = allTabs.filter(
                  (t) => t.id !== activeTab && !firstNMinusOne.some((v) => v.id === t.id)
                )
                visibleTabs = [...firstNMinusOne, activeTabObj]
                overflowTabs = remaining
              }
            }

            const hasOverflowAlert = overflowTabs.some(
              (t) =>
                (t.id === 'copilot' && diagnostics?.hasErrors) ||
                (t.id === 'build' && buildStatus === 'error')
            )

            return (
              <div className="cf-inspector-header" ref={inspectorHeaderRef}>
                <div className="cf-tabs" role="tablist">
                  {visibleTabs.map((tab) => (
                    <button
                      key={tab.id}
                      className={`cf-tab ${activeTab === tab.id ? 'active' : ''}`}
                      onClick={() => setActiveTab(tab.id)}
                      onFocus={(e) =>
                        e.currentTarget.scrollIntoView({
                          behavior: 'smooth',
                          block: 'nearest',
                          inline: 'nearest'
                        })
                      }
                      role="tab"
                      aria-selected={activeTab === tab.id}
                    >
                      <span>{tab.label}</span>
                      {tab.dot}
                      {tab.badge}
                    </button>
                  ))}
                </div>

                {overflowTabs.length > 0 && (
                  <div className="cf-tab-overflow-container" ref={overflowRef}>
                    <button
                      type="button"
                      className={`cf-tab cf-tab-overflow-btn ${
                        overflowTabs.some((t) => t.id === activeTab) ? 'active' : ''
                      }`}
                      onClick={() => setIsOverflowOpen((prev) => !prev)}
                      aria-label="More tabs"
                      title="More tabs"
                      aria-expanded={isOverflowOpen}
                      aria-haspopup="true"
                    >
                      <span>MORE</span>
                      <svg
                        width="10"
                        height="10"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <polyline points="6 9 12 15 18 9" />
                      </svg>
                      {hasOverflowAlert && <span className="cf-tab-dot cf-dot-error" />}
                    </button>

                    {isOverflowOpen && (
                      <div className="cf-tab-overflow-dropdown" role="menu">
                        {overflowTabs.map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            className={`cf-tab-overflow-item ${activeTab === tab.id ? 'active' : ''}`}
                            onClick={() => {
                              setActiveTab(tab.id)
                              setIsOverflowOpen(false)
                            }}
                            role="menuitem"
                          >
                            <span className="cf-tab-overflow-item-label">{tab.label}</span>
                            <span className="cf-tab-overflow-item-indicators">
                              {tab.dot}
                              {tab.badge}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })()}

          {/* Tab Content: Live Serial Monitor */}
          {activeTab === 'terminal' && (
            <div className="cf-tab-content cf-tab-terminal">
              <div className="cf-terminal-header">
                <span>SERIAL STREAM &middot; {connectionState.baudRate || selectedBaud} BPS</span>
                <div className="cf-terminal-actions">
                  <label className="cf-checkbox-label">
                    <input
                      type="checkbox"
                      checked={autoScroll}
                      onChange={(e) => setAutoScroll(e.target.checked)}
                    />
                    Scroll
                  </label>
                  <label className="cf-checkbox-label">
                    <input
                      type="checkbox"
                      checked={showTimestamps}
                      onChange={(e) => setShowTimestamps(e.target.checked)}
                    />
                    Time
                  </label>
                  <button className="cf-btn-sm" onClick={clearLogs} disabled={logs.length === 0}>
                    Clear
                  </button>
                </div>
              </div>

              <div className="cf-terminal-body">
                {logs.length === 0 ? (
                  <div className="cf-terminal-empty">
                    <div className="cf-terminal-empty-icon" aria-hidden="true">
                      <svg
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.75"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <polyline points="4 17 10 11 4 5" />
                        <line x1="12" y1="19" x2="20" y2="19" />
                      </svg>
                    </div>
                    <div className="cf-terminal-empty-title">
                      {isConnected ? 'Serial Stream Online' : 'Serial Port Offline'}
                    </div>
                    <div className="cf-terminal-empty-subtitle">
                      {isConnected
                        ? `Awaiting telemetry from hardware at ${connectionState.baudRate || selectedBaud} bps...`
                        : 'Select a target COM port and click Connect to start telemetry streaming.'}
                    </div>
                  </div>
                ) : (
                  logs.map((log) => (
                    <div
                      key={log.id}
                      className={log.isSent ? 'cf-terminal-line-sent' : 'cf-terminal-line'}
                    >
                      {showTimestamps && <span className="cf-timestamp">[{log.timestamp}]</span>}
                      {log.isSent && <span className="cf-timestamp">[TX] &gt; </span>}
                      <span>{log.text}</span>
                    </div>
                  ))
                )}
                <div ref={logEndRef} />
              </div>

              {/* Transmit Command Bar */}
              <form className="cf-terminal-footer" onSubmit={handleSend}>
                <select
                  value={lineEnding}
                  onChange={(e) => setLineEnding(e.target.value)}
                  disabled={!isConnected}
                  title="Line Ending"
                >
                  <option value="\r\n">NL & CR (\r\n)</option>
                  <option value="\n">NL (\n)</option>
                  <option value="\r">CR (\r)</option>
                  <option value="none">No Ending</option>
                </select>

                <input
                  type="text"
                  placeholder={
                    isConnected
                      ? 'Transmit command to microcontroller (Enter)...'
                      : 'Connect port to transmit data'
                  }
                  value={sendText}
                  onChange={(e) => setSendText(e.target.value)}
                  disabled={!isConnected}
                />

                <button
                  type="submit"
                  className="cf-btn cf-btn-primary"
                  disabled={!isConnected || !sendText.trim()}
                >
                  Send
                </button>
              </form>
            </div>
          )}

          {/* Tab Content: Real-Time Telemetry & Oscilloscope */}
          {activeTab === 'telemetry' && (
            <TelemetryDashboard
              history={telemetry.history}
              channels={telemetry.channels}
              isRecording={telemetry.isRecording}
              setIsRecording={telemetry.setIsRecording}
              clearTelemetry={telemetry.clearTelemetry}
              exportCSV={telemetry.exportCSV}
              exportJSON={telemetry.exportJSON}
              isConnected={isConnected}
            />
          )}

          {/* Tab Content: Code Preview */}
          {activeTab === 'code' && (
            <div className="cf-tab-content cf-tab-code">
              <div className="cf-code-header">
                <div
                  className="cf-code-sync-group"
                  style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
                >
                  <div
                    className="cf-lang-switcher"
                    role="group"
                    aria-label="Target programming language"
                  >
                    <button
                      type="button"
                      className={`cf-lang-btn ${selectedLanguage === 'cpp' ? 'active' : ''}`}
                      onClick={() => setSelectedLanguage('cpp')}
                    >
                      <span>C++ (.ino)</span>
                    </button>
                    <button
                      type="button"
                      className={`cf-lang-btn ${selectedLanguage === 'python' ? 'active' : ''}`}
                      onClick={() => setSelectedLanguage('python')}
                    >
                      <span>MicroPython (.py)</span>
                    </button>
                  </div>

                  <span
                    className={`cf-sync-badge ${isCodeEdited ? 'modified' : 'synced'}`}
                    title={
                      isCodeEdited
                        ? 'Code has been edited manually. Click "Update Blocks" (Ctrl+Shift+B) to sync to canvas.'
                        : 'Code is in sync with visual blocks on canvas.'
                    }
                  >
                    {isCodeEdited ? 'Modified' : 'In Sync'}
                  </span>

                  <button
                    className="cf-btn-update-blocks"
                    onClick={handleUpdateBlocks}
                    disabled={!isCodeEdited}
                    title="Update visual blocks on canvas from code (Ctrl+Shift+B)"
                  >
                    <svg
                      width="12"
                      height="12"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67" />
                    </svg>
                    <span>Update Blocks</span>
                  </button>

                  <button
                    className="cf-btn-update-blocks cf-btn-ai-transpile"
                    onClick={() => setIsTranspileModalOpen(true)}
                    title="AI Code-to-Blocks Transpiler: Convert arbitrary external sketches into visual blocks (Ctrl+Shift+T)"
                  >
                    <svg
                      width="12"
                      height="12"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <polyline points="16 18 22 12 16 6" />
                      <polyline points="8 6 2 12 8 18" />
                    </svg>
                    <span>AI Transpile</span>
                  </button>
                </div>

                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    className="cf-btn-sm"
                    onClick={handleCompile}
                    disabled={isCompiling || isUploading || blockCount === 0}
                    title="Verify / Compile code"
                  >
                    <svg
                      width="11"
                      height="11"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                    <span>Verify</span>
                  </button>
                  <button
                    className="cf-btn-sm"
                    onClick={handleUpload}
                    disabled={isCompiling || isUploading || blockCount === 0 || !selectedPort}
                    title="Compile and Upload to board"
                  >
                    <svg
                      width="11"
                      height="11"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <line x1="5" y1="12" x2="19" y2="12" />
                      <polyline points="12 5 19 12 12 19" />
                    </svg>
                    <span>Upload</span>
                  </button>
                  <button
                    className="cf-btn-sm"
                    onClick={copyGeneratedCode}
                    title="Copy code to clipboard"
                  >
                    <svg
                      width="12"
                      height="12"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                    </svg>
                    <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                  </button>
                  <button
                    className="cf-btn-sm"
                    onClick={handleExportCode}
                    title={
                      selectedLanguage === 'python'
                        ? 'Download main.py script'
                        : 'Download .ino sketch file'
                    }
                  >
                    <svg
                      width="12"
                      height="12"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                      <polyline points="7 10 12 15 17 10" />
                      <line x1="12" y1="15" x2="12" y2="3" />
                    </svg>
                    <span>{selectedLanguage === 'python' ? 'Export main.py' : 'Export .ino'}</span>
                  </button>
                </div>
              </div>
              <CodeEditor
                value={activeCode}
                onChange={handleCodeChange}
                language={selectedLanguage}
              />
            </div>
          )}

          {/* Tab Content: Build Console & Diagnostics */}
          {activeTab === 'build' && (
            <div className="cf-tab-content cf-tab-build">
              <div className="cf-build-header">
                <div className="cf-build-meta">
                  <span className="cf-build-target">
                    {activeBoard.name} ({activeBoard.fqbn})
                  </span>
                  {buildStats && (
                    <span className="cf-build-stats">
                      Flash: {((buildStats.binarySize || 0) / 1024).toFixed(1)} KB &middot; RAM:{' '}
                      {buildStats.ramUsage || 0} B
                    </span>
                  )}
                </div>
                <div className="cf-build-actions">
                  <button
                    className="cf-btn-sm"
                    onClick={() => setCompilerLogs([])}
                    disabled={compilerLogs.length === 0}
                  >
                    Clear
                  </button>
                </div>
              </div>

              {lastError && (
                <div className="cf-error-banner">
                  <div className="cf-error-content">
                    <div className="cf-error-title">DIAGNOSTIC ADVICE</div>
                    <div className="cf-error-text">{lastError}</div>
                  </div>
                </div>
              )}

              <div className="cf-build-logs">
                {compilerLogs.length === 0 ? (
                  <div className="cf-empty-terminal">
                    No compilation runs yet. Click &quot;Verify&quot; or &quot;Upload&quot; to
                    build.
                  </div>
                ) : (
                  compilerLogs.map((log, index) => (
                    <div key={index} className="cf-build-line">
                      <span>{log}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Tab Content: Device Info */}
          {activeTab === 'device' && (
            <div className="cf-tab-content cf-tab-device">
              <div className="cf-card">
                <div className="cf-info-row">
                  <span className="cf-label">Target Board</span>
                  <span className="cf-value">{activeBoard.name}</span>
                </div>
                <div className="cf-info-row">
                  <span className="cf-label">Architecture</span>
                  <span className="cf-value">{activeBoard.architecture}</span>
                </div>
                <div className="cf-info-row">
                  <span className="cf-label">FQBN</span>
                  <span className="cf-value">{activeBoard.fqbn}</span>
                </div>
                <div className="cf-info-row">
                  <span className="cf-label">Logic Voltage</span>
                  <span className="cf-value">{activeBoard.voltage}V</span>
                </div>
                <div className="cf-info-row">
                  <span className="cf-label">Target Port</span>
                  <span className="cf-value">{selectedPort || 'None'}</span>
                </div>
                <div className="cf-info-row">
                  <span className="cf-label">Baud Rate</span>
                  <span className="cf-value">{selectedBaud} bps</span>
                </div>
                <div className="cf-info-row">
                  <span className="cf-label">Connection</span>
                  <span className="cf-value cf-value-badge">{connectionState.status}</span>
                </div>
                <div className="cf-info-row">
                  <span className="cf-label">Manufacturer</span>
                  <span className="cf-value">{activePortDetails?.manufacturer || 'Unknown'}</span>
                </div>
                <div className="cf-info-row">
                  <span className="cf-label">USB VID:PID</span>
                  <span className="cf-value">
                    {activePortDetails?.vendorId
                      ? `${activePortDetails.vendorId}:${activePortDetails.productId}`
                      : 'N/A'}
                  </span>
                </div>
              </div>

              {connectionState.error && (
                <div className="cf-error-box">
                  <strong>Connection Error</strong>
                  <div>{connectionState.error}</div>
                </div>
              )}

              <div className="cf-card cf-tips-card">
                <h4>Quick Guide</h4>
                <ol>
                  <li>Connect your microcontroller (Arduino, ESP32, RP2040) via USB.</li>
                  <li>Drag visual blocks from the left toolbox onto the canvas.</li>
                  <li>
                    Click <strong>CODE</strong> tab to preview synthesized sketch.
                  </li>
                  <li>
                    Click <strong>MONITOR</strong> tab for real-time serial telemetry and debugging.
                  </li>
                </ol>
              </div>
            </div>
          )}

          {/* Tab Content: AI Hardware Copilot (Milestone v0.6 Phase 13 & 15) */}
          {activeTab === 'copilot' && (
            <div className="cf-tab-content cf-tab-copilot">
              <CopilotPanel
                boardId={selectedBoard}
                code={selectedLanguage === 'cpp' ? cppCode : pythonCode}
                workspaceRef={workspaceRef}
                showNotification={showNotification}
                onOpenPromptModal={() => setIsPromptModalOpen(true)}
                diagnostics={diagnostics}
                blockCount={blockCount}
              />
            </div>
          )}
        </section>
      </main>

      {/* Starter Project Library Modal */}
      <StarterLibraryModal
        isOpen={isStarterModalOpen}
        onClose={() => setIsStarterModalOpen(false)}
        onSelectProject={handleSelectStarterProject}
      />

      {/* Prompt-to-Blocks AI Modal (Milestone v0.6 Phase 14) */}
      <PromptToBlocksModal
        isOpen={isPromptModalOpen}
        onClose={() => setIsPromptModalOpen(false)}
        boardId={selectedBoard}
        onApplyBlocks={handleApplySynthesizedBlocks}
      />

      {/* AI Code-to-Blocks Transpiler Modal (Milestone v0.7 Phase 16) */}
      <AiTranspileModal
        key={isTranspileModalOpen ? 'open' : 'closed'}
        isOpen={isTranspileModalOpen}
        onClose={() => setIsTranspileModalOpen(false)}
        boardId={selectedBoard}
        initialCode={cppCode}
        onApplyBlocks={handleApplyTranspiledBlocks}
      />

      {/* Project Status Notification Toast */}
      {projectNotification && <div className="cf-toast">{projectNotification}</div>}
    </div>
  )
}

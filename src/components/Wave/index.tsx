import { useEffect, useRef, useState } from 'react'
import './index.css'

// Animation constants
const SECTIONS_PER_WAVELENGTH = 4
const SPEED_SCALE_FACTOR = 100
const FPS_NORMALIZATION = 60 // Normalize to 60fps for consistent speed

interface WaveProps {
  amplitude: number
  wavelength: number
  speed: number
  cycles: number
  isDarkMode: boolean
  thickness: number
}


const Wave = ({ amplitude, wavelength, speed, cycles, isDarkMode, thickness }: WaveProps) => {
  const svgRef = useRef<SVGSVGElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const normalizedPhaseRef = useRef(0) // Phase as a fraction of wavelength (wavelength-independent)
  const animationFrameRef = useRef<number>()
  const lastTimeRef = useRef<number>(0) // Track last frame timestamp for delta time calculation

  const [pathData, setPathData] = useState('')
  const [viewBox, setViewBox] = useState('0 0 1000 500')

  // Store wave parameters in refs so animation loop can access current values without restarting
  const paramsRef = useRef({ amplitude, wavelength, speed, cycles, isDarkMode, thickness })

  // Update refs when props change (no animation restart)
  useEffect(() => {
    paramsRef.current = { amplitude, wavelength, speed, cycles, isDarkMode, thickness }
  }, [amplitude, wavelength, speed, cycles, isDarkMode, thickness])

  // Handle SVG sizing independently
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const updateViewBox = () => {
      const width = container.offsetWidth
      const height = container.offsetHeight
      setViewBox(`0 0 ${width} ${height}`)
    }

    updateViewBox()
    window.addEventListener('resize', updateViewBox)

    return () => {
      window.removeEventListener('resize', updateViewBox)
    }
  }, [])

  // Main animation effect
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const svgWidth = container.offsetWidth
    const svgHeight = container.offsetHeight

    /**
     * Generates SVG path data for one complete wavelength cycle
     * Returns an object with the path data and the wavelength width
     */
    const generateWavelengthPath = (startX: number, centerY: number, includeMove = true) => {
      const { wavelength, amplitude, thickness } = paramsRef.current
      const radius = wavelength / SECTIONS_PER_WAVELENGTH
      const effectiveAmplitude = amplitude - thickness / 2
      const waveAmplitude = (effectiveAmplitude - 2 * radius) / 2

      let x = startX
      const y = centerY

      // Start at the center
      const pathParts: string[] = []
      if (includeMove) {
        pathParts.push(`M ${x},${y}`)
      }

      // Section 1: Vertical line down to bottom
      pathParts.push(`L ${x},${y + waveAmplitude}`)

      // Section 2: Bottom arc (curves from left to right, bulging downward)
      // Arc command: A rx ry x-axis-rotation large-arc-flag sweep-flag x y
      pathParts.push(`A ${radius},${radius} 0 0,0 ${x + 2 * radius},${y + waveAmplitude}`)

      // Section 3: Vertical line from bottom to top
      x += 2 * radius
      pathParts.push(`L ${x},${y - waveAmplitude}`)

      // Section 4: Top arc (curves from left to right, bulging upward)
      pathParts.push(`A ${radius},${radius} 0 0,1 ${x + 2 * radius},${y - waveAmplitude}`)

      // Section 5: Vertical line from top back to center
      x += 2 * radius
      pathParts.push(`L ${x},${y}`)

      return {
        path: pathParts.join(' '),
        width: wavelength
      }
    }

    /**
     * Generates SVG path data for a partial wavelength cycle
     * fraction should be between 0 and 1
     */
    const generatePartialWavelengthPath = (startX: number, centerY: number, fraction: number, includeMove = true) => {
      const { wavelength, amplitude, thickness } = paramsRef.current
      const radius = wavelength / SECTIONS_PER_WAVELENGTH
      const effectiveAmplitude = amplitude - thickness / 2
      const waveAmplitude = (effectiveAmplitude - 2 * radius) / 2

      let x = startX
      const y = centerY

      const pathParts: string[] = []
      if (includeMove) {
        pathParts.push(`M ${x},${y}`)
      }

      // Each section represents 1/5 of a complete wavelength
      const sectionFraction = 0.2
      let remainingFraction = fraction

      // Section 1: Vertical line down to bottom
      if (remainingFraction > 0) {
        const sectionProgress = Math.min(remainingFraction / sectionFraction, 1)
        const targetY = y + waveAmplitude * sectionProgress
        pathParts.push(`L ${x},${targetY}`)
        remainingFraction -= sectionFraction
      }

      // Section 2: Bottom arc
      if (remainingFraction > 0) {
        const sectionProgress = Math.min(remainingFraction / sectionFraction, 1)
        const arcAngle = 180 * sectionProgress
        const arcRadians = (arcAngle * Math.PI) / 180
        const targetX = x + radius * (1 - Math.cos(arcRadians))
        const targetY = y + waveAmplitude + radius * Math.sin(arcRadians)
        const largeArcFlag = arcAngle > 180 ? 1 : 0
        pathParts.push(`A ${radius},${radius} 0 ${largeArcFlag},0 ${targetX},${targetY}`)
        remainingFraction -= sectionFraction
      }

      // Section 3: Vertical line from bottom to top
      if (remainingFraction > 0) {
        x += 2 * radius
        const sectionProgress = Math.min(remainingFraction / sectionFraction, 1)
        const startY = y + waveAmplitude
        const targetY = startY - (2 * waveAmplitude * sectionProgress)
        pathParts.push(`L ${x},${targetY}`)
        remainingFraction -= sectionFraction
      }

      // Section 4: Top arc
      if (remainingFraction > 0) {
        const sectionProgress = Math.min(remainingFraction / sectionFraction, 1)
        const arcAngle = 180 * sectionProgress
        const arcRadians = (arcAngle * Math.PI) / 180
        const targetX = x + radius * (1 - Math.cos(arcRadians))
        const targetY = y - waveAmplitude - radius * Math.sin(arcRadians)
        const largeArcFlag = arcAngle > 180 ? 1 : 0
        pathParts.push(`A ${radius},${radius} 0 ${largeArcFlag},1 ${targetX},${targetY}`)
        remainingFraction -= sectionFraction
      }

      // Section 5: Vertical line from top back to center
      if (remainingFraction > 0) {
        x += 2 * radius
        const sectionProgress = Math.min(remainingFraction / sectionFraction, 1)
        const startY = y - waveAmplitude
        const targetY = startY + (waveAmplitude * sectionProgress)
        pathParts.push(`L ${x},${targetY}`)
      }

      return pathParts.join(' ')
    }

    /**
     * Generates the complete SVG path for all visible cycles
     */
    const generateWavePath = (phase: number) => {
      const { wavelength, cycles } = paramsRef.current

      if (cycles <= 0) return ''

      const centerY = svgHeight / 2
      const centerX = svgWidth / 2

      // Calculate the total length to draw
      const totalLength = cycles * wavelength

      // Calculate the starting X position (accounting for phase shift)
      // Center the wave horizontally
      const startX = centerX - totalLength / 2 - (phase % wavelength)

      const pathParts: string[] = []

      // Split cycles into integer and fractional parts
      const fullCycles = Math.floor(cycles)
      const partialCycle = cycles - fullCycles

      // Generate full cycles
      for (let i = 0; i < fullCycles; i++) {
        const cycleStartX = startX + (i * wavelength)
        const { path } = generateWavelengthPath(cycleStartX, centerY, i === 0)
        pathParts.push(path)
      }

      // Generate partial cycle if there is one
      if (partialCycle > 0) {
        const cycleStartX = startX + (fullCycles * wavelength)
        const partialPath = generatePartialWavelengthPath(cycleStartX, centerY, partialCycle, fullCycles === 0)
        pathParts.push(partialPath)
      }

      return pathParts.join(' ')
    }

    const animate = (timestamp: number) => {
      const { wavelength, speed } = paramsRef.current

      // Calculate delta time in seconds
      if (lastTimeRef.current === 0) {
        lastTimeRef.current = timestamp
      }
      const deltaTime = (timestamp - lastTimeRef.current) / 1000
      lastTimeRef.current = timestamp

      // Update normalized phase (wavelength-independent)
      // deltaTime ensures consistent motion regardless of refresh rate
      // Multiply by FPS_NORMALIZATION to maintain consistent speed calibrated to 60fps
      normalizedPhaseRef.current += (speed / SPEED_SCALE_FACTOR) * deltaTime * FPS_NORMALIZATION

      // Convert normalized phase to actual phase by multiplying with current wavelength
      const actualPhase = normalizedPhaseRef.current * wavelength

      const newPathData = generateWavePath(actualPhase)
      setPathData(newPathData)

      animationFrameRef.current = requestAnimationFrame(animate)
    }

    // Start animation
    // Reset lastTimeRef to ensure proper delta time calculation on first frame
    lastTimeRef.current = 0
    animationFrameRef.current = requestAnimationFrame(animate)

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current)
      }
    }
  }, [])

  return (
    <div className="wave" ref={containerRef}>
      <svg
        ref={svgRef}
        viewBox={viewBox}
        xmlns="http://www.w3.org/2000/svg"
        style={{ width: '100%', height: '100%' }}
      >
        <path
          d={pathData}
          stroke={isDarkMode ? '#ffffff' : '#000000'}
          strokeWidth={thickness}
          strokeLinecap="round"
          fill="none"
        />
      </svg>
    </div>
  )
}

export default Wave

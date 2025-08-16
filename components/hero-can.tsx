"use client"

import { useRef, useEffect, useState } from "react"
import { Canvas, useFrame } from "@react-three/fiber"
import { Environment, useGLTF } from "@react-three/drei"
import { gsap } from "gsap"
import { ScrollTrigger } from "gsap/ScrollTrigger"
import type * as THREE from "three"

// Register GSAP plugin (client-only)
if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger)
}

/**
 * Key design:
 *  - scrollPercent (0..1 across hero) -> rotationProgress (0..1)  [rotation depends on scroll]
 *  - rotationProgress (0..1) -> spinAngle (rad)                 [spin uses rotationProgress]
 *  - rotationProgress (0..1) -> computedScale                   [scale depends on rotation]
 *  - Locking: when computedScale reaches max, remember rotationProgress and freeze scale until rotationProgress goes below that threshold on backward scroll
 */

// -----------------------------
// Can component (3D)
// -----------------------------
function Can({ baseScale }: { baseScale: number }) {
  const tiltHolderRef = useRef<THREE.Group | null>(null)
  const spinTargetRef = useRef<THREE.Group | null>(null)
  const { scene } = useGLTF("/CAN7h2.gltf")

  // gsap drives this value from 0 -> 1 as the user scrolls the hero container
  const scrollOffset = useRef({ v: 0 })

  // per-frame refs (no React state in useFrame)
  const prevScroll = useRef(0)
  const currentScaleRef = useRef(baseScale)
  const targetScaleRef = useRef(baseScale)
  const reachedMaxAtRotationRef = useRef<number | null>(null) // store rotationProgress where max scale was hit
  const lastBaseScale = useRef(baseScale)

  // Constants - tweakable
  const INITIAL_TILT_X = Math.PI / 2 - 1.8
  const INITIAL_TILT_Z = 1.05
  const ROTATIONS = 1 // how many full rotations we want across rotationProgress 0..1
  const ROTATION_STOP_PERCENT = 0.99 // scrollPercent portion mapped to rotationProgress (0..1)
  const MAX_SCALE_MULTIPLIER = 1.7 // max scale = baseScale * this
  const EPS = 1e-5

  useEffect(() => {
    // initial transform setup
    if (tiltHolderRef.current) {
      tiltHolderRef.current.rotation.x = INITIAL_TILT_X
      tiltHolderRef.current.rotation.z = INITIAL_TILT_Z
      tiltHolderRef.current.position.set(0, -0.4, 0)
      tiltHolderRef.current.scale.set(baseScale, baseScale, baseScale)
      currentScaleRef.current = baseScale
      targetScaleRef.current = baseScale
      lastBaseScale.current = baseScale
      reachedMaxAtRotationRef.current = null
    }

    const heroContainer = document.querySelector(".hero-container")
    if (heroContainer) {
      gsap.to(scrollOffset.current, {
        v: 1,
        scrollTrigger: {
          trigger: heroContainer,
          markers: false, // set true to debug start/end positions
          start: "top top",
          end: "bottom bottom",
          scrub: 2,
        },
      })
    }

    return () => {
      ScrollTrigger.getAll().forEach((t) => t.kill())
    }
  }, [baseScale])

  useFrame((_state, _delta) => {
    // handle responsive baseScale change
    if (lastBaseScale.current !== baseScale) {
      lastBaseScale.current = baseScale
      currentScaleRef.current = baseScale
      targetScaleRef.current = baseScale
      reachedMaxAtRotationRef.current = null
      if (tiltHolderRef.current) tiltHolderRef.current.scale.set(baseScale, baseScale, baseScale)
    }

    if (!tiltHolderRef.current || !spinTargetRef.current) return

    // 1) Scroll percent (0..1) coming from GSAP ScrollTrigger
    const scrollPercent = scrollOffset.current.v

    // 2) Map scrollPercent -> rotationProgress (0..1). This mapping controls how much of the scroll
    //    drives the allowed rotations. E.g. if ROTATION_STOP_PERCENT = 0.8, then first 80% scroll maps to 0..1 rotationProgress.
    const rotationProgress = Math.min(Math.max(scrollPercent / ROTATION_STOP_PERCENT, 0), 1)

    // 3) Rotation: compute the actual spin angle from rotationProgress
    const maxSpinAngle = ROTATIONS * Math.PI * 2 // full radians for ROTATIONS
    const spinAngle = rotationProgress * maxSpinAngle
    // apply rotation directly
    spinTargetRef.current.rotation.y = spinAngle

    // 4) Scale -> now derived purely from rotationProgress (scaling follows rotation)
    //    You can change the mapping function here. Currently linear:
    //    computedScale = baseScale + (maxScale - baseScale) * rotationProgress
    //    so it reaches max scale exactly when rotationProgress === 1.
    const maxPossibleScale = baseScale * MAX_SCALE_MULTIPLIER
    const computedScale = baseScale + (maxPossibleScale - baseScale) * rotationProgress

    // 5) Locking logic:
    //    - If we haven't reached max before, follow computedScale up to max. If we hit max, record rotationProgress and lock scale.
    //    - If locked, keep scale at max until rotationProgress falls below recorded threshold; then unlock and resume following computedScale.
    if (reachedMaxAtRotationRef.current === null) {
      // not locked yet
      targetScaleRef.current = Math.min(computedScale, maxPossibleScale)
      if (targetScaleRef.current >= maxPossibleScale - EPS) {
        // hit max - record rotationProgress threshold (where it first hit max)
        reachedMaxAtRotationRef.current = rotationProgress
        targetScaleRef.current = maxPossibleScale
      }
    } else {
      // already recorded a threshold
      const threshold = reachedMaxAtRotationRef.current
      if (rotationProgress >= (threshold ?? 0) - EPS) {
        // still at/above recorded rotation -> keep locked at max
        targetScaleRef.current = maxPossibleScale
      } else {
        // scrolled back below threshold => unlock and resume following rotation-driven scale
        targetScaleRef.current = Math.min(computedScale, maxPossibleScale)
        reachedMaxAtRotationRef.current = null
      }
    }

    // 6) Smooth lerp currentScale -> targetScale with asymmetric damping for nicer feel
    const upDamping = 0.18
    const downDamping = 0.12
    const damping = targetScaleRef.current > currentScaleRef.current ? upDamping : downDamping
    const lerp = (a: number, b: number, t: number) => a + (b - a) * t
    currentScaleRef.current = lerp(currentScaleRef.current, targetScaleRef.current, damping)

    // apply scale
    tiltHolderRef.current.scale.set(
      currentScaleRef.current,
      currentScaleRef.current,
      currentScaleRef.current
    )

    prevScroll.current = scrollPercent
  })

  return (
    <group ref={tiltHolderRef}>
      <group ref={spinTargetRef}>
        <primitive object={scene} />
      </group>
    </group>
  )
}

// -----------------------------
// Responsive hook
// -----------------------------
function useResponsiveSize() {
  const [screenSize, setScreenSize] = useState({ width: 0, height: 0 })

  useEffect(() => {
    function updateSize() {
      setScreenSize({ width: window.innerWidth, height: window.innerHeight })
    }
    updateSize()
    window.addEventListener("resize", updateSize)
    return () => window.removeEventListener("resize", updateSize)
  }, [])

  const isMobile = screenSize.width < 768
  const isTablet = screenSize.width >= 768 && screenSize.width < 1024
  const isSmallDesktop = screenSize.width >= 1024 && screenSize.width < 1366
  const isDesktop = screenSize.width >= 1024 && screenSize.width < 1440
  const isLargeDesktop = screenSize.width >= 1440

  const textSize = isMobile ? "text-2xl" : isTablet ? "text-4xl" : "text-6xl"
  const canScale = isMobile ? 1.2 : isTablet ? 2.0 : isSmallDesktop ? 2.15 : isDesktop ? 2.8 : isLargeDesktop ? 3.8 : 5

  return { textSize, canScale, isMobile }
}

// -----------------------------
// HeroCan (main)
// -----------------------------
export function HeroCan() {
  const { textSize, canScale, isMobile } = useResponsiveSize()

  return (
    <div className="hero-container relative h-[400vh] w-full overflow-hidden">
      <div className="fixed top-0 left-0 w-full h-screen z-0 bg-gradient-to-b from-red-900 via-red-950 to-black" />

      <div className="fixed top-0 left-[35%] w-full h-screen z-0">
        <Canvas
          camera={{
            position: [-0.5, 3.5, isMobile ? 6 : 5],
            fov: isMobile ? 35 : 45,
          }}
          className="pointer-events-none w-full h-full"
        >
          <ambientLight intensity={0.4} />
          <directionalLight position={[10, 10, 5]} intensity={0.6} />
          <Environment files="/environment-map.hdr" />
          <Can baseScale={canScale} />
        </Canvas>
      </div>

      <div className="fixed top-0 left-0 w-1/2 h-screen z-10 flex items-center justify-start pl-8 md:pl-16">
        <div className="text-left">
          <div
            className={`text-white font-bold ${textSize} leading-tight tracking-tight drop-shadow-2xl`}
            style={{ textShadow: "2px 2px 4px rgba(0,0,0,0.8)" }}
          >
            <div className="font-condensed">WE ARE A LIFESTYLE</div>
            <div className="font-condensed">CHOICE FOR THOSE</div>
            <div className="font-condensed">WHO</div>
            <div className="font-condensed">AIM HIGH</div>
            <div className="font-condensed">EVERY DAY.</div>
          </div>
        </div>
      </div>
    </div>
  )
}

useGLTF.preload("/CAN7h2.gltf")

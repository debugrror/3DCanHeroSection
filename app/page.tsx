"use client"

import { HeroCan } from "@/components/hero-can"

export default function Home() {
  return (
    <main className="min-h-screen">
      <HeroCan />
      {/* Add more content below to enable scrolling */}
      <div className="h-[200vh] bg-gray-900 p-8">
        <h2 className="text-white text-2xl mb-4">Scroll to see the can animation</h2>
        <p className="text-gray-300">
          The can above will roll as you scroll through this content. The more you scroll, the more it rotates while
          maintaining its fixed position and tilt.
        </p>
      </div>
    </main>
  )
}

'use client';

import { useEffect } from 'react';

/**
 * Interactive motion patterns and principles, shown as a homepage section.
 * Styles live in public/motion-lab.css (scoped under .motion-lab) and the demo
 * logic in public/motion-lab.js (wrapped in an IIFE so it can run on each mount).
 */
export function MotionLab() {
  useEffect(() => {
    const script = document.createElement('script');
    script.src = '/motion-lab.js';
    script.async = true;
    document.body.appendChild(script);
    return () => {
      script.remove();
    };
  }, []);

  return (
    <>
      <link rel="stylesheet" href="/motion-lab.css" />
      <div id="motion-lab" className="motion-lab rounded-[28px]">
        <header>
          <h1>Motion patterns and principles</h1>
          <p className="sub">Each card is a small working demo. Click, tap, hover or drag inside the boxes. The first 13 are interaction patterns; the next 19 are motion principles.</p>
        </header>

        <h2>Interaction patterns</h2>
        <section className="grid" id="interactions" />

        <h2>Principles of motion</h2>
        <section className="grid" id="principles" />
      </div>
    </>
  );
}

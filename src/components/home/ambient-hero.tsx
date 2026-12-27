/**
 * Ambient homepage hero background: emerald aurora drift, fine grid, glow particles and a slow scan light.
 * Pure CSS transforms (GPU friendly). All motion stops under prefers-reduced-motion via globals.css.
 */

const PARTICLES = [
  { left: '8%', top: '22%', size: 3, delay: '0s', duration: '9s' },
  { left: '18%', top: '68%', size: 2, delay: '1.4s', duration: '11s' },
  { left: '31%', top: '12%', size: 2, delay: '2.2s', duration: '10s' },
  { left: '44%', top: '78%', size: 3, delay: '0.6s', duration: '12s' },
  { left: '57%', top: '18%', size: 2, delay: '1.9s', duration: '9.5s' },
  { left: '66%', top: '62%', size: 2, delay: '0.3s', duration: '11.5s' },
  { left: '78%', top: '30%', size: 3, delay: '2.6s', duration: '10.5s' },
  { left: '88%', top: '74%', size: 2, delay: '1.1s', duration: '12.5s' },
  { left: '94%', top: '16%', size: 2, delay: '0.8s', duration: '9.8s' },
];

export function AmbientHero() {
  return (
    <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden" aria-hidden="true">
      <div className="grid-pattern radial-fade absolute inset-0 opacity-70" />
      <div className="hero-aurora hero-aurora-a" />
      <div className="hero-aurora hero-aurora-b" />
      <div className="hero-aurora hero-aurora-c" />
      <div className="hero-scan" />
      {PARTICLES.map((particle, index) => (
        <span
          key={index}
          className="hero-particle"
          style={{
            left: particle.left,
            top: particle.top,
            width: particle.size,
            height: particle.size,
            animationDelay: particle.delay,
            animationDuration: particle.duration,
          }}
        />
      ))}
    </div>
  );
}

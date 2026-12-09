import React from 'react';

interface CelestialBackdropProps {
  enabled: boolean;
  animationsEnabled: boolean;
}

const STAR_COORDS = [
  { left: '7%', top: '14%', size: 2, delay: '0s', tint: '#FFFFFF' },
  { left: '14%', top: '42%', size: 1.5, delay: '1.1s', tint: '#BAE6FD' },
  { left: '22%', top: '8%', size: 2.2, delay: '2.3s', tint: '#F8FAFC' },
  { left: '31%', top: '28%', size: 1.5, delay: '0.7s', tint: '#DDD6FE' },
  { left: '44%', top: '11%', size: 2, delay: '3.1s', tint: '#FFFFFF' },
  { left: '56%', top: '19%', size: 1.5, delay: '1.8s', tint: '#BAE6FD' },
  { left: '68%', top: '9%', size: 2.5, delay: '0.4s', tint: '#FFFFFF' },
  { left: '79%', top: '26%', size: 1.5, delay: '2.7s', tint: '#DDD6FE' },
  { left: '89%', top: '15%', size: 2, delay: '1.4s', tint: '#BAE6FD' },
  { left: '93%', top: '48%', size: 1.8, delay: '3.6s', tint: '#FFFFFF' },
  { left: '11%', top: '76%', size: 1.8, delay: '2.1s', tint: '#DDD6FE' },
  { left: '27%', top: '84%', size: 1.5, delay: '0.9s', tint: '#FFFFFF' },
  { left: '61%', top: '82%', size: 2, delay: '2.9s', tint: '#BAE6FD' },
  { left: '84%', top: '74%', size: 1.8, delay: '1.6s', tint: '#FFFFFF' },
];

export const CelestialBackdrop: React.FC<CelestialBackdropProps> = ({
  enabled,
  animationsEnabled,
}) => {
  if (!enabled) return null;

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 z-0 overflow-hidden select-none ${
        animationsEnabled ? '' : 'celestial-no-motion'
      }`}
    >
      {/* Distant cosmic silver nebula halos */}
      <div
        className="absolute -top-44 left-1/2 -translate-x-1/2 w-[920px] h-[420px] rounded-full opacity-45 blur-3xl"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(226,232,240,0.12) 0%, rgba(186,230,253,0.06) 42%, transparent 72%)',
        }}
      />
      <div
        className="absolute bottom-[-220px] -right-40 w-[680px] h-[520px] rounded-full opacity-35 blur-3xl"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(221,214,254,0.09) 0%, rgba(148,163,184,0.05) 45%, transparent 72%)',
        }}
      />

      {/* Precision astral orbital geometry */}
      <svg
        viewBox="0 0 1200 800"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full opacity-[0.09]"
      >
        <defs>
          <linearGradient id="celestialOrbitGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.8" />
            <stop offset="50%" stopColor="#BAE6FD" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#DDD6FE" stopOpacity="0.15" />
          </linearGradient>
        </defs>
        <circle
          cx="600"
          cy="180"
          r="380"
          fill="none"
          stroke="url(#celestialOrbitGrad)"
          strokeWidth="0.8"
          strokeDasharray="3 7"
        />
        <circle
          cx="600"
          cy="180"
          r="540"
          fill="none"
          stroke="url(#celestialOrbitGrad)"
          strokeWidth="0.6"
        />
        <line
          x1="120"
          y1="0"
          x2="1080"
          y2="800"
          stroke="url(#celestialOrbitGrad)"
          strokeWidth="0.5"
          opacity="0.35"
        />
      </svg>

      {/* Sparse twinkling starfield particles */}
      {STAR_COORDS.map((star, idx) => (
        <span
          key={idx}
          className="celestial-star-dot absolute rounded-full"
          style={{
            left: star.left,
            top: star.top,
            width: `${star.size}px`,
            height: `${star.size}px`,
            backgroundColor: star.tint,
            boxShadow: `0 0 ${star.size * 3.5}px ${star.tint}`,
            animationDelay: star.delay,
          }}
        />
      ))}
    </div>
  );
};

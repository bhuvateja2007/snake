import React from 'react';

export const ChromaEmblemIcon: React.FC<{className?: string}> = ({
  className = 'w-16 h-16',
}) => (
  <svg
    viewBox="0 0 128 128"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true">
    <rect
      x="6"
      y="6"
      width="116"
      height="116"
      rx="28"
      fill="#0f172a"
      stroke="#334155"
      strokeWidth="3"
    />
    <path
      d="M30 88 H56 Q68 88 68 76 V56 Q68 44 80 44 H86"
      stroke="#020617"
      strokeWidth="20"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M30 88 H56 Q68 88 68 76 V56 Q68 44 80 44 H86"
      stroke="url(#emblemSnake)"
      strokeWidth="15"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <rect
      x="76"
      y="32"
      width="24"
      height="24"
      rx="10"
      fill="#fbbf24"
      stroke="#020617"
      strokeWidth="3"
    />
    <circle cx="91" cy="40" r="2.8" fill="#ffffff" />
    <circle cx="92" cy="40" r="1.4" fill="#020617" />
    <circle cx="91" cy="49" r="2.8" fill="#ffffff" />
    <circle cx="92" cy="49" r="1.4" fill="#020617" />
    <circle cx="38" cy="44" r="11" fill="#f43f5e" opacity="0.25" />
    <circle
      cx="38"
      cy="44"
      r="7.5"
      fill="#f43f5e"
      stroke="#020617"
      strokeWidth="2.5"
    />
    <ellipse
      cx="42"
      cy="35"
      rx="3.5"
      ry="1.8"
      transform="rotate(-30 42 35)"
      fill="#34d399"
    />
    <defs>
      <linearGradient id="emblemSnake" x1="30" y1="88" x2="86" y2="44">
        <stop offset="0%" stopColor="#10b981" />
        <stop offset="55%" stopColor="#06b6d4" />
        <stop offset="100%" stopColor="#f59e0b" />
      </linearGradient>
    </defs>
  </svg>
);

export const TrophySvgIcon: React.FC<{className?: string}> = ({
  className = 'w-4 h-4',
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true">
    <path
      d="M7 4h10v5a5 5 0 0 1-10 0V4Z"
      fill="#fbbf24"
      stroke="#92400e"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <path
      d="M7 6H4.5a1.5 1.5 0 0 0-1.5 1.5V8a3 3 0 0 0 3 3h1.2M17 6h2.5A1.5 1.5 0 0 1 21 7.5V8a3 3 0 0 1-3 3h-1.2"
      stroke="#fbbf24"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
    <path
      d="M12 14v4M8.5 20h7"
      stroke="#fbbf24"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
);

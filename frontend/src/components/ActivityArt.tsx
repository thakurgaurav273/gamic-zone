import { useId } from 'react';
import { cn } from '@/lib/utils';

export type ArtKind = 'snooker' | 'console' | 'racing' | 'other';

export function artKindFor(type?: string, name?: string): ArtKind {
  const t = `${type || ''} ${name || ''}`.toLowerCase();
  if (t.includes('snooker') || t.includes('pool') || t.includes('billiard')) return 'snooker';
  if (t.includes('playstation') || t.includes('ps5') || t.includes('ps4') || t.includes('xbox') || t.includes('console') || t.includes('gaming')) return 'console';
  if (t.includes('racing') || t.includes('race') || t.includes('kart') || t.includes('sim')) return 'racing';
  return 'other';
}

/* Each activity is lit by its own lamp, inside the same warm charcoal room: baize green for snooker,
   screen-light teal with the cyan LED for consoles, ember for racing, a desk lamp for anything else. */
const ROOM = '#161513';
const HUES: Record<ArtKind, { a: string; b: string; line: string }> = {
  snooker: { a: '#155443', b: ROOM, line: '#8FE3C4' },
  console: { a: '#0F4048', b: ROOM, line: '#66FEFF' },
  racing: { a: '#7A3410', b: ROOM, line: '#F0A65B' },
  other: { a: '#4A3520', b: ROOM, line: '#E3A35B' },
};

interface ActivityArtProps {
  kind: ArtKind;
  className?: string;
}

/**
 * Generated key art for an activity. Pure SVG: no images to load, sharp at any size,
 * works the same in light and dark mode.
 */
export function ActivityArt({ kind, className }: ActivityArtProps) {
  const uid = useId().replace(/:/g, '');
  const h = HUES[kind];

  return (
    <svg
      viewBox="0 0 400 225"
      preserveAspectRatio="xMidYMid slice"
      className={cn('block h-full w-full', className)}
      aria-hidden
    >
      <defs>
        <radialGradient id={`g${uid}`} cx="78%" cy="20%" r="95%">
          <stop offset="0%" stopColor={h.a} stopOpacity="0.95" />
          <stop offset="60%" stopColor={h.b} stopOpacity="1" />
        </radialGradient>
        <linearGradient id={`f${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="35%" stopColor={ROOM} stopOpacity="0" />
          <stop offset="100%" stopColor={ROOM} stopOpacity="0.92" />
        </linearGradient>
      </defs>

      <rect width="400" height="225" fill={`url(#g${uid})`} />

      {kind === 'snooker' && <SnookerArt line={h.line} />}
      {kind === 'console' && <ConsoleArt line={h.line} />}
      {kind === 'racing' && <RacingArt line={h.line} />}
      {kind === 'other' && <GridArt line={h.line} />}

      <rect width="400" height="225" fill={`url(#f${uid})`} />
    </svg>
  );
}

function SnookerArt({ line }: { line: string }) {
  // A rack of 15 reds, seen from above, with a cue ball and cue line
  const r = 13;
  const balls: { x: number; y: number }[] = [];
  const apexX = 228;
  const apexY = 60;
  for (let row = 0; row < 5; row++) {
    for (let i = 0; i <= row; i++) {
      balls.push({ x: apexX + row * r * 1.75, y: apexY + (i - row / 2) * r * 2.02 + row * 0 });
    }
  }
  return (
    <g>
      <rect x="18" y="18" width="364" height="189" rx="14" fill="none" stroke={line} strokeOpacity="0.16" strokeWidth="1.5" />
      <line x1="150" y1="18" x2="150" y2="207" stroke={line} strokeOpacity="0.12" />
      <path d="M150 82 A30 30 0 0 0 150 142" fill="none" stroke={line} strokeOpacity="0.12" />
      {balls.map((b, i) => (
        <g key={i} transform={`translate(${b.x} ${b.y + 52})`}>
          <circle r={r} fill="#E0344A" fillOpacity="0.9" />
          <circle r={r * 0.32} cx={-r * 0.35} cy={-r * 0.38} fill="#fff" fillOpacity="0.45" />
        </g>
      ))}
      <g transform="translate(120 112)">
        <circle r={r} fill="#F4F1FF" fillOpacity="0.95" />
        <circle r={r * 0.32} cx={-r * 0.35} cy={-r * 0.38} fill="#fff" />
      </g>
      <line x1="24" y1="178" x2="104" y2="122" stroke="#E8C489" strokeOpacity="0.7" strokeWidth="5" strokeLinecap="round" />
      <line x1="104" y1="122" x2="230" y2="112" stroke={line} strokeOpacity="0.35" strokeDasharray="2 6" strokeWidth="1.5" />
    </g>
  );
}

function ConsoleArt({ line }: { line: string }) {
  // Abstract pad: a large rounded silhouette cropped off the right edge, with sticks and a d-pad
  return (
    <g>
      {Array.from({ length: 9 }).map((_, row) =>
        Array.from({ length: 16 }).map((__, col) => (
          <circle key={`${row}-${col}`} cx={14 + col * 26} cy={14 + row * 26} r="1.2" fill={line} fillOpacity="0.14" />
        )),
      )}
      <path
        d="M196 64 C226 44 360 44 390 64 C420 86 436 178 408 196 C388 210 366 186 348 162 L238 162 C220 186 198 210 178 196 C150 178 166 86 196 64 Z"
        fill={line}
        fillOpacity="0.07"
        stroke={line}
        strokeOpacity="0.45"
        strokeWidth="1.5"
      />
      <circle cx="252" cy="126" r="17" fill="none" stroke={line} strokeOpacity="0.6" strokeWidth="1.5" />
      <circle cx="330" cy="126" r="17" fill="none" stroke={line} strokeOpacity="0.6" strokeWidth="1.5" />
      <path d="M222 86 h10 v-10 h10 v10 h10 v10 h-10 v10 h-10 v-10 h-10 Z" fill={line} fillOpacity="0.5" />
      <circle cx="352" cy="84" r="5" fill={line} fillOpacity="0.55" />
      <circle cx="366" cy="96" r="5" fill={line} fillOpacity="0.55" />
      <circle cx="338" cy="96" r="5" fill={line} fillOpacity="0.55" />
      <circle cx="352" cy="108" r="5" fill={line} fillOpacity="0.55" />
    </g>
  );
}

function RacingArt({ line }: { line: string }) {
  // Track in perspective running to a vanishing point, with a kerb and speed streaks
  const vx = 300;
  const vy = 70;
  return (
    <g>
      <path d={`M${vx} ${vy} L60 225 L420 225 Z`} fill="#000" fillOpacity="0.25" />
      <path d={`M${vx} ${vy} L60 225`} stroke={line} strokeOpacity="0.55" strokeWidth="2" />
      <path d={`M${vx} ${vy} L420 225`} stroke={line} strokeOpacity="0.55" strokeWidth="2" />
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const t1 = 0.2 + i * 0.15;
        const t2 = t1 + 0.07;
        const p = (t: number) => ({ x: vx + (240 - vx) * t, y: vy + (225 - vy) * t });
        const a = p(t1);
        const b = p(t2);
        return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={line} strokeOpacity="0.8" strokeWidth={1 + i * 0.9} strokeLinecap="round" />;
      })}
      {Array.from({ length: 10 }).map((_, i) => {
        const t = 0.15 + i * 0.09;
        const x = vx + (60 - vx) * t;
        const y = vy + (225 - vy) * t;
        return <rect key={i} x={x - 6 - i} y={y - 2} width={8 + i * 1.6} height={3 + i * 0.5} fill={i % 2 ? '#fff' : '#E0344A'} fillOpacity="0.55" />;
      })}
      {[40, 70, 96, 130].map((y, i) => (
        <line key={y} x1={10 + i * 8} y1={y} x2={120 + i * 22} y2={y} stroke={line} strokeOpacity={0.12 + i * 0.05} strokeWidth="1.5" strokeLinecap="round" />
      ))}
    </g>
  );
}

function GridArt({ line }: { line: string }) {
  return (
    <g>
      {Array.from({ length: 12 }).map((_, i) => (
        <line key={`v${i}`} x1={i * 36} y1="0" x2={i * 36} y2="225" stroke={line} strokeOpacity="0.08" />
      ))}
      {Array.from({ length: 7 }).map((_, i) => (
        <line key={`h${i}`} x1="0" y1={i * 36} x2="400" y2={i * 36} stroke={line} strokeOpacity="0.08" />
      ))}
      <circle cx="300" cy="80" r="44" fill="none" stroke={line} strokeOpacity="0.4" strokeWidth="1.5" />
    </g>
  );
}

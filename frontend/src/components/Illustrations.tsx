/** Original line-art illustration set. One style: plum hairlines (1.5px), soft phase-tinted fills, gold accents. */
import { motion, useReducedMotion } from "framer-motion";
import type { ReactNode } from "react";

const ink = "rgb(var(--ink))";
const gold = "rgb(var(--gold))";
const soft = "rgb(var(--soft))";
const accent = "rgb(var(--accent))";
const glow = "rgb(var(--glow))";
const line = { fill: "none", stroke: ink, strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export function BrandMark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="Period Queen">
      <defs><linearGradient id="bm" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#F4E3C2" /><stop offset="1" stopColor="#E3A9B6" /></linearGradient></defs>
      <path d="M43 20a22 22 0 1 0 8 27 17.5 17.5 0 0 1-8-27z" fill="url(#bm)" stroke={ink} strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M26 21l6-14 8 9 8-9 6 14z" fill={gold} stroke={ink} strokeWidth="1.4" strokeLinejoin="round" />
      <circle cx="32" cy="6.5" r="1.8" fill={ink} /><circle cx="48" cy="6.5" r="1.8" fill={ink} /><circle cx="40" cy="15" r="1.4" fill="#F4E3C2" stroke={ink} strokeWidth="1" />
      <path d="M22 44c3 3 8 4 12 2" {...line} strokeWidth="1" opacity=".5" />
    </svg>
  );
}

export function Bow({ size = 28, color = accent }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size * 0.7} viewBox="0 0 40 28" aria-hidden="true">
      <path d="M20 14C14 4 4 2 3 8c-1 7 8 10 17 6zM20 14c6-10 16-12 17-6 1 7-8 10-17 6z" fill={color} fillOpacity=".25" stroke={ink} strokeWidth="1.3" strokeLinejoin="round" />
      <circle cx="20" cy="14" r="3.2" fill={color} stroke={ink} strokeWidth="1.3" />
      <path d="M18 17l-4 8M22 17l4 8" {...line} strokeWidth="1.3" />
    </svg>
  );
}

export function Sprig({ size = 120, flip = false, className = "" }: { size?: number; flip?: boolean; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden="true" className={className} style={flip ? { transform: "scaleX(-1)" } : undefined}>
      <path d="M20 112C30 80 50 50 90 14" {...line} />
      {[[34, 92, -30], [44, 74, 160], [56, 58, -30], [68, 42, 160], [80, 28, -30]].map(([x, y, r], i) => (
        <path key={i} d="M0 0c8-2 14-8 15-16-8 0-14 6-15 16z" transform={`translate(${x} ${y}) rotate(${r})`} fill={i % 2 ? soft : glow} fillOpacity=".8" stroke={ink} strokeWidth="1.2" strokeLinejoin="round" />
      ))}
      <g transform="translate(92 12)"><circle r="3" fill={gold} stroke={ink} strokeWidth="1" />{[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cx="0" cy="-7" rx="3" ry="5" transform={`rotate(${a})`} fill={accent} fillOpacity=".35" stroke={ink} strokeWidth="1" />)}</g>
    </svg>
  );
}

/** Moon glyphs double as colour-independent phase markers. */
export function PhaseGlyph({ phase, size = 18 }: { phase: string; size?: number }) {
  const c = 10;
  const body = <circle cx={c} cy={c} r="7" fill="none" stroke="currentColor" strokeWidth="1.5" />;
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
      {body}
      {phase === "menstrual" && <circle cx={c} cy={c} r="7" fill="currentColor" />}
      {phase === "follicular" && <path d="M10 3a7 7 0 0 0 0 14 4 7 0 0 1 0-14z" fill="currentColor" />}
      {phase === "ovulatory" && <><circle cx={c} cy={c} r="3.2" fill="currentColor" />{[0, 60, 120, 180, 240, 300].map((a) => <path key={a} d="M10 0.6v1.8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" transform={`rotate(${a} 10 10)`} />)}</>}
      {phase === "luteal" && <path d="M10 3a7 7 0 0 1 0 14 4 7 0 0 0 0-14z" fill="currentColor" />}
    </svg>
  );
}

function Arch({ children, size = 200 }: { children: ReactNode; size?: number }) {
  return (
    <svg width={size} height={size * 1.15} viewBox="0 0 200 230" role="img" aria-hidden="true">
      <defs><linearGradient id="archfill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={glow} stopOpacity=".7" /><stop offset="1" stopColor={soft} stopOpacity=".9" /></linearGradient></defs>
      <path d="M20 224V100a80 80 0 0 1 160 0v124z" fill="url(#archfill)" stroke={gold} strokeWidth="1.5" />
      <path d="M32 218V102a68 68 0 0 1 136 0v116z" fill="none" stroke={gold} strokeWidth=".7" strokeDasharray="2 4" />
      {children}
    </svg>
  );
}

const Moon = ({ x = 100, y = 90, r = 34 }) => <path transform={`translate(${x - 50} ${y - 50}) scale(${r / 34})`} d="M62 22a34 34 0 1 0 12 42 27 27 0 0 1-12-42z" fill="#F4E3C2" stroke={ink} strokeWidth="1.5" strokeLinejoin="round" />;
const Stars = () => <g fill={gold}>{[[52, 70, 2], [150, 62, 2.4], [140, 130, 1.8], [60, 140, 1.8]].map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} />)}</g>;

export type SceneName = "tower" | "welcome" | "privacy" | "you" | "cycle" | "health" | "look" | "done" | "calendar" | "chart" | "chat" | "glow" | "routine";

export function Scene({ name, size = 200 }: { name: SceneName; size?: number }) {
  return (
    <Arch size={size}>
      <Stars />
      {name === "tower" && <><g transform="translate(34 34) scale(.68)"><TowerArt animate /></g><g transform="translate(112 112) scale(.5)"><WandererArt /></g></>}
      {name === "welcome" && <><Moon y={96} /><path d="M80 66l9-14 11 10 11-10 9 14z" fill={gold} stroke={ink} strokeWidth="1.4" strokeLinejoin="round" /><g transform="translate(34 150)"><Sprig size={70} /></g><g transform="translate(96 150)"><Sprig size={70} flip /></g></>}
      {name === "privacy" && <><rect x="70" y="100" width="60" height="50" rx="12" fill="#FFFDF9" stroke={ink} strokeWidth="1.5" /><path d="M82 100V88a18 18 0 0 1 36 0v12" {...line} /><circle cx="100" cy="124" r="5" fill={gold} stroke={ink} strokeWidth="1.2" /><path d="M100 129v8" {...line} /><g transform="translate(36 160)"><Sprig size={60} /></g></>}
      {name === "you" && <g transform="translate(100 112)"><circle r="12" fill={gold} stroke={ink} strokeWidth="1.5" />{[0, 45, 90, 135, 180, 225, 270, 315].map((a) => <ellipse key={a} cx="0" cy="-27" rx="11" ry="17" transform={`rotate(${a})`} fill={accent} fillOpacity=".3" stroke={ink} strokeWidth="1.4" />)}</g>}
      {name === "cycle" && <g transform="translate(100 110)"><circle r="44" fill="none" stroke={ink} strokeWidth="1.5" strokeDasharray="1 7" strokeLinecap="round" />{["menstrual", "follicular", "ovulatory", "luteal"].map((p, i) => <g key={p} transform={`rotate(${i * 90}) translate(0 -44)`}><circle r="11" fill="#FFFDF9" stroke={ink} strokeWidth="1.3" /><g transform="translate(-9 -9)" color={ink}><PhaseGlyph phase={p} size={18} /></g></g>)}<Moon x={0} y={0} r={18} /></g>}
      {name === "health" && <><Sprig size={110} /><g transform="translate(60 130)"><Bow size={46} /></g></>}
      {name === "look" && <g>{[[70, 100, "#E9B4BF"], [100, 84, "#C9B9E8"], [130, 100, "#F0CBA6"], [85, 132, "#CDAACB"], [115, 132, "#F4E3C2"]].map(([x, y, c], i) => <circle key={i} cx={x as number} cy={y as number} r="19" fill={c as string} stroke={ink} strokeWidth="1.4" />)}</g>}
      {name === "done" && <><path d="M62 118l12-30 14 18 12-26 12 26 14-18 12 30z" fill={gold} stroke={ink} strokeWidth="1.5" strokeLinejoin="round" /><rect x="62" y="120" width="76" height="9" rx="3" fill={accent} fillOpacity=".5" stroke={ink} strokeWidth="1.3" /><g transform="translate(76 40)"><Bow size={48} /></g></>}
      {name === "calendar" && <><rect x="58" y="76" width="84" height="76" rx="12" fill="#FFFDF9" stroke={ink} strokeWidth="1.5" /><path d="M58 98h84M80 68v14M120 68v14" {...line} />{[0, 1, 2, 3, 4, 5].map((i) => <circle key={i} cx={74 + (i % 3) * 26} cy={116 + Math.floor(i / 3) * 22} r="4" fill={i === 4 ? accent : "none"} stroke={ink} strokeWidth="1.2" strokeDasharray={i === 4 ? undefined : "2 2"} />)}</>}
      {name === "chart" && <><path d="M54 150h96" {...line} />{[[66, 40], [88, 62], [110, 28], [132, 52]].map(([x, h], i) => <rect key={i} x={x - 8} y={150 - h} width="16" height={h} rx="6" fill={i % 2 ? soft : glow} stroke={ink} strokeWidth="1.3" />)}<path d="M58 104c20-14 34 6 52-8s30 0 40-12" fill="none" stroke={gold} strokeWidth="1.5" strokeDasharray="3 4" strokeLinecap="round" /></>}
      {name === "chat" && <><path d="M54 80h72a12 12 0 0 1 12 12v22a12 12 0 0 1-12 12H90l-16 12v-12h-20a12 12 0 0 1-12-12V92a12 12 0 0 1 12-12z" transform="translate(4 0)" fill="#FFFDF9" stroke={ink} strokeWidth="1.5" strokeLinejoin="round" /><path d="M76 98h50M76 112h32" {...line} opacity=".6" /><g transform="translate(100 128)"><Moonie size={58} mood="sleepy" /></g></>}
      {name === "glow" && <><rect x="72" y="98" width="56" height="48" rx="14" fill="#FFFDF9" stroke={ink} strokeWidth="1.5" /><rect x="76" y="82" width="48" height="18" rx="6" fill={gold} fillOpacity=".7" stroke={ink} strokeWidth="1.5" /><path d="M86 118c8 6 20 6 28 0" {...line} opacity=".6" /><g transform="translate(120 56)"><Sprig size={54} /></g></>}
      {name === "routine" && <><rect x="62" y="74" width="76" height="82" rx="12" fill="#FFFDF9" stroke={ink} strokeWidth="1.5" />{[0, 1, 2].map((i) => <g key={i}><circle cx="78" cy={96 + i * 22} r="6" fill={i === 0 ? accent : "none"} stroke={ink} strokeWidth="1.3" /><path d="M92 96h34" transform={`translate(0 ${i * 22})`} {...line} opacity=".6" /></g>)}</>}
    </Arch>
  );
}


/** Original character: a soft round moon with a bow. Decorative (aria-hidden); not based on any existing character. */
export function Moonie({ size = 56, mood = "happy" }: { size?: number; mood?: "happy" | "sleepy" }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs><radialGradient id="mn" cx=".35" cy=".3" r=".9"><stop offset="0" stopColor="#FFF8EA" /><stop offset="1" stopColor="#F4E3C2" /></radialGradient></defs>
      <circle cx="32" cy="35" r="23" fill="url(#mn)" stroke={ink} strokeWidth="1.6" />
      <path d="M13 28a23 23 0 0 1 8-9" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" opacity=".8" />
      {mood === "happy" ? <><path d="M21 34q3-4 6 0M37 34q3-4 6 0" {...line} strokeWidth="1.8" /><path d="M28 42q4 4 8 0" {...line} strokeWidth="1.6" /></> : <><path d="M21 35h6M37 35h6" {...line} strokeWidth="1.8" /><circle cx="32" cy="43" r="1.8" fill={ink} /></>}
      <ellipse cx="19" cy="41" rx="4" ry="2.6" fill={accent} opacity=".4" /><ellipse cx="45" cy="41" rx="4" ry="2.6" fill={accent} opacity=".4" />
      <g transform="translate(40 4) rotate(12)"><path d="M10 10C6 3 0 2 -1 6c-1 5 5 7 11 4zM10 10c4-7 10-8 11-4 1 5-5 7-11 4z" fill={accent} fillOpacity=".55" stroke={ink} strokeWidth="1.3" strokeLinejoin="round" /><circle cx="10" cy="10" r="2.6" fill={gold} stroke={ink} strokeWidth="1.1" /></g>
    </svg>
  );
}

export function Sparkle({ size = 14, className = "", delay = 0 }: { size?: number; className?: string; delay?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" className={`pq-twinkle ${className}`} style={{ animationDelay: `${delay}s` }}>
      <path d="M10 0c.7 5.5 4.5 9.3 10 10-5.5.7-9.3 4.5-10 10-.7-5.5-4.5-9.3-10-10C5.5 9.3 9.3 5.5 10 0z" fill={gold} />
    </svg>
  );
}

/** Original tower with a golden braid flowing down from the window. The braid draws itself once (static when motion is reduced). */
export function TowerArt({ animate = true }: { animate?: boolean }) {
  const reduce = useReducedMotion();
  const draw = animate && !reduce;
  const braid = "M82 70C70 88 96 104 80 124S70 150 82 168 90 186 84 196";
  const anim = draw ? { initial: { pathLength: 0 }, animate: { pathLength: 1 }, transition: { duration: 2.6, ease: "easeInOut" as const, delay: 0.3 } } : {};
  return (
    <>
      <defs>
        <linearGradient id="tw" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#F3E7E4" /><stop offset="1" stopColor="#E3D2D6" /></linearGradient>
        <radialGradient id="win" cx=".5" cy=".5" r=".7"><stop offset="0" stopColor="#FFF1C9" /><stop offset="1" stopColor="#F0CBA6" /></radialGradient>
      </defs>
      <path d="M118 22a16 16 0 1 0 6 20 12.5 12.5 0 0 1-6-20z" fill="#F4E3C2" stroke={ink} strokeWidth="1.3" strokeLinejoin="round" />
      {[[22, 40, 1.8], [38, 18, 1.4], [138, 70, 1.6], [24, 96, 1.4], [142, 112, 1.3]].map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill={gold} />)}
      <ellipse cx="80" cy="198" rx="62" ry="9" fill={glow} opacity=".55" />
      <path d="M62 72h36l4 126H58z" fill="url(#tw)" stroke={ink} strokeWidth="1.5" strokeLinejoin="round" />
      {[96, 118, 140, 162, 184].map((y) => <path key={y} d={`M${60 - (y - 72) * 0.03} ${y}h${40 + (y - 72) * 0.06}`} {...line} strokeWidth=".7" opacity=".35" />)}
      <path d="M56 74h48L80 30z" fill={accent} fillOpacity=".75" stroke={ink} strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M80 30V14" {...line} /><path d="M80 14l12 4-12 5z" fill={gold} stroke={ink} strokeWidth="1.1" strokeLinejoin="round" />
      <path d="M70 100v-9a10 10 0 0 1 20 0v9z" fill="url(#win)" stroke={ink} strokeWidth="1.4" />
      <path d="M74 198v-18a6 6 0 0 1 12 0v18z" fill={soft} stroke={ink} strokeWidth="1.2" />
      <path d="M58 72h44" {...line} strokeWidth="2.4" />
      <motion.path d={braid} fill="none" stroke={gold} strokeWidth="8" strokeLinecap="round" {...anim} />
      <motion.path d={braid} fill="none" stroke="#EBD7A4" strokeWidth="2.2" strokeLinecap="round" strokeDasharray="3 6" opacity=".95" {...anim} />
      <g transform="translate(84 192) rotate(-8)"><Bow size={26} /></g>
      <g transform="translate(26 176)"><circle r="3" fill={gold} stroke={ink} strokeWidth="1" />{[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cx="0" cy="-6" rx="2.6" ry="4.4" transform={`rotate(${a})`} fill={accent} fillOpacity=".4" stroke={ink} strokeWidth=".9" />)}</g>
      <g transform="translate(134 182) scale(.8)"><circle r="3" fill={gold} stroke={ink} strokeWidth="1" />{[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cx="0" cy="-6" rx="2.6" ry="4.4" transform={`rotate(${a})`} fill={soft} stroke={ink} strokeWidth=".9" />)}</g>
    </>
  );
}

/** Original character: a lantern-carrying traveler in a feathered hat and rose cloak. Decorative; not based on any existing character. */
export function WandererArt() {
  return (
    <>
      <defs><radialGradient id="lan" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#FFF1C9" stopOpacity=".95" /><stop offset="1" stopColor="#F0CBA6" stopOpacity="0" /></radialGradient></defs>
      <circle cx="8" cy="36" r="15" fill="url(#lan)" />
      <path d="M22 100v8M38 100v8" {...line} strokeWidth="3.2" />
      <path d="M17 108h10M33 108h10" {...line} strokeWidth="3.2" />
      <path d="M15 46c-6 4-9 20-8 40h46c1-20-2-36-8-40z" fill={accent} fillOpacity=".5" stroke={ink} strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M24 46l6 12 6-12" {...line} strokeWidth="1.2" />
      <path d="M44 48L18 92" {...line} stroke={gold} strokeWidth="2" />
      <rect x="36" y="82" width="14" height="11" rx="3" fill="#F4E3C2" stroke={ink} strokeWidth="1.3" />
      <path d="M17 54c-5-2-9-8-10-14" {...line} strokeWidth="2.6" />
      <path d="M3 33a4 4 0 0 1 8 0" {...line} strokeWidth="1.2" />
      <rect x="2.5" y="33" width="9" height="11" rx="2" fill="#FFF1C9" stroke={ink} strokeWidth="1.3" />
      <path d="M7 36v5" {...line} stroke={gold} strokeWidth="1.2" />
      <circle cx="30" cy="31" r="11" fill="#FFF3DE" stroke={ink} strokeWidth="1.5" />
      <path d="M25 32q1.5-2 3 0M33 32q1.5-2 3 0M27 37q3 3 6 0" {...line} strokeWidth="1.3" />
      <ellipse cx="23" cy="36" rx="2.6" ry="1.8" fill={accent} opacity=".4" /><ellipse cx="37" cy="36" rx="2.6" ry="1.8" fill={accent} opacity=".4" />
      <ellipse cx="30" cy="23" rx="18" ry="4.2" fill={soft} stroke={ink} strokeWidth="1.4" />
      <path d="M20 23c0-9 4-13 10-13s10 4 10 13z" fill={accent} fillOpacity=".75" stroke={ink} strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M20 21h20" {...line} stroke={gold} strokeWidth="2.2" />
      <path d="M38 14c6-8 14-9 17-6-4 0-6 3-8 6-2 3-5 4-9 0z" fill={glow} stroke={ink} strokeWidth="1.1" strokeLinejoin="round" />
    </>
  );
}

export function Tower({ size = 150, animate = true, withTraveler = true }: { size?: number; animate?: boolean; withTraveler?: boolean }) {
  const w = withTraveler ? 235 : 160;
  return (
    <svg width={(size * w) / 160} height={size * 1.28} viewBox={`0 0 ${w} 205`} role="img" aria-label={withTraveler ? "a tower with a golden braid and a lantern-carrying traveler" : "a tower with a golden braid"}>
      <TowerArt animate={animate} />
      {withTraveler && <g transform="translate(150 92) scale(.95)"><WandererArt /></g>}
    </svg>
  );
}

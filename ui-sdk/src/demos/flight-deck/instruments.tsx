import type { ReactNode } from "react";
import { Readout } from "./readout";

const polar = (deg: number, r: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [Math.cos(a) * r, Math.sin(a) * r] as const;
};

const arc = (from: number, to: number, r: number) => {
  const [x1, y1] = polar(from, r);
  const [x2, y2] = polar(to, r);
  return `M ${x1} ${y1} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x2} ${y2}`;
};

function Ticks({ from, to, count, r, len, width, every, color = "#f3efe4" }: { from: number; to: number; count: number; r: number; len: number; width: number; every?: number; color?: string }) {
  const out: ReactNode[] = [];
  for (let i = 0; i <= count; i++) {
    if (every && i % every === 0) continue;
    const a = from + ((to - from) * i) / count;
    const [x1, y1] = polar(a, r);
    const [x2, y2] = polar(a, r - len);
    out.push(<line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={width} />);
  }
  return <>{out}</>;
}

function Needle({ angle, length = 72, tail = 16, width = 5, color = "#f6f3ea" }: { angle: number; length?: number; tail?: number; width?: number; color?: string }) {
  return (
    <g style={{ transform: `rotate(${angle}deg)` }} className="fd-needle">
      <path d={`M ${-width / 2} ${tail} L ${-width / 2} ${-length + 10} L 0 ${-length} L ${width / 2} ${-length + 10} L ${width / 2} ${tail} Z`} fill={color} filter="url(#fd-needle-shadow)" />
      <circle r={9} fill="url(#fd-hub)" />
      <circle r={2.4} fill="#0b0b0c" />
    </g>
  );
}

function Defs() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
      <defs>
        <radialGradient id="fd-face" cx="50%" cy="40%" r="65%">
          <stop offset="0%" stopColor="#1f2125" />
          <stop offset="100%" stopColor="#0b0c0e" />
        </radialGradient>
        <linearGradient id="fd-bezel" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#7a7e85" />
          <stop offset="40%" stopColor="#222428" />
          <stop offset="100%" stopColor="#4a4d53" />
        </linearGradient>
        <linearGradient id="fd-case" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2c2d30" />
          <stop offset="100%" stopColor="#141517" />
        </linearGradient>
        <radialGradient id="fd-screw" cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#e9eaec" />
          <stop offset="55%" stopColor="#8d9096" />
          <stop offset="100%" stopColor="#4a4c51" />
        </radialGradient>
        <radialGradient id="fd-glare" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fff" stopOpacity="0.13" />
          <stop offset="100%" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="fd-hub" cx="35%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#6a6e75" />
          <stop offset="100%" stopColor="#141518" />
        </radialGradient>
        <linearGradient id="fd-glass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fff" stopOpacity="0.16" />
          <stop offset="38%" stopColor="#fff" stopOpacity="0.03" />
          <stop offset="39%" stopColor="#fff" stopOpacity="0" />
          <stop offset="100%" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="fd-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0d4f9e" />
          <stop offset="100%" stopColor="#4aa3e8" />
        </linearGradient>
        <linearGradient id="fd-earth" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#7a4a20" />
          <stop offset="100%" stopColor="#3b220d" />
        </linearGradient>
        <filter id="fd-needle-shadow" x="-50%" y="-50%" width="200%" height="200%">
          <feDropShadow dx="2.5" dy="3.5" stdDeviation="2" floodColor="#000" floodOpacity="0.7" />
        </filter>
        <filter id="fd-glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="1.6" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <clipPath id="fd-ai-clip">
          <circle r="78" />
        </clipPath>
      </defs>
    </svg>
  );
}

function Gauge({ label, value, title, children, lit = true }: { label: string; value: string; title: string; children: ReactNode; lit?: boolean }) {
  return (
    <Readout className="fd-gauge" aria-label={label} value={value} data-lit={lit || undefined}>
      <svg viewBox="-100 -100 200 200" className="fd-gauge-svg" aria-hidden="true">
        {/* A square instrument case, screwed to the panel at its corners */}
        <rect x="-99" y="-99" width="198" height="198" rx="20" fill="url(#fd-case)" />
        <rect x="-98.5" y="-98.5" width="197" height="197" rx="19.5" fill="none" stroke="#fff" strokeOpacity="0.07" />
        <circle r="95" fill="#050506" />
        <circle r="93.5" fill="url(#fd-bezel)" />
        <circle r="88" fill="#060607" />
        <circle r="86" fill="url(#fd-face)" />
        {children}
        <circle r="86" fill="url(#fd-glass)" pointerEvents="none" />
        <ellipse cx="-14" cy="-50" rx="62" ry="24" transform="rotate(-24 -14 -50)" fill="url(#fd-glare)" pointerEvents="none" />
        <circle r="86" fill="none" stroke="#000" strokeOpacity="0.6" strokeWidth="5" />
        {[45, 135, 225, 315].map((a) => {
          const [x, y] = polar(a, 120);
          return (
            <g key={a} transform={`translate(${x} ${y}) rotate(${a * 1.7})`}>
              <circle r="6.5" fill="#0a0a0b" />
              <circle r="5.4" fill="url(#fd-screw)" />
              <line x1="-4" y1="0" x2="4" y2="0" stroke="#111" strokeWidth="1.6" strokeLinecap="round" />
            </g>
          );
        })}
      </svg>
      <div className="fd-gauge-caption" aria-hidden="true">
        <span>{title}</span>
        <b>{value}</b>
      </div>
    </Readout>
  );
}

const asiAngle = (kmh: number) => -160 + (Math.min(Math.max(kmh, 40), 300) - 40) * (320 / 260);

export function Airspeed({ kmh }: { kmh: number }) {
  const labels = [40, 80, 120, 160, 200, 240, 280];
  return (
    <Gauge label="Airspeed" title="Airspeed" value={`${Math.round(kmh)} km/h`}>
      <path d={arc(asiAngle(80), asiAngle(160), 70)} stroke="#f2f2f2" strokeWidth="5" fill="none" />
      <path d={arc(asiAngle(100), asiAngle(230), 77)} stroke="#2fb84f" strokeWidth="6" fill="none" />
      <path d={arc(asiAngle(230), asiAngle(280), 77)} stroke="#f4c430" strokeWidth="6" fill="none" />
      <line x1={polar(asiAngle(280), 82)[0]} y1={polar(asiAngle(280), 82)[1]} x2={polar(asiAngle(280), 64)[0]} y2={polar(asiAngle(280), 64)[1]} stroke="#e03a2f" strokeWidth="4" />
      <Ticks from={-160} to={160} count={52} r={84} len={7} width={1.4} every={2} />
      <Ticks from={-160} to={160} count={26} r={84} len={12} width={2.4} />
      {labels.map((v) => {
        const [x, y] = polar(asiAngle(v), 54);
        return (
          <text key={v} x={x} y={y + 5} className="fd-dial-num">
            {v}
          </text>
        );
      })}
      <text y={-30} className="fd-dial-legend">AIRSPEED</text>
      <text y={38} className="fd-dial-legend">KM/H</text>
      <Needle angle={asiAngle(kmh)} />
    </Gauge>
  );
}

export function Attitude({ pitch, bank, lit }: { pitch: number; bank: number; lit: boolean }) {
  const px = 2.6;
  const ladder: ReactNode[] = [];
  for (let p = -30; p <= 30; p += 5) {
    if (p === 0) continue;
    const w = p % 10 === 0 ? 30 : 15;
    ladder.push(
      <g key={p}>
        <line x1={-w} x2={w} y1={-p * px} y2={-p * px} stroke="#fff" strokeWidth="1.6" />
        {p % 10 === 0 && (
          <>
            <text x={-w - 12} y={-p * px + 3.5} className="fd-ladder-num">{Math.abs(p)}</text>
            <text x={w + 12} y={-p * px + 3.5} className="fd-ladder-num">{Math.abs(p)}</text>
          </>
        )}
      </g>,
    );
  }
  return (
    <Gauge label="Attitude" title="Attitude" lit={lit} value={`pitch ${pitch >= 0 ? "+" : ""}${pitch.toFixed(0)}°, bank ${Math.abs(bank).toFixed(0)}° ${bank > 0.5 ? "right" : bank < -0.5 ? "left" : "level"}`}>
      <g clipPath="url(#fd-ai-clip)">
        <g style={{ transform: `rotate(${-bank}deg)` }} className="fd-ai-ball">
          <g style={{ transform: `translateY(${pitch * px}px)` }}>
            <rect x="-200" y="-300" width="400" height="300" fill="url(#fd-sky)" />
            <rect x="-200" y="0" width="400" height="300" fill="url(#fd-earth)" />
            <line x1="-200" x2="200" y1="0" y2="0" stroke="#fff" strokeWidth="2" />
            {ladder}
          </g>
          {[-60, -45, -30, -20, -10, 10, 20, 30, 45, 60].map((a) => {
            const [x1, y1] = polar(a, 78);
            const [x2, y2] = polar(a, Math.abs(a) % 30 === 0 ? 66 : 71);
            return <line key={a} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#fff" strokeWidth={Math.abs(a) % 30 === 0 ? 3 : 2} />;
          })}
          <path d="M 0 -78 L -6 -68 L 6 -68 Z" fill="#fff" />
        </g>
      </g>
      <path d="M 0 -66 L -6 -56 L 6 -56 Z" fill="#ff9d2e" />
      <path d="M -52 2 L -16 2 L -8 10 M 52 2 L 16 2 L 8 10" stroke="#111" strokeWidth="7" fill="none" strokeLinecap="round" />
      <path d="M -52 2 L -16 2 L -8 10 M 52 2 L 16 2 L 8 10" stroke="#ff9d2e" strokeWidth="4" fill="none" strokeLinecap="round" />
      <circle r="3.5" fill="#ff9d2e" stroke="#111" strokeWidth="1.5" />
    </Gauge>
  );
}

export function Altimeter({ alt }: { alt: number }) {
  return (
    <Gauge label="Altimeter" title="Altimeter" value={`${Math.round(alt)} m`}>
      <Ticks from={0} to={360} count={50} r={84} len={7} width={1.4} every={5} />
      <Ticks from={0} to={360} count={10} r={84} len={13} width={2.6} />
      {Array.from({ length: 10 }, (_, i) => {
        const [x, y] = polar(i * 36, 61);
        return (
          <text key={i} x={x} y={y + 6} className="fd-dial-num fd-dial-num--big">
            {i}
          </text>
        );
      })}
      <rect x="18" y="-8" width="34" height="16" rx="2" fill="#050505" stroke="#444" />
      <text x="35" y="4" className="fd-kollsman">1013</text>
      <text y={-30} className="fd-dial-legend">ALT</text>
      <text y={36} className="fd-dial-legend">×100 M</text>
      <Needle angle={((alt / 10000) * 360) % 360} length={44} width={9} />
      <Needle angle={((alt % 1000) / 1000) * 360} length={74} width={4.5} />
    </Gauge>
  );
}

export function ClimbRate({ vs }: { vs: number }) {
  const ang = (v: number) => -90 + Math.max(-10, Math.min(10, v)) * 17;
  return (
    <Gauge label="Climb rate" title="Climb rate" value={`${vs >= 0 ? "+" : ""}${vs.toFixed(1)} m/s`}>
      <Ticks from={-260} to={80} count={40} r={84} len={7} width={1.4} every={2} />
      <Ticks from={-260} to={80} count={20} r={84} len={12} width={2.4} />
      <path d={arc(ang(-3), ang(-10) + 360, 77)} stroke="#e03a2f" strokeWidth="0" fill="none" />
      {[0, 2, 4, 6, 8, 10].map((v) => {
        const [x, y] = polar(ang(v), 56);
        const [x2, y2] = polar(ang(-v), 56);
        return (
          <g key={v}>
            <text x={x} y={y + 5} className="fd-dial-num">{v}</text>
            {v !== 0 && v !== 10 && <text x={x2} y={y2 + 5} className="fd-dial-num">{v}</text>}
          </g>
        );
      })}
      <text x="-14" y="-34" className="fd-dial-legend fd-dial-legend--small">UP</text>
      <text x="-14" y="42" className="fd-dial-legend fd-dial-legend--small">DN</text>
      <text x="34" y="4" className="fd-dial-legend">M/S</text>
      <path d={arc(ang(-3.2), ang(-2.8), 79)} stroke="#2fb84f" strokeWidth="7" fill="none" />
      <Needle angle={ang(vs)} />
    </Gauge>
  );
}

export function Heading({ hdg, bug, dots, gs, lit, apLit }: { hdg: number; bug: number; dots: number; gs: number; lit: boolean; apLit: boolean }) {
  const card: ReactNode[] = [];
  for (let d = 0; d < 360; d += 5) {
    const major = d % 30 === 0;
    const [x1, y1] = polar(d, 78);
    const [x2, y2] = polar(d, major ? 66 : d % 10 === 0 ? 70 : 73);
    card.push(<line key={d} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#f1eee6" strokeWidth={major ? 2.4 : 1.3} />);
    if (major) {
      const [tx, ty] = polar(d, 55);
      const txt = d === 0 ? "N" : d === 90 ? "E" : d === 180 ? "S" : d === 270 ? "W" : String(d / 10);
      card.push(
        <text key={`t${d}`} x={tx} y={ty + 5} className={`fd-dial-num${txt.length === 1 && isNaN(Number(txt)) ? " fd-dial-num--cardinal" : ""}`} transform={`rotate(${d} ${tx} ${ty})`}>
          {txt}
        </text>,
      );
    }
  }
  const bar = Math.max(-2.5, Math.min(2.5, dots)) * -13;
  const gsY = Math.max(-2.5, Math.min(2.5, gs)) * 13;
  return (
    <Gauge label="Compass heading" title="Heading" lit={lit} value={`${String(Math.round(hdg) % 360).padStart(3, "0")}°`}>
      <g style={{ transform: `rotate(${-hdg}deg)` }} className="fd-hsi-card">
        {card}
        <g style={{ transform: `rotate(${bug}deg)` }}>
          <path d="M -8 -79 L -8 -86 L 8 -86 L 8 -79 L 3 -79 L 0 -75 L -3 -79 Z" fill={apLit ? "#22d3ee" : "#2a7d8a"} />
        </g>
        <g style={{ transform: "rotate(270deg)" }}>
          <path d="M 0 -64 L -6 -52 L -2 -52 L -2 -30 L 2 -30 L 2 -52 L 6 -52 Z" fill="#e046d6" />
          <path d="M -2 30 L 2 30 L 2 60 L -2 60 Z" fill="#e046d6" />
          {[-2, -1, 1, 2].map((d) => (
            <circle key={d} cx={d * 13} cy="0" r="2.6" fill="none" stroke="#f1eee6" strokeWidth="1.2" />
          ))}
          <rect x={bar - 2} y="-28" width="4" height="56" fill="#e046d6" style={{ transition: "x 0.2s" }} />
        </g>
      </g>
      <path d="M -8 -10 L 0 -24 L 8 -10 L 2 -10 L 2 14 L 8 18 L -8 18 L -2 14 L -2 -10 Z" fill="#ff9d2e" stroke="#111" strokeWidth="1" />
      <path d="M 0 -88 L -5 -80 L 5 -80 Z" fill="#ff9d2e" />
      <g transform="translate(70 0)">
        {[-2, -1, 0, 1, 2].map((d) => (
          <circle key={d} cy={d * 13} r={d === 0 ? 0 : 2.4} fill="none" stroke="#f1eee6" strokeWidth="1" />
        ))}
        <line x1="-6" x2="6" y1="0" y2="0" stroke="#f1eee6" strokeWidth="1.2" />
        <path d={`M 0 ${gsY - 6} L 5 ${gsY} L 0 ${gsY + 6} L -5 ${gsY} Z`} fill="#3ee07a" filter="url(#fd-glow)" />
      </g>
    </Gauge>
  );
}

export function EngineGauge({ rpm, fuel, flow }: { rpm: number; fuel: number; flow: number }) {
  const a = (r: number) => -135 + (Math.min(3000, Math.max(0, r)) / 3000) * 270;
  return (
    <Gauge label="Engine RPM" title="Engine" value={`${Math.round(rpm / 10) * 10} rpm`}>
      <path d={arc(a(2100), a(2700), 77)} stroke="#2fb84f" strokeWidth="6" fill="none" />
      <line x1={polar(a(2700), 82)[0]} y1={polar(a(2700), 82)[1]} x2={polar(a(2700), 64)[0]} y2={polar(a(2700), 64)[1]} stroke="#e03a2f" strokeWidth="4" />
      <Ticks from={-135} to={135} count={30} r={84} len={7} width={1.4} every={5} />
      <Ticks from={-135} to={135} count={6} r={84} len={13} width={2.4} />
      {[0, 5, 10, 15, 20, 25, 30].map((v) => {
        const [x, y] = polar(a(v * 100), 58);
        return (
          <text key={v} x={x} y={y + 5} className="fd-dial-num">{v}</text>
        );
      })}
      <text y={-32} className="fd-dial-legend">RPM</text>
      <text y={-21} className="fd-dial-legend fd-dial-legend--small">×100</text>
      <rect x="-34" y="30" width="68" height="20" rx="3" fill="#040405" stroke="#2a2b2e" />
      <text x="0" y="44" className="fd-engine-lcd">{fuel.toFixed(1)} L</text>
      <text y="64" className="fd-dial-legend fd-dial-legend--small">{flow.toFixed(0)} L/H</text>
      <Needle angle={a(rpm)} length={70} />
    </Gauge>
  );
}

export { Defs };

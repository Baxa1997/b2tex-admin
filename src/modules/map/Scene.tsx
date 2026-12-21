"use client";
/**
 * Drawn placeholder "photo" of a factory area (the prototype's scene(k, hue)):
 * 0 sewing line, 1 cutting floor, 2 fabric rolls, 3 QC tables, 4 packing,
 * 5 factory building, other: embroidery machines. Used by the passport header
 * and the photo / video viewer until real media is uploaded.
 */
import { useId, type ReactNode } from "react";

export function Scene({ k, hue = 170 }: { k: number; hue?: number }) {
  const gid = "sg" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const h = hue;
  const c1 = `hsl(${h} 45% 22%)`;
  const c2 = `hsl(${(h + 40) % 360} 50% 12%)`;
  const a = `hsl(${(h + 150) % 360} 60% 70%)`;
  const b = "#86DFCC";
  const g: ReactNode[] = [];

  if (k === 0) {
    for (let r = 0; r < 3; r++)
      for (let i = 0; i < 6; i++) {
        const x = 70 + i * 115 + r * 18;
        const y = 190 + r * 90;
        g.push(
          <rect key={`a${r}-${i}`} x={x} y={y} width="80" height="34" rx="6" fill={b} opacity={0.35 + r * 0.2} />,
          <rect key={`b${r}-${i}`} x={x + 50} y={y - 30} width="14" height="32" rx="3" fill={a} opacity=".8" />
        );
      }
  } else if (k === 1) {
    for (let i = 0; i < 9; i++)
      g.push(<rect key={i} x={60 + i * 8} y={230 + i * 9} width={680 - i * 16} height="7" rx="3" fill={i % 2 ? b : a} opacity={0.45 + i * 0.05} />);
  } else if (k === 2) {
    for (let r = 0; r < 3; r++)
      for (let i = 0; i < 7; i++) {
        const cx = 110 + i * 95 + (r % 2) * 45;
        const cy = 380 - r * 80;
        g.push(
          <circle key={`a${r}-${i}`} cx={cx} cy={cy} r="38" fill={i % 3 ? b : a} opacity={0.35 + r * 0.15} />,
          <circle key={`b${r}-${i}`} cx={cx} cy={cy} r="9" fill={c2} />
        );
      }
  } else if (k === 3) {
    for (let i = 0; i < 5; i++) {
      g.push(
        <rect key={`a${i}`} x={110 + i * 125} y={250 - (i % 2) * 10} width="100" height="70" rx="8" fill={i % 2 ? a : b} opacity=".55" />,
        <path key={`b${i}`} d={`M${120 + i * 125} ${270 - (i % 2) * 10}h80`} stroke={c2} strokeWidth="3" />
      );
      if (i === 0) g.push(<rect key="base" x="60" y="330" width="680" height="18" rx="4" fill={b} opacity=".3" />);
    }
  } else if (k === 4) {
    for (let r = 0; r < 3; r++)
      for (let i = 0; i < 5; i++) {
        const x = 150 + i * 110 + r * 20;
        g.push(
          <rect key={`a${r}-${i}`} x={x} y={360 - r * 72} width="96" height="66" rx="5" fill={a} opacity={0.3 + r * 0.18} />,
          <path key={`b${r}-${i}`} d={`M${x} ${393 - r * 72}h96`} stroke={c2} strokeOpacity=".5" />
        );
      }
  } else if (k === 5) {
    g.push(
      <rect key="wall" x="120" y="200" width="560" height="200" rx="6" fill={b} opacity=".3" />,
      <path key="roof" d="M120 200l80-60v60l80-60v60l80-60v60h320" fill="none" stroke={b} strokeWidth="5" />,
      ...[0, 1, 2, 3, 4, 5].map((i) => <rect key={`w${i}`} x={150 + i * 88} y="250" width="56" height="44" rx="4" fill={a} opacity=".6" />),
      <rect key="door" x="370" y="330" width="70" height="70" fill={c2} />
    );
  } else {
    for (const i of [0, 1, 2, 3])
      g.push(
        <circle key={`a${i}`} cx={180 + i * 150} cy="260" r="48" fill="none" stroke={i % 2 ? a : b} strokeWidth="10" opacity=".6" />,
        <path key={`b${i}`} d={`M${150 + i * 150} 260h60M${180 + i * 150} 230v60`} stroke={b} strokeWidth="4" opacity=".7" />
      );
  }

  return (
    <svg viewBox="0 0 800 500" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={c1} />
          <stop offset="1" stopColor={c2} />
        </linearGradient>
      </defs>
      <rect width="800" height="500" fill={`url(#${gid})`} />
      <path d="M0 120h800" stroke="#fff" strokeOpacity=".06" />
      {g}
    </svg>
  );
}

import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";

export const SpeedLines: React.FC<{ accentColor?: string }> = ({ accentColor = "#38bdf8" }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const cx = width / 2;
  const cy = height * 0.48;
  const outer = Math.hypot(width, height) * 0.65;
  const inner = Math.min(width, height) * 0.24;

  // Step-quantized jitter creates authentic 12fps manga impact pulse inside 30fps playback
  const step = Math.floor(frame / 2);
  const overallOpacity = interpolate(frame, [0, 8, 28], [0.38, 0.24, 0.16], {
    extrapolateRight: "clamp",
  });

  const lines = Array.from({ length: 42 }, (_, idx) => {
    const baseAngle = (idx / 42) * Math.PI * 2;
    const wobble = Math.sin(step * 1.7 + idx * 3.1) * 0.02;
    const angle = baseAngle + wobble;
    const rStart = inner + ((idx * 37 + step * 19) % 70);
    const strokeWidth = idx % 3 === 0 ? 3.2 : 1.6;
    const x1 = cx + Math.cos(angle) * rStart;
    const y1 = cy + Math.sin(angle) * rStart;
    const x2 = cx + Math.cos(angle) * outer;
    const y2 = cy + Math.sin(angle) * outer;
    return { x1, y1, x2, y2, strokeWidth, idx };
  });

  return (
    <AbsoluteFill style={{ pointerEvents: "none", opacity: overallOpacity }}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        <defs>
          <radialGradient id="speedGlow" cx="50%" cy="48%" r="55%">
            <stop offset="0%" stopColor={accentColor} stopOpacity="0" />
            <stop offset="55%" stopColor={accentColor} stopOpacity="0.12" />
            <stop offset="100%" stopColor={accentColor} stopOpacity="0.45" />
          </radialGradient>
        </defs>
        {lines.map((ln) => (
          <line
            key={ln.idx}
            x1={ln.x1}
            y1={ln.y1}
            x2={ln.x2}
            y2={ln.y2}
            stroke={ln.idx % 4 === 0 ? "#e0f2fe" : accentColor}
            strokeWidth={ln.strokeWidth}
            strokeLinecap="round"
            opacity={0.45 + (ln.idx % 3) * 0.18}
          />
        ))}
        <rect x={0} y={0} width={width} height={height} fill="url(#speedGlow)" opacity={0.35} />
      </svg>
    </AbsoluteFill>
  );
};

import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";

export const TitleCard: React.FC<{ title: string; artStyle: string }> = ({
  title,
  artStyle,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  const isCompact = width < height;

  const pop = spring({
    frame,
    fps,
    config: { damping: 14, stiffness: 140 },
  });
  const fadeOut = interpolate(
    frame,
    [Math.max(1, durationInFrames - 8), durationInFrames],
    [1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#050814",
        backgroundImage:
          "radial-gradient(circle at 25% 20%, rgba(56, 189, 248, 0.22) 0%, transparent 50%), radial-gradient(circle at 80% 78%, rgba(99, 102, 241, 0.25) 0%, transparent 55%)",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        alignItems: "center",
        padding: isCompact ? 36 : 64,
        opacity: fadeOut,
      }}
    >
      {/* Subtle Architectural Grid */}
      <AbsoluteFill
        style={{
          backgroundImage:
            "linear-gradient(rgba(148, 163, 184, 0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(148, 163, 184, 0.06) 1px, transparent 1px)",
          backgroundSize: "44px 44px",
        }}
      />
      <div
        style={{
          position: "relative",
          transform: `scale(${interpolate(pop, [0, 1], [0.9, 1])})`,
          opacity: pop,
          textAlign: "center",
          maxWidth: isCompact ? "92%" : 920,
        }}
      >
        <div
          style={{
            display: "inline-block",
            padding: "6px 14px",
            borderRadius: 999,
            border: "1px solid rgba(56, 189, 248, 0.4)",
            background: "rgba(56, 189, 248, 0.1)",
            fontSize: isCompact ? 12 : 13,
            color: "#7dd3fc",
            fontWeight: 700,
            letterSpacing: 2.4,
            textTransform: "uppercase",
            fontFamily: "Inter, system-ui, sans-serif",
            marginBottom: 18,
          }}
        >
          {artStyle || "Studio Production"}
        </div>
        <h1
          style={{
            margin: 0,
            fontSize: isCompact ? 36 : 52,
            fontWeight: 900,
            letterSpacing: "-0.02em",
            color: "#f8fafc",
            fontFamily: "Inter, system-ui, sans-serif",
            lineHeight: 1.15,
            textShadow: "0 10px 30px rgba(0, 0, 0, 0.55)",
          }}
        >
          {title}
        </h1>
        <div
          style={{
            width: interpolate(pop, [0, 1], [24, 120]),
            height: 4,
            borderRadius: 4,
            background: "linear-gradient(90deg, #38bdf8, #818cf8)",
            margin: "20px auto 0",
          }}
        />
      </div>
    </AbsoluteFill>
  );
};

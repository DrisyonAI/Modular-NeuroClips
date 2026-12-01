import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { WordTiming } from "./MainVideo";

function cleanCaptionText(raw: string): string {
  return raw
    .replace(/\[pause\s+[^\]]+\]/gi, " ")
    .replace(/\[(emphasis|protip|pro\s*tip)\]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export const Subtitles: React.FC<{
  text: string;
  wordTimings?: WordTiming[];
  hasAvatarOverlay?: boolean;
}> = ({ text, wordTimings, hasAvatarOverlay = false }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const currentSec = frame / Math.max(1, fps);
  const isPortrait = height > width;

  const cleaned = cleanCaptionText(text || "");
  if (!cleaned) return null;

  const timings: WordTiming[] =
    wordTimings && wordTimings.length > 0
      ? wordTimings
      : cleaned.split(" ").map((w, idx) => {
          const perWord = 0.36;
          return {
            text: w,
            start_sec: idx * perWord,
            end_sec: (idx + 1) * perWord,
          };
        });

  const groupSize = isPortrait ? 3 : 5;
  let activeIdx = timings.findIndex((w) => currentSec >= w.start_sec && currentSec <= w.end_sec);
  if (activeIdx < 0) {
    for (let i = timings.length - 1; i >= 0; i--) {
      if (currentSec >= timings[i].start_sec) {
        activeIdx = i;
        break;
      }
    }
  }
  if (activeIdx < 0) activeIdx = 0;

  const pageStart = Math.floor(activeIdx / groupSize) * groupSize;
  const activeGroup = timings.slice(pageStart, pageStart + groupSize);

  return (
    <div
      style={{
        position: "absolute",
        bottom: isPortrait ? "13%" : "7%",
        left: 0,
        right: 0,
        display: "flex",
        justifyContent: "center",
        paddingLeft: 24,
        paddingRight: hasAvatarOverlay && !isPortrait ? 220 : 24,
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          background: "rgba(5, 8, 20, 0.78)",
          backdropFilter: "blur(10px)",
          border: "1px solid rgba(148, 163, 184, 0.22)",
          padding: isPortrait ? "10px 18px" : "10px 24px",
          borderRadius: 14,
          fontSize: isPortrait ? 22 : 25,
          fontWeight: 800,
          letterSpacing: "-0.01em",
          fontFamily: "Inter, system-ui, sans-serif",
          textAlign: "center",
          maxWidth: isPortrait ? "88%" : "78%",
          boxShadow: "0 10px 30px rgba(0, 0, 0, 0.65)",
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          gap: "6px 9px",
        }}
      >
        {activeGroup.map((w, idx) => {
          const globalIdx = pageStart + idx;
          const isCurrent = globalIdx === activeIdx;
          return (
            <span
              key={`${globalIdx}_${w.text}`}
              style={{
                color: isCurrent ? "#38bdf8" : "#f8fafc",
                transform: isCurrent ? "scale(1.08)" : "scale(1.0)",
                textShadow: isCurrent ? "0 0 14px rgba(56, 189, 248, 0.55)" : "none",
                transition: "color 0.08s ease, transform 0.08s ease",
              }}
            >
              {w.text}
            </span>
          );
        })}
      </div>
    </div>
  );
};

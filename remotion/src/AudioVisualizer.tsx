import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { SceneData } from "./MainVideo";

export const AudioVisualizer: React.FC<{ scenes?: SceneData[] }> = ({ scenes = [] }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / Math.max(1, fps);

  // Check whether any scene word boundary is active at current second
  let elapsed = 0;
  let isSpeaking = false;
  for (const sc of scenes) {
    const dur = sc.duration_seconds || 4;
    if (t >= elapsed && t <= elapsed + dur) {
      const localSec = t - elapsed;
      const words = sc.word_timings || [];
      if (words.length > 0) {
        isSpeaking = words.some((w) => localSec >= w.start_sec - 0.08 && localSec <= w.end_sec + 0.08);
      } else {
        isSpeaking = Boolean((sc.narration || "").trim());
      }
      break;
    }
    elapsed += dur;
  }

  const bars = [1, 2, 3, 4, 5];

  return (
    <div
      style={{
        position: "absolute",
        bottom: 14,
        right: 24,
        display: "flex",
        alignItems: "flex-end",
        gap: 3,
        height: 16,
        opacity: isSpeaking ? 0.9 : 0.25,
      }}
    >
      {bars.map((b) => {
        const amp = isSpeaking ? 13 : 2;
        const height = Math.abs(Math.sin((frame + b * 11) * 0.18)) * amp + 3;
        return (
          <div
            key={b}
            style={{
              width: 3,
              height: `${height}px`,
              backgroundColor: "#38bdf8",
              borderRadius: 2,
            }}
          />
        );
      })}
    </div>
  );
};

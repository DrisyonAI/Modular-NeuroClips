import React from "react";
import {
  AbsoluteFill,
  Img,
  OffthreadVideo,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { SceneData } from "./MainVideo";
import { Subtitles } from "./Subtitles";

const resolveSrc = (raw?: string): string => {
  if (!raw) return "";
  return /^(https?:|data:|file:)/i.test(raw) ? raw : staticFile(raw);
};

function extractStatBadges(title: string, narration: string): string[] {
  const combined = `${title} ${narration}`;
  const matches = combined.match(/(?:₹|[$€])\s?\d[\d,.]*\s?(?:L\+|K\+|M\+|Cr\+)?|\b\d{2,4}\+/gi) || [];
  return Array.from(new Set(matches.map((m) => m.replace(/\s+/g, "")))).slice(0, 2);
}

function extractFeaturePills(title: string): string[] {
  const parts = title
    .split(/[•|,]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2 && s.length <= 28);
  return parts.length >= 2 ? parts.slice(0, 3) : [];
}

export const Scene: React.FC<{
  scene: SceneData;
  sceneIndex: number;
  totalScenes?: number;
  burnSubtitles?: boolean;
  hasAvatarOverlay?: boolean;
}> = ({ scene, sceneIndex, totalScenes = 4, burnSubtitles = true, hasAvatarOverlay = false }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames, width, height } = useVideoConfig();
  const isPortrait = height > width;

  const clipSrc = resolveSrc(scene.clip_path);
  const keyframeSrc = resolveSrc(scene.keyframe_path);

  // Smooth spring entrance + sub-pixel continuous motion across entire scene
  const enterSpring = spring({
    frame,
    fps,
    config: { damping: 16, stiffness: 120 },
  });
  const fadeIn = interpolate(frame, [0, 8], [0.25, 1], { extrapolateRight: "clamp" });
  const fadeOut = interpolate(
    frame,
    [Math.max(1, durationInFrames - 6), durationInFrames],
    [1, 0.72],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  const mode = sceneIndex % 3;
  const driftScale =
    mode === 1
      ? interpolate(frame, [0, durationInFrames], [1.1, 1.01], { extrapolateRight: "clamp" })
      : interpolate(frame, [0, durationInFrames], [1.01, 1.1], { extrapolateRight: "clamp" });
  const punchScale = interpolate(enterSpring, [0, 1], [1.05, 1.0]);
  const translateX =
    mode === 2 ? interpolate(frame, [0, durationInFrames], [-14, 14], { extrapolateRight: "clamp" }) : 0;

  const isSlide = scene.output_type === "slide";
  const isLast = sceneIndex === totalScenes - 1;
  const rawTitle = (scene.title || `Scene ${sceneIndex + 1}`).trim();
  const statBadges = extractStatBadges(rawTitle, scene.narration || "");
  const featurePills = extractFeaturePills(rawTitle);

  const archetype: "hook" | "stat" | "pills" | "cta" =
    sceneIndex === 0
      ? "hook"
      : statBadges.length > 0 && sceneIndex === 1
      ? "stat"
      : isLast
      ? "cta"
      : featurePills.length >= 2
      ? "pills"
      : "hook";

  const slideBullets = (scene.narration || scene.visual_prompt || "")
    .split(/[.!?]\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 4);

  return (
    <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#050814", opacity: fadeIn * fadeOut }}>
      {/* Layer 1: High-res Keyframe fallback underneath video (prevents black gaps if clip ends early) */}
      {keyframeSrc && (
        <Img
          src={keyframeSrc}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            filter: "contrast(1.14) saturate(0.86) brightness(0.58)",
            transform: `scale(${driftScale * punchScale}) translateX(${translateX}px)`,
          }}
        />
      )}

      {/* Layer 2: Native Raw HD Stock B-Roll (when available) with Unified Look-Dev Grade */}
      {clipSrc && (
        <OffthreadVideo
          src={clipSrc}
          muted
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            filter: "contrast(1.14) saturate(0.84) brightness(0.58)",
            transform: `scale(${punchScale})`,
          }}
        />
      )}

      {/* Fallback atmospheric gradient when neither clip nor keyframe exists */}
      {!clipSrc && !keyframeSrc && (
        <AbsoluteFill
          style={{
            background:
              "radial-gradient(circle at 25% 20%, rgba(56,189,248,0.22) 0%, transparent 55%), radial-gradient(circle at 80% 80%, rgba(99,102,241,0.25) 0%, #050814 70%)",
          }}
        />
      )}

      {/* Layer 3: Unified Color Wash + Cinematic Dark Vignette + Subtle Studio Grid */}
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(180deg, rgba(5, 8, 20, 0.72) 0%, rgba(15, 23, 42, 0.28) 45%, rgba(5, 8, 20, 0.86) 100%), radial-gradient(circle at 50% 45%, transparent 35%, rgba(5, 8, 20, 0.72) 100%)",
        }}
      />
      <AbsoluteFill
        style={{
          backgroundImage:
            "linear-gradient(rgba(148, 163, 184, 0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(148, 163, 184, 0.045) 1px, transparent 1px)",
          backgroundSize: "40px 40px",
          pointerEvents: "none",
        }}
      />

      {/* Layer 4A: Clean Instructional Slide Layout (strictly for output_type === 'slide') */}
      {isSlide && (
        <AbsoluteFill
          style={{
            background: "rgba(5, 8, 20, 0.68)",
            padding: isPortrait ? "54px 28px" : "56px 72px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            gap: 18,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ width: 6, height: 34, borderRadius: 4, backgroundColor: "#38bdf8" }} />
            <div
              style={{
                color: "#f8fafc",
                fontSize: isPortrait ? 28 : 38,
                fontWeight: 800,
                fontFamily: "Inter, system-ui, sans-serif",
                lineHeight: 1.2,
              }}
            >
              {rawTitle}
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 12, paddingLeft: 18 }}>
            {slideBullets.map((line, i) => {
              const opacity = interpolate(frame, [i * 10, i * 10 + 12], [0, 1], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              });
              return (
                <div
                  key={i}
                  style={{
                    opacity,
                    color: "#e2e8f0",
                    fontSize: isPortrait ? 18 : 24,
                    fontFamily: "Inter, system-ui, sans-serif",
                    lineHeight: 1.4,
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 10,
                  }}
                >
                  <span style={{ color: "#38bdf8", fontWeight: 700 }}>&bull;</span>
                  <span>{line}</span>
                </div>
              );
            })}
          </div>
        </AbsoluteFill>
      )}

      {/* Layer 4B: Motion-Design Beat Overlays (Video / Reel Mode — Open Visual Breathing Room) */}
      {!isSlide && (
        <AbsoluteFill
          style={{
            padding: isPortrait ? "64px 28px 180px" : "44px 56px 120px",
            display: "flex",
            flexDirection: "column",
            justifyContent: isPortrait ? "flex-start" : "space-between",
            gap: 16,
            pointerEvents: "none",
          }}
        >
          {/* Top Eyebrow Counter */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              opacity: enterSpring,
              transform: `translateY(${interpolate(enterSpring, [0, 1], [-10, 0])}px)`,
            }}
          >
            <div
              style={{
                padding: "5px 12px",
                borderRadius: 999,
                background: "rgba(56, 189, 248, 0.16)",
                border: "1px solid rgba(56, 189, 248, 0.45)",
                color: "#7dd3fc",
                fontSize: isPortrait ? 12 : 13,
                fontWeight: 800,
                letterSpacing: 1.8,
                fontFamily: "Inter, system-ui, sans-serif",
              }}
            >
              {`0${sceneIndex + 1} / 0${Math.max(1, totalScenes)}`}
            </div>
            <div
              style={{
                height: 2,
                width: interpolate(enterSpring, [0, 1], [12, 48]),
                background: "linear-gradient(90deg, #38bdf8, transparent)",
              }}
            />
          </div>

          {/* Archetype-Driven Kinetic Display Block */}
          <div
            style={{
              opacity: enterSpring,
              transform: `translateY(${interpolate(enterSpring, [0, 1], [18, 0])}px)`,
              maxWidth: isPortrait ? "100%" : "68%",
            }}
          >
            {archetype === "stat" && statBadges.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginBottom: 14 }}>
                {statBadges.map((stat, si) => {
                  const statPop = spring({
                    frame: Math.max(0, frame - si * 6),
                    fps,
                    config: { damping: 12, stiffness: 150 },
                  });
                  return (
                    <div
                      key={stat}
                      style={{
                        transform: `scale(${interpolate(statPop, [0, 1], [0.82, 1])})`,
                        padding: isPortrait ? "10px 18px" : "12px 22px",
                        borderRadius: 16,
                        background: "linear-gradient(135deg, rgba(14, 165, 233, 0.28), rgba(99, 102, 241, 0.28))",
                        border: "1px solid rgba(125, 211, 252, 0.5)",
                        backdropFilter: "blur(8px)",
                        color: "#ffffff",
                        fontSize: isPortrait ? 30 : 38,
                        fontWeight: 900,
                        fontFamily: "Inter, system-ui, sans-serif",
                        boxShadow: "0 12px 28px rgba(0, 0, 0, 0.45)",
                      }}
                    >
                      {stat}
                    </div>
                  );
                })}
              </div>
            )}

            <h2
              style={{
                margin: 0,
                color: "#f8fafc",
                fontSize: isPortrait ? 32 : 42,
                fontWeight: 900,
                letterSpacing: "-0.02em",
                lineHeight: 1.16,
                fontFamily: "Inter, system-ui, sans-serif",
                textShadow: "0 6px 24px rgba(0, 0, 0, 0.72)",
              }}
            >
              {rawTitle}
            </h2>

            {archetype === "pills" && featurePills.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 14 }}>
                {featurePills.map((pill, pi) => {
                  const pSpring = spring({
                    frame: Math.max(0, frame - (pi + 1) * 5),
                    fps,
                    config: { damping: 14, stiffness: 135 },
                  });
                  return (
                    <div
                      key={pill}
                      style={{
                        opacity: pSpring,
                        transform: `translateY(${interpolate(pSpring, [0, 1], [10, 0])}px)`,
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "8px 14px",
                        borderRadius: 12,
                        background: "rgba(9, 13, 24, 0.72)",
                        border: "1px solid rgba(148, 163, 184, 0.3)",
                        color: "#e2e8f0",
                        fontSize: isPortrait ? 15 : 17,
                        fontWeight: 700,
                        fontFamily: "Inter, system-ui, sans-serif",
                      }}
                    >
                      <span style={{ width: 7, height: 7, borderRadius: 99, backgroundColor: "#38bdf8" }} />
                      <span>{pill}</span>
                    </div>
                  );
                })}
              </div>
            )}

            {archetype === "cta" && (
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 10,
                  marginTop: 16,
                  padding: "10px 20px",
                  borderRadius: 999,
                  background: "linear-gradient(90deg, #0ea5e9, #6366f1)",
                  color: "#ffffff",
                  fontSize: isPortrait ? 16 : 18,
                  fontWeight: 800,
                  letterSpacing: 0.5,
                  fontFamily: "Inter, system-ui, sans-serif",
                  boxShadow: "0 10px 26px rgba(14, 165, 233, 0.42)",
                }}
              >
                <span>Register &amp; Build Today</span>
                <span>&rarr;</span>
              </div>
            )}
          </div>
        </AbsoluteFill>
      )}

      {/* Layer 5: Word-Synced 2–3 Word Pop Captions */}
      {burnSubtitles && scene.narration && (
        <Subtitles
          text={scene.narration}
          wordTimings={scene.word_timings}
          hasAvatarOverlay={hasAvatarOverlay}
        />
      )}
    </AbsoluteFill>
  );
};

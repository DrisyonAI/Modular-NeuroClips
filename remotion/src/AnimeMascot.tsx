import React from "react";
import { Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";

export type MascotEmotion = "neutral" | "excited" | "pointing" | "thinking";
export type MascotLayout = "hero_spotlight" | "pip_corner" | "hidden";

const resolveAsset = (raw?: string): string => {
  if (!raw) return "";
  return /^(https?:|data:|file:)/i.test(raw) ? raw : staticFile(raw);
};

export const AnimeMascot: React.FC<{
  persona?: string;
  emotion?: MascotEmotion;
  layout?: MascotLayout;
  isSpeaking?: boolean;
  mascotSprites?: Record<string, string>;
}> = ({
  persona = "anime_spark",
  emotion = "neutral",
  layout = "pip_corner",
  isSpeaking = false,
  mascotSprites = {},
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  if (layout === "hidden") return null;

  const isPortrait = height > width;
  const isSensei = persona === "anime_sensei";
  const accent = isSensei ? "#818cf8" : "#38bdf8";
  const hairMain = isSensei ? "#1e1b4b" : "#0f172a";
  const hairHighlight = isSensei ? "#818cf8" : "#22d3ee";
  const jacket = isSensei ? "#312e81" : "#1e293b";

  const enter = spring({
    frame,
    fps,
    config: { damping: 24, stiffness: 180, overshootClamping: true },
  });

  // Anchored holder (0px wobble/bounce); animate only blinking & cel-stepped lip sync
  const mouthBeat = Math.floor(frame / 4);
  const mouthOpen = isSpeaking ? 0.35 + (mouthBeat % 3) * 0.25 : 0;
  const blinkCycle = frame % 108;
  const eyeScaleY = blinkCycle >= 102 && blinkCycle <= 105 ? 0.12 : 1.0;

  const spriteKey = isSpeaking && mascotSprites.talking ? "talking" : emotion;
  const customSprite = resolveAsset(mascotSprites[spriteKey] || mascotSprites.idle);

  const boxSize =
    layout === "hero_spotlight"
      ? isPortrait
        ? 250
        : 270
      : isPortrait
      ? 168
      : 196;

  const slideY = Math.round(interpolate(enter, [0, 1], [18, 0]));
  const scaleIn = interpolate(enter, [0, 1], [0.94, 1.0]);

  const positionStyle: React.CSSProperties =
    layout === "hero_spotlight"
      ? {
          position: "absolute",
          bottom: isPortrait ? "21%" : 28,
          right: isPortrait ? "50%" : 36,
          transform: isPortrait
            ? `translate(50%, ${slideY}px) scale(${scaleIn})`
            : `translateY(${slideY}px) scale(${scaleIn})`,
          width: boxSize,
          height: boxSize,
          pointerEvents: "none",
          zIndex: 4,
        }
      : {
          position: "absolute",
          bottom: isPortrait ? "21%" : 24,
          right: isPortrait ? 18 : 28,
          transform: `translateY(${slideY}px) scale(${scaleIn})`,
          width: boxSize,
          height: boxSize,
          pointerEvents: "none",
          zIndex: 4,
        };

  return (
    <div style={positionStyle}>
      {/* Frosted Studio Rim Plate */}
      <div
        style={{
          width: "100%",
          height: "100%",
          borderRadius: layout === "hero_spotlight" ? 32 : 24,
          background:
            layout === "hero_spotlight"
              ? `radial-gradient(circle at 50% 45%, rgba(56, 189, 248, 0.22), rgba(5, 8, 20, 0.78) 75%)`
              : `linear-gradient(145deg, rgba(15, 23, 42, 0.84), rgba(5, 8, 20, 0.92))`,
          border: `1.5px solid ${accent}66`,
          boxShadow: `0 16px 38px rgba(0, 0, 0, 0.58), 0 0 24px ${accent}28`,
          overflow: "hidden",
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "center",
          position: "relative",
        }}
      >
        {customSprite ? (
          <Img src={customSprite} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
        ) : (
          <svg viewBox="0 0 240 240" width="100%" height="100%">
            <defs>
              <linearGradient id="skinGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#fde4d2" />
                <stop offset="100%" stopColor="#f5c6aa" />
              </linearGradient>
              <linearGradient id="hoodieGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor={jacket} />
                <stop offset="100%" stopColor="#090d16" />
              </linearGradient>
            </defs>

            {/* Aura Ring behind character */}
            <circle cx="120" cy="112" r="76" fill={accent} opacity={emotion === "excited" ? 0.16 : 0.08} />

            {/* Back Hair Silhouette */}
            <path d="M58 128 Q54 64 120 48 Q186 64 182 128 Q174 166 154 176 L86 176 Q66 166 58 128 Z" fill={hairMain} />

            {/* Shoulders & Techwear Hoodie */}
            <path d="M40 240 Q48 176 92 166 L148 166 Q192 176 200 240 Z" fill="url(#hoodieGrad)" />
            <path d="M88 168 L120 202 L152 168" fill="none" stroke={accent} strokeWidth="3.5" strokeLinecap="round" />

            {/* Neck */}
            <rect x="107" y="144" width="26" height="28" rx="10" fill="#ecc0a6" />

            {/* Anime Face Shape */}
            <path d="M76 94 Q76 58 120 58 Q164 58 164 94 Q164 134 142 150 Q120 162 98 150 Q76 134 76 94 Z" fill="url(#skinGrad)" />

            {/* Subtle Blush / Shading */}
            <ellipse cx="90" cy="122" rx="8" ry="4" fill="#fb7185" opacity={0.22} />
            <ellipse cx="150" cy="122" rx="8" ry="4" fill="#fb7185" opacity={0.22} />

            {/* Expressive Anime Eyes */}
            <g transform={`translate(95, 108) scale(1, ${eyeScaleY})`}>
              <ellipse cx="0" cy="0" rx="10" ry="11" fill="#ffffff" />
              <ellipse cx="1" cy="1" rx="6.8" ry="8.5" fill={accent} />
              <circle cx="1" cy="2" r="3.6" fill="#090d16" />
              <circle cx="-2.5" cy="-3.5" r="2.6" fill="#ffffff" />
              <path d="M-11 -9 Q0 -15 11 -8" fill="none" stroke="#0f172a" strokeWidth="3.2" strokeLinecap="round" />
            </g>
            <g transform={`translate(145, 108) scale(1, ${eyeScaleY})`}>
              <ellipse cx="0" cy="0" rx="10" ry="11" fill="#ffffff" />
              <ellipse cx="-1" cy="1" rx="6.8" ry="8.5" fill={accent} />
              <circle cx="-1" cy="2" r="3.6" fill="#090d16" />
              <circle cx="-3.5" cy="-3.5" r="2.6" fill="#ffffff" />
              <path d="M-11 -8 Q0 -15 11 -9" fill="none" stroke="#0f172a" strokeWidth="3.2" strokeLinecap="round" />
            </g>

            {/* Optional Glasses for Kenji Sensei */}
            {isSensei && (
              <g stroke="#e2e8f0" strokeWidth="2.2" fill="rgba(56,189,248,0.08)">
                <rect x="81" y="96" width="29" height="22" rx="5" />
                <rect x="130" y="96" width="29" height="22" rx="5" />
                <line x1="110" y1="106" x2="130" y2="106" />
              </g>
            )}

            {/* Eyebrows (adapt to emotion) */}
            <path
              d={emotion === "thinking" ? "M83 87 Q95 81 106 87" : "M83 88 Q95 82 106 85"}
              fill="none"
              stroke={hairMain}
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            <path
              d={emotion === "excited" ? "M134 85 Q145 81 157 88" : "M134 85 Q145 82 157 88"}
              fill="none"
              stroke={hairMain}
              strokeWidth="2.8"
              strokeLinecap="round"
            />

            {/* Minimal Anime Nose */}
            <path d="M120 118 L118 125 L122 126" fill="none" stroke="#c89275" strokeWidth="1.8" strokeLinecap="round" />

            {/* Lip-Sync Mouth */}
            {mouthOpen > 0.15 ? (
              <ellipse
                cx="120"
                cy="139"
                rx={7.5}
                ry={Math.max(2.5, mouthOpen * 6.5)}
                fill="#991b1b"
                stroke="#450a0a"
                strokeWidth="1.6"
              />
            ) : (
              <path
                d={emotion === "excited" ? "M110 137 Q120 146 130 137" : "M112 138 Q120 143 128 138"}
                fill="none"
                stroke="#7c2d12"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            )}

            {/* Stylized Front Hair Bangs & Cyan Streaks */}
            <path
              d="M66 96 Q74 44 120 42 Q166 44 174 96 Q156 66 138 82 Q126 62 114 86 Q98 64 84 88 Q74 74 66 96 Z"
              fill={hairMain}
            />
            <path d="M98 54 Q112 68 115 84" fill="none" stroke={hairHighlight} strokeWidth="3.2" strokeLinecap="round" opacity="0.85" />
            <path d="M144 56 Q156 70 158 84" fill="none" stroke={hairHighlight} strokeWidth="2.6" strokeLinecap="round" opacity="0.75" />

            {/* Cyber Studio Headset */}
            <path d="M68 102 Q68 38 120 38 Q172 38 172 102" fill="none" stroke="#334155" strokeWidth="5.5" />
            <rect x="61" y="92" width="13" height="28" rx="6" fill={accent} />
            <rect x="166" y="92" width="13" height="28" rx="6" fill={accent} />
            <path d="M72 114 Q86 136 108 139" fill="none" stroke="#94a3b8" strokeWidth="2.6" strokeLinecap="round" />
            <circle cx="110" cy="139" r="3" fill={accent} />

            {/* Dynamic Hand Pose per Director Emotion (locked steady, no wobble) */}
            {emotion === "pointing" && (
              <g>
                <circle cx="176" cy="182" r="14" fill="url(#skinGrad)" stroke={accent} strokeWidth="2" />
                <path d="M178 174 L196 156" stroke="#fde4d2" strokeWidth="7" strokeLinecap="round" />
              </g>
            )}
            {emotion === "excited" && (
              <g fill="#fde047">
                <path d="M46 66 L50 56 L54 66 L64 70 L54 74 L50 84 L46 74 L36 70 Z" opacity="0.9" />
                <path d="M190 54 L193 47 L196 54 L203 57 L196 60 L193 67 L190 60 L183 57 Z" opacity="0.8" />
              </g>
            )}
            {emotion === "thinking" && (
              <text x="182" y="72" fill={accent} fontSize="26" fontWeight="900" fontFamily="Inter, sans-serif">
                ?
              </text>
            )}
          </svg>
        )}

        {/* Small Live Audio Tag on Hero Spotlight */}
        {layout === "hero_spotlight" && (
          <div
            style={{
              position: "absolute",
              top: 10,
              left: 12,
              padding: "3px 9px",
              borderRadius: 999,
              background: "rgba(5, 8, 20, 0.72)",
              border: `1px solid ${accent}66`,
              color: "#e0f2fe",
              fontSize: 10,
              fontWeight: 800,
              letterSpacing: 1.2,
              textTransform: "uppercase",
              fontFamily: "Inter, system-ui, sans-serif",
            }}
          >
            {isSensei ? "KENJI • AI HOST" : "SPARK • AI HOST"}
          </div>
        )}
      </div>
    </div>
  );
};

import React from "react";
import { AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, staticFile, useVideoConfig } from "remotion";
import { Scene } from "./Scene";
import { TitleCard } from "./TitleCard";
import { AudioVisualizer } from "./AudioVisualizer";

export interface WordTiming {
  text: string;
  start_sec: number;
  end_sec: number;
}

export interface SceneData {
  scene_id: number;
  title?: string;
  keyframe_path?: string;
  end_frame_path?: string;
  clip_path?: string;
  visual_prompt: string;
  motion_prompt: string;
  narration?: string;
  output_type?: string;
  duration_seconds: number;
  word_timings?: WordTiming[];
  archetype?: "hook" | "stat" | "pills" | "cta" | "workflow";
  visual_mode?: "broll" | "anime_keyframe" | "motion_graphics" | "slide_diagram";
  mascot_layout?: "hero_spotlight" | "pip_corner" | "hidden";
  mascot_emotion?: "neutral" | "excited" | "pointing" | "thinking";
  camera_fx?: "speed_lines" | "whip_zoom" | "slow_drift";
  theme_preset?: string;
  critical_text?: string[];
}

export interface MainVideoProps {
  title: string;
  art_style_preset?: string;
  artStylePreset?: string;
  themePreset?: string;
  scenes: SceneData[];
  audio_path?: string;
  audioPath?: string;
  avatarPath?: string;
  avatarLayout?: string;
  avatarPersona?: string;
  mascotSprites?: Record<string, string>;
  burnSubtitles?: boolean;
  bgmPath?: string;
  sfxPath?: string;
  width?: number;
  height?: number;
}

/**
 * Vertical 9:16 Reels hook viewers cleanly at frame 0 (no dead title card);
 * landscape / square compositions show a snappy 1.4s opener.
 */
export const getTitleFrames = (width: number, height: number): number => {
  return height > width ? 0 : 42;
};

const resolveMediaSrc = (raw?: string): string => {
  if (!raw) return "";
  return /^(https?:|data:|file:)/i.test(raw) ? raw : staticFile(raw);
};

export const MainVideo: React.FC<MainVideoProps> = ({
  title,
  art_style_preset,
  artStylePreset,
  themePreset = "digital_grid",
  scenes,
  audio_path,
  audioPath,
  avatarPath,
  avatarLayout = "pip_bottom_right",
  avatarPersona = "maya_fintech",
  mascotSprites = {},
  burnSubtitles = true,
  bgmPath,
  sfxPath,
}) => {
  const { fps, width, height } = useVideoConfig();
  const resolvedStyle = artStylePreset || art_style_preset || "Cinematic 35mm";
  const resolvedAudio = resolveMediaSrc(audioPath || audio_path);
  const resolvedAvatar = avatarLayout !== "none" ? resolveMediaSrc(avatarPath) : "";
  const resolvedBgm = resolveMediaSrc(bgmPath);
  const resolvedSfx = resolveMediaSrc(sfxPath);
  const titleFrames = getTitleFrames(width, height);

  let currentFrame = 0;
  const sequenceOffsets = scenes.map((sc) => {
    const durationFrames = Math.max(30, Math.round((sc.duration_seconds || 4) * fps));
    const fromFrame = titleFrames + currentFrame;
    currentFrame += durationFrames;
    return { sc, fromFrame, durationFrames };
  });

  // Precompute active-speech windows so BGM ducks smoothly inside Remotion without FFmpeg filters
  const isSpeakingAtFrame = (globalFrame: number): boolean => {
    if (!resolvedAudio) return false;
    const secAfterTitle = (globalFrame - titleFrames) / Math.max(1, fps);
    if (secAfterTitle < 0) return false;
    let elapsed = 0;
    for (const sc of scenes) {
      const dur = sc.duration_seconds || 4;
      if (secAfterTitle >= elapsed && secAfterTitle <= elapsed + dur) {
        const local = secAfterTitle - elapsed;
        const words = sc.word_timings || [];
        if (words.length > 0) {
          return words.some((w) => local >= w.start_sec - 0.12 && local <= w.end_sec + 0.18);
        }
        return Boolean((sc.narration || "").trim());
      }
      elapsed += dur;
    }
    return false;
  };

  const isVideoAvatar = /\.(mp4|mov|webm|mkv)$/i.test(resolvedAvatar);
  const pipSize = Math.round(Math.min(width, height) * 0.22);

  return (
    <AbsoluteFill style={{ backgroundColor: "#050814" }}>
      {/* Opening Title Card (landscape / square) */}
      {titleFrames > 0 && (
        <Sequence from={0} durationInFrames={titleFrames}>
          <TitleCard title={title} artStyle={resolvedStyle} />
        </Sequence>
      )}

      {/* Sequential Motion-Design Scenes */}
      {sequenceOffsets.map(({ sc, fromFrame, durationFrames }, idx) => (
        <Sequence key={idx} from={fromFrame} durationInFrames={durationFrames}>
          <Scene
            scene={sc}
            sceneIndex={idx}
            totalScenes={scenes.length}
            burnSubtitles={burnSubtitles}
            hasAvatarOverlay={Boolean(resolvedAvatar) || avatarPersona.startsWith("anime_")}
            avatarPersona={avatarPersona}
            mascotSprites={mascotSprites}
            themePreset={sc.theme_preset || themePreset}
          />
        </Sequence>
      ))}

      {/* Subtle Transition Whoosh SFX on Scene Cuts */}
      {resolvedSfx &&
        sequenceOffsets.slice(1).map(({ fromFrame }, idx) => (
          <Sequence key={`sfx_${idx}`} from={Math.max(0, fromFrame - 4)} durationInFrames={16}>
            <Audio src={resolvedSfx} volume={0.22} />
          </Sequence>
        ))}

      {/* Voiceover Audio aligned strictly with Scene 1 start */}
      {resolvedAudio && (
        <Sequence from={titleFrames} durationInFrames={Math.max(1, currentFrame)}>
          <Audio src={resolvedAudio} volume={1.0} />
        </Sequence>
      )}

      {/* Harmonic Ambient Synth Pad with Per-Frame Ducking */}
      {resolvedBgm && (
        <Audio
          src={resolvedBgm}
          volume={(f) => (isSpeakingAtFrame(f) ? 0.08 : 0.22)}
          loop
        />
      )}

      {/* Real Uploaded/Persona Avatar Overlay (only when configured) */}
      {resolvedAvatar && avatarLayout !== "none" && (
        <div
          style={{
            position: "absolute",
            bottom: height > width ? 110 : 28,
            right: 24,
            width: pipSize,
            height: pipSize,
            borderRadius: 18,
            overflow: "hidden",
            border: "2px solid rgba(56, 189, 248, 0.55)",
            boxShadow: "0 12px 32px rgba(0,0,0,0.55)",
            background: "#0f172a",
          }}
        >
          {isVideoAvatar ? (
            <OffthreadVideo src={resolvedAvatar} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          ) : (
            <Img src={resolvedAvatar} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          )}
        </div>
      )}

      {/* Speaking-Aware Visualizer (only when voiceover exists) */}
      {resolvedAudio && (
        <Sequence from={titleFrames} durationInFrames={Math.max(1, currentFrame)}>
          <AudioVisualizer scenes={scenes} />
        </Sequence>
      )}
    </AbsoluteFill>
  );
};

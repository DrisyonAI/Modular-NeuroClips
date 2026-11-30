import React from "react";
import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import { Scene } from "./Scene";
import { TitleCard } from "./TitleCard";
import { AudioVisualizer } from "./AudioVisualizer";

export interface SceneData {
  scene_id: number;
  keyframe_path?: string;
  visual_prompt: string;
  motion_prompt: string;
  narration?: string;
  duration_seconds: number;
}

export interface MainVideoProps {
  title: string;
  art_style_preset?: string;
  artStylePreset?: string;
  scenes: SceneData[];
  audio_path?: string;
  audioPath?: string;
  width?: number;
  height?: number;
}

export const MainVideo: React.FC<MainVideoProps> = ({
  title,
  art_style_preset,
  artStylePreset,
  scenes,
  audio_path,
  audioPath
}) => {
  const fps = 30;
  let currentFrame = 0;
  const resolvedStyle = artStylePreset || art_style_preset || "Cinematic 35mm";
  const rawAudio = audioPath || audio_path || "";
  const resolvedAudio = rawAudio
    ? (/^(https?:|data:|file:)/i.test(rawAudio) ? rawAudio : staticFile(rawAudio))
    : "";

  return (
    <AbsoluteFill style={{ backgroundColor: "#090d16" }}>
      {/* Title Card at beginning */}
      <Sequence from={0} durationInFrames={60}>
        <TitleCard title={title} artStyle={resolvedStyle} />
      </Sequence>

      {/* Sequential Scenes */}
      {scenes.map((sc, idx) => {
        const durationFrames = Math.round((sc.duration_seconds || 4) * fps);
        const fromFrame = 60 + currentFrame;
        currentFrame += durationFrames;

        return (
          <Sequence key={idx} from={fromFrame} durationInFrames={durationFrames}>
            <Scene scene={sc} sceneIndex={idx} />
          </Sequence>
        );
      })}

      {/* Synchronized Voiceover Audio */}
      {resolvedAudio && <Audio src={resolvedAudio} />}

      {/* Audio Visualizer Overlay */}
      <AudioVisualizer />
    </AbsoluteFill>
  );
};

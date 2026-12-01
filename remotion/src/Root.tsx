import React from "react";
import { Composition } from "remotion";
import { MainVideo, MainVideoProps, getTitleFrames } from "./MainVideo";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="MainVideo"
        component={MainVideo}
        durationInFrames={360}
        fps={30}
        width={1280}
        height={720}
        calculateMetadata={({ props }: { props: MainVideoProps }) => {
          const fps = 30;
          const w = props.width || 1280;
          const h = props.height || 720;
          const titleFrames = getTitleFrames(w, h);
          const sceneFrames = (props.scenes || []).reduce(
            (sum, sc) => sum + Math.max(30, Math.round((sc.duration_seconds || 4) * fps)),
            0
          );
          return {
            durationInFrames: Math.max(90, titleFrames + sceneFrames),
            width: w,
            height: h,
          };
        }}
        defaultProps={{
          title: "Modular-NeuroClips Production",
          artStylePreset: "Cinematic 35mm",
          scenes: [],
          audioPath: "",
        }}
      />
    </>
  );
};

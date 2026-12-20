import React from "react";
import { Composition } from "remotion";
import { FPS, HEIGHT, TOTAL_DURATION_SEC, WIDTH } from "./constants";
import { MainVideo } from "./MainVideo";
import { SnowfireVideo } from "./snowfire/SnowfireVideo";
import { PitchVideo } from "./pitch/PitchVideo";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="MainVideo"
        component={MainVideo}
        durationInFrames={Math.round(TOTAL_DURATION_SEC * FPS)}
        fps={FPS}
        width={WIDTH}
        height={HEIGHT}
      />
      <Composition
        id="SnowfireLaunch"
        component={SnowfireVideo}
        durationInFrames={Math.round(34.0 * FPS)}
        fps={FPS}
        width={WIDTH}
        height={HEIGHT}
      />
      <Composition
        id="WinningPitch"
        component={PitchVideo}
        durationInFrames={Math.round(59.0 * FPS)}
        fps={FPS}
        width={WIDTH}
        height={HEIGHT}
      />
    </>
  );
};

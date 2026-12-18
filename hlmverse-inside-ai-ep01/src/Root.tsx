import {Composition} from 'remotion';
import {InsideAI} from './Video';
import {DURATION, FPS, H, W} from './timeline';
import {Cover} from './Cover';

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition id="InsideAI01" component={InsideAI} durationInFrames={DURATION} fps={FPS} width={W} height={H} />
      {/* Instagram cover: render one frame with `npm run cover` */}
      <Composition id="Cover" component={Cover} durationInFrames={DURATION} fps={FPS} width={W} height={H} />
    </>
  );
};

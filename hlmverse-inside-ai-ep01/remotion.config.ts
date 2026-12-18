import {Config} from '@remotion/cli/config';

Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(95);
// No GPU in CI/cloud: ANGLE + SwiftShader gives deterministic WebGL.
Config.setChromiumOpenGlRenderer('swangle');
Config.setConcurrency(4);

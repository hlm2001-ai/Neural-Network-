/**
 * MNIST-style preprocessing, the same recipe used to build MNIST itself:
 *  1. crop to the ink's bounding box
 *  2. scale so the longer side is 20 px (aspect ratio kept, area-averaged)
 *  3. paste into 28×28 so the centre of mass sits at the centre
 * Without this, a digit drawn small or off-centre looks nothing like the training data.
 */
export interface Preprocessed {
  image: Float32Array; // 28×28, 0..1, ink = 1
  cropped: { data: Float32Array; w: number; h: number }; // after step 2 (≤ 20×20)
  bbox: { x: number; y: number; w: number; h: number }; // in source pixels
  centerOfMass: { x: number; y: number }; // in the 28×28 image, after centring
}

/** `src` is a W×H grayscale image, ink = 1. Returns null when nothing has been drawn. */
export function preprocessDigit(src: Float32Array, W: number, H: number, threshold = 0.1): Preprocessed | null {
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (src[y * W + x] > threshold) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return null;
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  const scale = 20 / Math.max(bw, bh);
  const cw = Math.max(1, Math.round(bw * scale)), ch = Math.max(1, Math.round(bh * scale));

  // area-average downsampling
  const crop = new Float32Array(cw * ch);
  for (let cy = 0; cy < ch; cy++) {
    const sy0 = y0 + cy / scale, sy1 = y0 + (cy + 1) / scale;
    for (let cx = 0; cx < cw; cx++) {
      const sx0 = x0 + cx / scale, sx1 = x0 + (cx + 1) / scale;
      let sum = 0, area = 0;
      for (let sy = Math.floor(sy0); sy < Math.ceil(sy1); sy++) {
        const wy = Math.min(sy + 1, sy1) - Math.max(sy, sy0);
        if (wy <= 0 || sy >= H) continue;
        for (let sx = Math.floor(sx0); sx < Math.ceil(sx1); sx++) {
          const wx = Math.min(sx + 1, sx1) - Math.max(sx, sx0);
          if (wx <= 0 || sx >= W) continue;
          sum += src[sy * W + sx] * wx * wy;
          area += wx * wy;
        }
      }
      crop[cy * cw + cx] = area > 0 ? Math.min(1, sum / area) : 0;
    }
  }

  // centre of mass of the crop
  let m = 0, mx = 0, my = 0;
  for (let y = 0; y < ch; y++)
    for (let x = 0; x < cw; x++) {
      const v = crop[y * cw + x];
      m += v; mx += v * x; my += v * y;
    }
  const comX = m > 0 ? mx / m : cw / 2, comY = m > 0 ? my / m : ch / 2;
  const offX = Math.round(13.5 - comX), offY = Math.round(13.5 - comY);

  const image = new Float32Array(784);
  for (let y = 0; y < ch; y++)
    for (let x = 0; x < cw; x++) {
      const tx = x + offX, ty = y + offY;
      if (tx >= 0 && ty >= 0 && tx < 28 && ty < 28) image[ty * 28 + tx] = crop[y * cw + x];
    }
  let M = 0, MX = 0, MY = 0;
  for (let i = 0; i < 784; i++) { M += image[i]; MX += image[i] * (i % 28); MY += image[i] * Math.floor(i / 28); }
  return {
    image,
    cropped: { data: crop, w: cw, h: ch },
    bbox: { x: x0, y: y0, w: bw, h: bh },
    centerOfMass: { x: M ? MX / M : 13.5, y: M ? MY / M : 13.5 },
  };
}

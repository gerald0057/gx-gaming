import { devices, type ProductId } from './devices';
import { orbitLayout, posterPose } from './layout.js';

// Each footprint is in units of the resting silhouette width. Audio rests on
// the ear pads or the transmitter base, not on the center of its tall shell.
const feet = {
  'gx-mouse': { x: 0, y: 0.155, w: 1.04, h: 0.37, angle: -28, shape: 2.6 },
  'gx-mk': { x: 0, y: 0.088, w: 1.02, h: 0.27, angle: -6, shape: 6 },
  'gx-headset': { x: -0.02, y: 0.53, w: 0.76, h: 0.26, angle: -7, shape: 2 },
  'gx-mic': { x: -0.03, y: 0.64, w: 0.81, h: 0.31, angle: -9, shape: 3.8 },
} satisfies Record<
  ProductId,
  { x: number; y: number; w: number; h: number; angle: number; shape: number }
>;
const stamps = new Map<number, HTMLCanvasElement | null>();
function stamp(shape: number) {
  if (stamps.has(shape)) return stamps.get(shape);
  const tile = document.createElement('canvas');
  tile.width = 160;
  tile.height = 100;
  const ctx = tile.getContext('2d');
  if (!ctx) {
    stamps.set(shape, null);
    return null;
  }
  const pixels = ctx.createImageData(tile.width, tile.height);
  for (let y = 0; y < tile.height; y++) {
    for (let x = 0; x < tile.width; x++) {
      const u = Math.abs((2 * x + 1) / tile.width - 1);
      const v = Math.abs((2 * y + 1) / tile.height - 1);
      const r = (u ** shape + v ** shape) ** (1 / shape);
      const t = Math.max(0, Math.min(1, (1 - r) / 0.83));
      pixels.data[(y * tile.width + x) * 4 + 3] = Math.round(255 * t * t * (3 - 2 * t));
    }
  }
  ctx.putImageData(pixels, 0, 0);
  stamps.set(shape, tile);
  return tile;
}

export function drawShadows(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  phase: number,
  motion: { hovered: number; hover: number; detail: number },
) {
  if (width < 1 || height < 1) return;
  // The masks contain only low spatial frequencies. CSS pixels are sufficient
  // here even on a Retina display, and the layer does no work at rest.
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);
  const visible = 1 - motion.detail;
  if (visible <= 0.002) return;
  const layout = orbitLayout(width, height);
  devices.forEach(({ id }, i) => {
    const foot = feet[id];
    const mask = stamp(foot.shape);
    if (!mask) return;
    // Omit hover from the shared projection: the receiving plane stays put.
    const pose = posterPose(width, height, i, phase, layout);
    const lift = motion.hovered === i ? motion.hover : 0;
    const w = pose.width;
    const groundY =
      foot.y - (1 - layout.wide) * (id === 'gx-mouse' || id === 'gx-mk' ? 0.03 : 0.012);
    ctx.save();
    ctx.translate(pose.x + w * foot.x, pose.y + w * groundY);
    ctx.rotate(
      ((foot.angle + pose.roll + pose.yaw * (id === 'gx-mk' ? -0.3 : 0.35)) * Math.PI) / 180,
    );
    ctx.scale(w, w);
    const shade = (x: number, y: number, sx: number, sy: number, alpha: number) => {
      ctx.globalAlpha = alpha * visible * (0.42 + 0.58 * pose.near ** 1.2);
      ctx.drawImage(mask, x - sx / 2, y - sy / 2, sx, sy);
    };
    // Broad shadow points away from the rear softbox. Its penumbra widens as
    // the device lifts; the close-contact portion loses density first.
    shade(
      -0.085 - 0.035 * lift,
      0.06 + 0.025 * lift,
      foot.w * (1.52 + 0.19 * lift),
      foot.h * (1.95 + 0.52 * lift),
      0.39 - 0.07 * lift,
    );
    shade(
      -0.025,
      0.022,
      foot.w * (1.13 + 0.18 * lift),
      foot.h * (1.27 + 0.58 * lift),
      0.63 - 0.32 * lift,
    );
    if (id === 'gx-headset') {
      shade(-0.2, 0.02, 0.34, 0.16, 0.72 * (1 - lift));
      shade(0.18, -0.015, 0.34, 0.15, 0.72 * (1 - lift));
    } else {
      shade(0, 0, foot.w, foot.h, 0.76 * (1 - lift));
    }
    ctx.restore();
  });
}

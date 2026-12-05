import { devices } from './devices.js';

const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (start, end, value) => {
  const t = clamp((value - start) / (end - start), 0, 1);
  return t * t * (3 - 2 * t);
};

export function orbitLayout(width, height) {
  // A tall, half-width desktop window should still show a full-size product.
  const wide = smooth(0.93, 1.43, width / height) * smooth(820, 1210, width);
  const phone = 1 - smooth(540, 715, width);
  return {
    nearX: mix(0.525, 0.67, wide),
    nearY: mix(0.585, 0.56, wide),
    farX: mix(mix(0.64, 0.735, phone), 0.72, wide),
    farY: mix(0.32, 0.24, wide),
    sideX: mix(mix(0.32, 0.305, phone), 0.15, wide),
    sideY: mix(0.003, -0.012, wide),
    nearDepth: 3.5,
    farDepth: 7.65,
    elevation: mix(20.5, 33, wide),
    wide,
  };
}

const footprints = {
  'gx-mouse': { base: 500, max: 605, vw: 0.362, narrow: 0.73, phone: 0.76, height: 0.78 },
  'gx-mk': { base: 635, max: 760, vw: 0.465, narrow: 0.852, phone: 0.905, height: 1.27 },
  'gx-headset': { base: 389, max: 485, vw: 0.302, narrow: 0.59, phone: 0.71, height: 0.48 },
  'gx-mic': { base: 271, max: 345, vw: 0.202, narrow: 0.45, phone: 0.55, height: 0.39 },
};

export function posterPose(
  width,
  height,
  index,
  phase,
  layout = orbitLayout(width, height),
  interaction = {},
) {
  const angle = ((phase - index) * 2 * Math.PI) / devices.length;
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const near = (1 + c) / 2;
  const { nearX, nearY, farX, farY, sideX, sideY, nearDepth, farDepth } = layout;
  const orbitDepth = mix(farDepth, nearDepth, near);
  const midDepth = (nearDepth + farDepth) / 2;
  const projected = (a, b, side) =>
    (nearDepth * a * near + farDepth * b * (1 - near) + side * midDepth * s) / orbitDepth;
  const item = footprints[devices[index].id];
  const phone = 1 - smooth(540, 715, width);
  const margin = width < 600 ? 12 : 18;
  const targetWidth = Math.min(
    clamp(width * item.vw, item.base, item.max),
    width * mix(item.narrow, item.phone, phone),
    height * item.height,
    2 * (Math.min(nearX, 1 - nearX) * width - margin),
  );
  // Perspective and a modest display-scale change subordinate the other three slots.
  const breadth = (targetWidth * (0.44 + 0.56 * near ** 2.4) * nearDepth) / orbitDepth;
  const detail = interaction.detailIndex >= 0 ? clamp(interaction.detail || 0, 0, 1) : 0;
  const hover =
    interaction.hovered === index ? clamp(interaction.hover || 0, 0, 1) * (1 - detail) : 0;
  const selected = index === interaction.detailIndex;
  const x = clamp(
    width * projected(nearX, farX, sideX),
    margin + breadth / 2,
    width - margin - breadth / 2,
  );
  const y =
    height * projected(nearY, farY, sideY) -
    hover * Math.min(31, height * 0.038) * (0.5 + 0.5 * near);
  const orbitWidth = breadth * (1 + hover * (0.145 - 0.07 * near));
  // Audio uses the taller preview area so both the crown and boom stay in frame.
  const audio = devices[index].id === 'gx-headset' || devices[index].id === 'gx-mic';
  const heightPerWidth = [
    mix(0.64, 0.7, layout.wide),
    mix(0.33, 0.4, layout.wide),
    mix(1.23, 1.26, layout.wide),
    mix(1.55, 1.47, layout.wide),
  ][index];
  const topMargin = clamp(height * 0.027, 18, 30);
  const detailWidth = Math.min(
    targetWidth * 1.11,
    width - 2 * margin,
    (audio ? height * mix(0.8, 0.74, layout.wide) - 2 * topMargin : height * 0.65) / heightPerWidth,
  );
  const desiredX = width * mix(mix(0.72, 0.765, phone), 0.716, layout.wide);
  const detailX = Math.min(desiredX, width - margin - detailWidth / 2);
  const halfHeight = (detailWidth * heightPerWidth) / 2;
  const detailY = audio
    ? Math.max(height * 0.31, topMargin + halfHeight)
    : Math.min(height * 0.255, height * 0.508 - halfHeight);
  const depart = selected ? 0 : detail;
  return {
    x: selected ? mix(x, detailX, detail) : x + depart * (x - width / 2) * 0.34,
    y: selected ? mix(y, detailY, detail) : y - depart * height * 0.18,
    width: selected ? mix(orbitWidth, detailWidth, detail) : orbitWidth * (1 - 0.35 * depart),
    near,
    depth: selected ? mix(orbitDepth, nearDepth, detail) : orbitDepth + depart,
    yaw: (s * 17 + (1 - near) * 6) * (selected ? 1 - detail : 1),
    roll: s * 1.5 * (selected ? 1 - detail : 1),
    opacity: 1 - smooth(0.035, 0.77, depart),
  };
}

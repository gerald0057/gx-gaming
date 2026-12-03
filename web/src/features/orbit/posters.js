import { devices } from './devices.js';
import { orbitLayout, posterPose } from './layout.js';
import { HOVER_BREATH_MS, detailBreathPeriod, reactionDuration } from './lighting.js';

// Keep the transparent Blender renders interactive while the GLBs load or when
// WebGL is unavailable. This raster read is for silhouette picking only; lamp
// coverage is an offline render of actual emissive surfaces, never a color key.
function readPoster(image) {
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 768 / Math.max(image.naturalWidth, image.naturalHeight));
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const alpha = new Uint8Array(canvas.width * canvas.height);
  for (let i = 0; i < alpha.length; i++) {
    const p = i * 4;
    alpha[i] = pixels.data[p + 3];
  }
  return { width: canvas.width, height: canvas.height, alpha };
}

export function createPosters(container) {
  const first = container.querySelector('.projection');
  const firstSrc = first.querySelector('img').src;
  const slides = devices.map((device, i) => {
    const wrapper = i === 0 ? first : document.createElement('div');
    const image = i === 0 ? first.querySelector('img') : new Image();
    if (i !== 0) {
      wrapper.className = 'projection';
      wrapper.dataset.projection = String(i);
      image.alt = '';
      image.draggable = false;
      image.src = new URL(device.id + '.webp', firstSrc).href;
      wrapper.append(image);
      container.append(wrapper);
    }
    const lamp = document.createElement('i');
    lamp.className = 'poster-lamps';
    lamp.style.maskImage = 'url("' + new URL(device.id + '-lights.png', firstSrc).href + '")';
    wrapper.append(lamp);
    const slide = {
      wrapper,
      image,
      lamp,
      map: null,
      near: 0,
      visible: true,
      pulse: '',
      level: 1,
    };
    const prepare = () => {
      if (image.naturalWidth) slide.map = readPoster(image);
    };
    if (image.complete) prepare();
    else image.addEventListener('load', prepare, { once: true });
    return slide;
  });

  function draw(width, height, phase, state) {
    const layout = orbitLayout(width, height);
    const front = ((Math.round(phase) % slides.length) + slides.length) % slides.length;
    slides.forEach(({ wrapper, lamp }, i) => {
      const pose = posterPose(width, height, i, phase, layout, state);
      const style = wrapper.style;
      style.width = pose.width + 'px';
      style.left = pose.x + 'px';
      style.top = pose.y + 'px';
      style.opacity = String(pose.opacity ?? 1);
      style.transform =
        'translate(-50%,-50%) perspective(800px) rotateY(' +
        pose.yaw +
        'deg) rotate(' +
        pose.roll +
        'deg)';
      style.filter =
        'brightness(' +
        (0.42 + 0.64 * pose.near) +
        ') blur(' +
        (1 - pose.near) * 1.3 +
        'px) drop-shadow(0 12px 16px #02070888)';
      style.zIndex = String(Math.round(100 * pose.near));
      slides[i].near = pose.near;
      slides[i].visible = (pose.opacity ?? 1) > 0.1;
      const slide = slides[i];
      const studio = state.detailIndex >= 0;
      const detail = studio && state.detailIndex === i;
      const preview = detail ? state.light : state.galleryLights?.[i];
      const target = state.hoverTarget ?? (state.hover > 0 ? state.hovered : -1);
      const hovered = !studio && target === i && i === front;
      const saved =
        preview?.mode === 'off' ? 0 : Math.max(0, Math.min(1, preview?.brightness ?? 1));
      const level = hovered ? 1 : saved;
      const pulse = hovered
        ? 'showroom-pulse'
        : detail && preview?.mode === 'breathing' && level > 0
          ? 'pulsing'
          : '';
      const reactive = detail && preview?.mode === 'reactive';
      lamp.classList.toggle('reactive', reactive);
      lamp.classList.toggle('spectrum', detail && preview?.mode === 'spectrum');
      if (slide.triggeredAt !== state.triggeredAt || !reactive) {
        slide.reaction?.cancel();
        slide.reaction = null;
        slide.triggeredAt = state.triggeredAt;
        if (
          reactive &&
          state.triggeredAt !== null &&
          !matchMedia('(prefers-reduced-motion: reduce)').matches
        ) {
          slide.reaction = lamp.animate([{ opacity: level }, { opacity: 0 }], {
            duration: reactionDuration(preview),
            pseudoElement: '::after',
          });
        }
      }
      const period = hovered ? HOVER_BREATH_MS : detailBreathPeriod(preview);
      if (pulse !== slide.pulse) {
        const visible = slide.pulse
          ? Number.parseFloat(getComputedStyle(lamp, '::after').opacity)
          : slide.level;
        // CSS is the only waveform. Join its rising half at the visible level;
        // do this once on mode entry, not on every lift/layout frame.
        const start = level > 0 ? Math.max(0, Math.min(1, visible / level)) : 0;
        const offset = (Math.acos(1 - 2 * start) / (2 * Math.PI)) * period;
        lamp.style.setProperty('--pulse-delay', -offset + 'ms');
        if (slide.pulse) lamp.classList.remove(slide.pulse);
        if (pulse) lamp.classList.add(pulse);
        slide.pulse = pulse;
      }
      // The constant dark backing covers the authored lit pixels at the valley;
      // only the masked ::after changes brightness. Shell reflections stay still.
      lamp.style.setProperty('--lamp-color', preview?.color || '#6effd3');
      lamp.style.setProperty('--light-level', level);
      lamp.style.setProperty('--pulse-duration', period + 'ms');
      slide.level = level;
    });
  }
  function pick(x, y) {
    const ordered = slides
      .map((slide, index) => ({ slide, index }))
      .sort((a, b) => b.slide.near - a.slide.near);
    for (const { slide, index } of ordered) {
      if (!slide.visible || !slide.map) continue;
      const rect = slide.wrapper.getBoundingClientRect();
      const px = Math.floor(((x - rect.left) / rect.width) * slide.map.width);
      const py = Math.floor(((y - rect.top) / rect.height) * slide.map.height);
      if (px < 0 || py < 0 || px >= slide.map.width || py >= slide.map.height) continue;
      if (slide.map.alpha[py * slide.map.width + px] > 48) return index;
    }
    return -1;
  }
  return { draw, pick };
}

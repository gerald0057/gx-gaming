import { devices } from './devices.js';
import { orbitLayout, posterPose } from './layout.js';
import { createPosters } from './posters.js';
import { drawShadows } from './ground.js';

const wrap = (slot) => ((slot % devices.length) + devices.length) % devices.length;
const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
const smooth = (t) => t * t * (3 - 2 * t);
const easeOut = (t) => 1 - (1 - t) ** 3;

// Match speed at the join: the orbit accelerates to 3× its average speed
// at 38% of the flight, then brakes continuously into the selected slot.
function easeFlight(t) {
  const peak = 0.38;
  return t < peak ? t ** 3 / peak ** 2 : 1 - (1 - t) ** 3 / (1 - peak) ** 2;
}
// The component owns navigation and sessions. This controller owns scene motion and hit testing.
export function mountOrbit(root, { onSelect, onOpen, onBack }) {
  const lifetime = new AbortController();
  function listen(target, event, callback) {
    target.addEventListener(event, callback, { signal: lifetime.signal });
  }
  const surface = root.querySelector('#scene');
  const canvas = root.querySelector('#stage');
  const shadows = root.querySelector('.ground-shadows');
  const marker = surface.querySelector('.configuration-marker');
  const glyph = marker.querySelector('.config-glyph');
  let configurable = -1;
  const caption = root.querySelector('.product');
  const nameLabel = root.querySelector('#model');
  const typeLabel = root.querySelector('#detail');
  const positions = root.querySelector('.position');
  const studio = root.querySelector('#studio');
  const studioName = root.querySelector('#studio-name');
  const back = root.querySelector('#back-orbit');
  const nav = root.querySelector('.transport');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const posters = createPosters(root.querySelector('.projections'));
  const state = {
    hovered: -1,
    hoverTarget: -1,
    hover: 0,
    detailIndex: -1,
    detail: 0,
    light: null,
    galleryLights: [],
    triggeredAt: null,
  };
  const dots = devices.map((device, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'position-button';
    button.setAttribute('aria-label', 'Show ' + device.name);
    listen(button, 'click', () => choose(i));
    positions.append(button);
    return button;
  });

  let phase = 0;
  let slot = 0;
  let inStudio = false;
  let captionIndex = -1;
  let viewer;
  let pointer;

  let width = surface.clientWidth;
  let height = surface.clientHeight;
  const animations = new Map();

  function stop(channel) {
    cancelAnimationFrame(animations.get(channel));
    animations.delete(channel);
  }
  function tween(channel, ms, easing, progress, finish) {
    stop(channel);
    if (ms === 0 || reduced.matches) {
      progress(1);
      finish?.();
      return;
    }
    const begin = performance.now();
    function tick(now) {
      const t = clamp((now - begin) / ms, 0, 1);
      progress(easing(t));
      if (t < 1) animations.set(channel, requestAnimationFrame(tick));
      else {
        animations.delete(channel);
        finish?.();
      }
    }
    animations.set(channel, requestAnimationFrame(tick));
  }

  function redrawGround() {
    if (!shadows.hidden) drawShadows(shadows, width, height, phase, state);
  }
  function renderScene() {
    redrawGround();
    if (viewer) viewer.setView(phase, state);
    else posters.draw(width, height, phase, state);
  }
  // Keep the light on the ground even when the product lifts on hover. Both
  // renderers fit their models using this same unlifted camera projection.
  function placeMarker() {
    if (configurable < 0) return;
    const layout = orbitLayout(width, height);
    const pose = posterPose(width, height, configurable, phase, layout);
    const breadth = pose.width * 1.18;
    marker.style.left = pose.x + 'px';
    marker.style.top = pose.y + pose.width * (0.182 - 0.057 * layout.wide) + 'px';
    marker.style.width = breadth + 'px';
    marker.style.height = breadth * Math.sin((layout.elevation * Math.PI) / 180) * 0.89 + 'px';
    marker.style.setProperty('--depth-opacity', 0.32 + 0.68 * pose.near ** 3);
  }
  function markerState() {
    const front =
      configurable === wrap(slot) &&
      !inStudio &&
      state.detailIndex < 0 &&
      !pointer?.dragging &&
      Math.abs(phase - slot) < 0.08;
    marker.toggleAttribute('data-front', front);
    marker.toggleAttribute('data-hover', front && state.hoverTarget === configurable);
    surface.toggleAttribute('data-configurable', front);
    const product = devices[wrap(Math.round(phase))];
    const label = (front ? '配置 ' : '打开 ') + product.name + '。使用左右方向键切换设备。';
    if (surface.getAttribute('aria-label') !== label) surface.setAttribute('aria-label', label);
  }
  function draw(direction = 0) {
    placeMarker();
    markerState();
    renderScene();
    const seat = Math.round(phase);
    const i = wrap(seat);
    if (i !== captionIndex) {
      captionIndex = i;
      nameLabel.textContent = devices[i].name;
      typeLabel.textContent = devices[i].type;
    }
    const offset = phase - seat;
    const visibility = reduced.matches ? 1 : smooth(clamp(1 - 2 * Math.abs(offset), 0, 1));
    caption.style.opacity = visibility;
    caption.style.transform =
      'translateY(' + (offset * direction <= 0 ? 22 : -8) * (1 - visibility) + 'px)';
  }

  function hover(i, instant = false) {
    if (i === state.hoverTarget && !instant) return;
    state.hoverTarget = i;
    markerState();
    renderScene();
    surface.dataset.hovered = devices[i]?.id || '';
    const before = state.hovered;
    const start = state.hover;
    // When moving between objects the previous subject lowers before the next rises.
    function animate(from, to, ms, done) {
      tween(
        'hover',
        instant ? 0 : ms,
        easeOut,
        (t) => {
          state.hover = from + (to - from) * t;
          renderScene();
        },
        done,
      );
    }
    if (i < 0 || (before !== i && start > 0)) {
      animate(start, 0, 110, () => {
        state.hovered = i;
        if (i >= 0) animate(0, 1, 175);
      });
    } else {
      state.hovered = i;
      animate(start, 1, 175);
    }
  }

  function settle(next, { snap = false, notify = true, released = false } = {}) {
    pointer = undefined;
    marker.removeAttribute('data-pressed');
    surface.classList.remove('dragging');
    hover(-1, true);
    slot = next;
    const i = wrap(slot);
    surface.dataset.device = devices[i].name;
    dots.forEach((dot, j) => {
      if (i === j) dot.setAttribute('aria-current', 'true');
      else dot.removeAttribute('aria-current');
    });
    if (notify) onSelect(devices[i].id);
    const start = phase;
    const distance = slot - start;
    const duration = clamp((released ? 460 : 740) * Math.sqrt(Math.abs(distance)), 165, 1040);
    tween(
      'orbit',
      snap || Math.abs(distance) < 0.001 ? 0 : duration,
      released ? easeOut : easeFlight,
      (t) => {
        phase = start + distance * t;
        draw(Math.sign(distance));
      },
    );
  }
  function choose(i) {
    if (!inStudio) settle(i + devices.length * Math.round((phase - i) / devices.length));
  }
  function rotate(by) {
    if (!inStudio) settle(slot + by);
  }
  listen(root.querySelector('#previous'), 'click', () => rotate(-1));
  listen(root.querySelector('#next'), 'click', () => rotate(1));

  function displayStudio(open, snap = false) {
    const i = wrap(slot);
    const device = devices[i];
    inStudio = open;
    markerState();
    state.triggeredAt = null;
    root.dataset.view = open ? 'studio' : 'orbit';
    nav.inert = open;
    surface.inert = open;
    studio.inert = !open;
    back.hidden = !open;
    const start = state.detail;
    if (open) {
      // Fly straight from the lifted pose under the pointer. Layout blends its
      // hover offset out as the model reaches the studio.
      stop('hover');
      state.hoverTarget = -1;
      surface.dataset.hovered = '';
      state.detailIndex = i;
      state.light = state.galleryLights[i] ?? device.defaultLight;
      studio.classList.toggle('studio-upcoming', Boolean(device.upcoming));
      root.querySelector('#studio-type').textContent = device.type;
      studioName.textContent = device.name;
      studio.hidden = false;
      if (!snap) studioName.focus({ preventScroll: true });
    } else {
      hover(-1, true);
      if (scrollY > 0) window.scrollTo({ top: 0, behavior: 'instant' });
      surface.focus({ preventScroll: true });
    }
    tween(
      'detail',
      snap ? 0 : (open ? 660 : 560) * Math.abs((open ? 1 : 0) - start),
      easeFlight,
      (t) => {
        state.detail = start + ((open ? 1 : 0) - start) * t;
        renderScene();
      },
      () => {
        if (open) {
          state.hovered = -1;
          state.hover = 0;
          renderScene();
          return;
        }
        studio.hidden = true;
        state.detailIndex = -1;
        markerState();
        state.light = null;
        renderScene();
      },
    );
  }
  function openDevice(i, keyboard = false) {
    if (inStudio || i < 0) return;
    if (wrap(slot) !== i || (!keyboard && Math.abs(phase - slot) > 0.08)) {
      choose(i);
      return;
    }
    stop('orbit');
    phase = slot;
    onOpen(devices[i].id);
  }
  listen(back, 'click', onBack);

  function setRoute(id, open, initial = false) {
    const i = Math.max(
      0,
      devices.findIndex((device) => device.id === id),
    );
    const changed = i !== wrap(slot);
    if (initial || changed) {
      const target = i + devices.length * Math.round((phase - i) / devices.length);
      settle(target, { snap: initial || open, notify: false });
    }
    if (open !== inStudio || (open && changed)) displayStudio(open, initial || (open && changed));
    else root.dataset.view = open ? 'studio' : 'orbit';
  }

  function pick(x, y) {
    if (marker.hasAttribute('data-front')) {
      const rect = glyph.getBoundingClientRect();
      if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom)
        return configurable;
    }
    return viewer ? viewer.pick(x, y) : posters.pick(x, y);
  }
  listen(surface, 'pointerdown', (e) => {
    if (inStudio || !e.isPrimary || e.button !== 0) return;
    const hit = pick(e.clientX, e.clientY);
    const configPress = marker.hasAttribute('data-front') && hit === configurable;
    pointer = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      hit,
      configPress,
      dragging: false,
      moved: false,
      origin: phase,
      travel: 0,
    };
    marker.toggleAttribute('data-pressed', configPress);
    surface.setPointerCapture(e.pointerId);
  });
  listen(surface, 'pointermove', (e) => {
    if (inStudio || !e.isPrimary) return;
    if (!pointer) {
      if (e.pointerType !== 'touch' && !animations.has('orbit')) hover(pick(e.clientX, e.clientY));
      return;
    }
    if (e.pointerId !== pointer.id) return;
    const dx = e.clientX - pointer.x,
      dy = e.clientY - pointer.y;
    if (Math.hypot(dx, dy) > 7) {
      pointer.moved = true;
      marker.removeAttribute('data-pressed');
    }
    if (!pointer.dragging) {
      if (Math.abs(dx) < 6 || Math.abs(dx) <= Math.abs(dy)) return;
      pointer.dragging = true;
      pointer.origin = phase;
      stop('orbit');
      hover(-1, true);
      surface.classList.add('dragging');
    }
    pointer.travel = dx / clamp(width * 0.36, 140, 410);
    if (reduced.matches) return;
    const next = pointer.origin + pointer.travel;
    const direction = Math.sign(next - phase);
    phase = next;
    draw(direction);
  });
  listen(surface, 'pointerleave', () => {
    if (!pointer && !inStudio) hover(-1);
  });
  function endPointer(e, cancelled) {
    if (!pointer || pointer.id !== e.pointerId) return;
    const gesture = pointer;
    pointer = undefined;
    marker.removeAttribute('data-pressed');
    surface.classList.remove('dragging');
    if (gesture.dragging) {
      let next = Math.round(gesture.origin + gesture.travel);
      if (cancelled) next = slot;
      else if (Math.abs(gesture.travel) >= 0.18 && next === Math.round(gesture.origin))
        next += Math.sign(gesture.travel);
      settle(next, { released: true });
    } else if (!cancelled && !gesture.moved && gesture.hit >= 0) {
      if (gesture.configPress && configurable !== gesture.hit) return;
      const end = pick(e.clientX, e.clientY);
      if (end === gesture.hit || end < 0) openDevice(gesture.hit);
    }
  }
  listen(surface, 'pointerup', (e) => endPointer(e, false));
  listen(surface, 'pointercancel', (e) => endPointer(e, true));
  listen(surface, 'lostpointercapture', (e) => endPointer(e, true));
  listen(surface, 'click', (e) => {
    if (e.detail === 0 && !e.pointerType) openDevice(wrap(slot), true);
  });
  listen(document, 'keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.repeat || e.defaultPrevented) return;
    if (
      document.querySelector('dialog[open]') ||
      e.target?.closest?.('input, select, textarea, [contenteditable="true"]')
    )
      return;
    if (inStudio) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onBack();
      }
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      rotate(e.key === 'ArrowRight' ? 1 : -1);
    } else if (e.target === surface && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      openDevice(wrap(slot), true);
    }
  });
  const observer = new ResizeObserver(() => {
    width = surface.clientWidth;
    height = surface.clientHeight;
    placeMarker();
    if (!viewer) renderScene();
    else redrawGround();
  });
  observer.observe(surface);
  listen(reduced, 'change', () => {
    settle(slot, { snap: true, notify: false });
    if (inStudio || state.detailIndex >= 0) displayStudio(inStudio, true);
  });
  surface.dataset.render = 'poster';

  async function enhance() {
    try {
      const { createOrbitScene } = await import('./scene.js');
      if (lifetime.signal.aborted) return;
      const assetRoot = new URL('../../', root.querySelector('.projection img').src);
      const scene = await createOrbitScene(canvas, assetRoot, lifetime.signal);
      if (!scene) return;
      if (lifetime.signal.aborted) {
        scene.dispose();
        return;
      }
      scene.setView(phase, state);
      viewer = scene;
      surface.dataset.render = 'webgl';
      canvas.addEventListener(
        'webglcontextlost',
        () => {
          viewer?.dispose();
          viewer = undefined;
          renderScene();
          surface.dataset.render = 'poster';
        },
        { once: true, signal: lifetime.signal },
      );
    } catch {
      if (lifetime.signal.aborted) return;
      surface.dataset.render = 'poster';
      renderScene();
    }
  }
  function dispose() {
    lifetime.abort();
    for (const id of animations.values()) cancelAnimationFrame(id);
    animations.clear();
    observer.disconnect();
    viewer?.dispose();
  }
  listen(window, 'pagehide', (e) => {
    if (!e.persisted) dispose();
  });
  return {
    loadModels() {
      if (window.WebGL2RenderingContext) void enhance();
    },
    setRoute,
    redrawGround,
    setConfigurable(id) {
      configurable = devices.findIndex((d) => d.id === id);
      marker.hidden = configurable < 0;
      if (id) marker.dataset.product = id;
      else {
        delete marker.dataset.product;
        marker.removeAttribute('data-pressed');
      }
      placeMarker();
      markerState();
    },
    testLight() {
      if (!inStudio || state.light?.mode !== 'reactive') return;
      state.triggeredAt = performance.now();
      renderScene();
    },
    setLights(lights) {
      state.galleryLights = lights;
      const i = state.detailIndex;
      if (i >= 0) state.light = lights[i] ?? devices[i].defaultLight;
      renderScene();
    },
    dispose,
  };
}

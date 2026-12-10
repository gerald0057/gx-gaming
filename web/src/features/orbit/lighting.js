export const HOVER_BREATH_MS = 1000;
export const DETAIL_BREATH_MS = 3200;

export function detailBreathPeriod(light) {
  return Number.isFinite(light?.periodMs)
    ? Math.min(6000, Math.max(500, light.periodMs))
    : DETAIL_BREATH_MS;
}

// Enter the rising half of the cosine at the current visible brightness.
export function breathLevel(elapsedMs, periodMs, startLevel = 0) {
  const phase = Math.acos(1 - 2 * Math.max(0, Math.min(1, startLevel)));
  return (1 - Math.cos(phase + (2 * Math.PI * elapsedMs) / periodMs)) / 2;
}

function brightness(light) {
  return light?.mode === 'off' ? 0 : (light?.brightness ?? 1);
}

export const reactionDuration = (light) =>
  Math.min(1000, Math.max(160, detailBreathPeriod(light) / 4));

// Each product retains its own phase while either renderer samples its lamp.
export function createLampPreview() {
  let hoverStart = null,
    hoverLevel = 0;
  let detailStart = null,
    detailLevel = 0,
    period = DETAIL_BREATH_MS;
  let previousDetail = 0,
    fromLevel = 0,
    last = null;
  return function sample(
    now,
    { hovered, detail = 0, gallery, light, reduced = false, triggeredAt = null },
  ) {
    const base = brightness(gallery);
    const config = light ?? gallery;
    const peak = brightness(config);
    const galleryHover = hovered && detail === 0;
    if (galleryHover && hoverStart === null) {
      hoverStart = now;
      hoverLevel = base;
    } else if (!galleryHover) hoverStart = null;
    let level = base;
    if (galleryHover)
      level = reduced ? 1 : breathLevel(now - hoverStart, HOVER_BREATH_MS, hoverLevel);

    const breathe = !reduced && detail > 0 && peak > 0 && config?.mode === 'breathing';
    const nextPeriod = detailBreathPeriod(config);
    if (breathe && detailStart === null) {
      detailStart = now;
      detailLevel = Math.min(1, (last ?? base) / peak);
    } else if (breathe && nextPeriod !== period) {
      // Keep both brightness and direction when the effect speed changes.
      detailStart = now - ((now - detailStart) * nextPeriod) / period;
    } else if (!breathe) detailStart = null;
    period = nextPeriod;
    const reactive = !reduced && detail > 0 && config?.mode === 'reactive';
    const reaction =
      reactive && triggeredAt !== null
        ? Math.max(0, 1 - (now - triggeredAt) / reactionDuration(config))
        : 0;
    if (detail > 0) {
      if (previousDetail === 0) fromLevel = last ?? base;
      if (detail < previousDetail) fromLevel = base;
      const setting =
        peak *
        (breathe ? breathLevel(now - detailStart, period, detailLevel) : reactive ? reaction : 1);
      level = fromLevel + (setting - fromLevel) * detail;
    }
    last = level;
    previousDetail = detail;
    return {
      level,
      animated:
        !reduced &&
        (galleryHover ||
          breathe ||
          (detail > 0 && peak > 0 && (config?.mode === 'spectrum' || reaction > 0))),
    };
  };
}

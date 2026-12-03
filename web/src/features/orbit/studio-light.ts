import { getActiveProfile } from '@gx-gaming/mouse-model';
import type { MouseDeviceSession } from '../../app/models';
import type { ModelLight } from './devices';

export interface LocalSettings {
  dpi: number;
  bindings: Record<string, string>;
  light: ModelLight;
}
export function sessionLight(session: MouseDeviceSession): ModelLight {
  const lighting = getActiveProfile(session.configuration).settings.lighting;
  const range = session.capabilities.lightingSpeed ?? { min: 0, max: 100 };
  const speed = Math.min(
    1,
    Math.max(0, (lighting.speed - range.min) / Math.max(1, range.max - range.min)),
  );
  return {
    mode:
      lighting.enabled && session.capabilities.rgbZoneCount
        ? lighting.effect === 'static'
          ? 'steady'
          : lighting.effect
        : 'off',
    color: lighting.color,
    brightness: lighting.brightness / 100,
    // The driver exposes a speed scale. Convert it to a period for the screen preview.
    periodMs: 6000 - 5500 * speed,
  };
}

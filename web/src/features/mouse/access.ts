import type { MouseCapabilities } from '@gx-gaming/mouse-model';
type Group = 'battery' | 'rate' | 'cpi' | 'profiles' | 'buttons' | 'macros' | 'lighting' | 'sensor';
/** Reference devices without an access table retain their own model behavior. */
export const allows = (caps: MouseCapabilities | undefined, group: Group, bit?: number): boolean =>
  !caps?.access ||
  (bit === undefined ? caps.access[group] !== 0 : !!(caps.access[group] & (1 << bit)));

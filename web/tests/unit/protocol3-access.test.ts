import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { createReferenceMouseDefinitions } from '@gx-gaming/reference-mouse';
import MouseLightingPanel from '../../src/features/mouse/MouseLightingPanel.vue';
import MousePerformancePanel from '../../src/features/mouse/MousePerformancePanel.vue';
import MouseMacrosPanel from '../../src/features/mouse/MouseMacrosPanel.vue';

// Every control uses the same advertised second-level mask as the adapter.
describe('protocol 3 access controls', () => {
  it('disables unavailable lighting writes and labels unreadable input', () => {
    const d = createReferenceMouseDefinitions()[0]!;
    const configuration = d.createDefaultConfiguration!();
    const panel = mount(MouseLightingPanel, {
      props: {
        capabilities: {
          ...d.capabilities,
          access: {
            battery: 0,
            rate: 0,
            cpi: 0,
            profiles: 0,
            buttons: 0,
            macros: 0,
            lighting: 16,
            sensor: 0,
          },
        },
        lighting: configuration.profiles[0]!.settings.lighting,
      },
    });
    expect(panel.get('#lighting-color').attributes('disabled')).toBeDefined();
    expect(panel.get('#lighting-brightness').attributes('disabled')).toBeUndefined();
    expect(panel.text()).toContain('未查询');
  });
  it('hides absent performance groups and disables read-only CPI selection', () => {
    const d = createReferenceMouseDefinitions()[0]!;
    const panel = mount(MousePerformancePanel, {
      props: {
        capabilities: {
          ...d.capabilities,
          access: {
            battery: 0,
            rate: 0,
            cpi: 1,
            profiles: 0,
            buttons: 0,
            macros: 0,
            lighting: 0,
            sensor: 0,
          },
        },
        settings: d.createDefaultConfiguration!().profiles[0]!.settings,
      },
    });
    expect(panel.text()).not.toContain('Polling rate');
    expect(panel.text()).not.toContain('Lift-off distance');
    expect(panel.get('button[aria-label="CPI stage 1"]').attributes('disabled')).toBeDefined();
    panel.unmount();
  });
  it('allows macro deletion without exposing upload mutations', async () => {
    const d = createReferenceMouseDefinitions()[0]!;
    const panel = mount(MouseMacrosPanel, {
      props: {
        capabilities: {
          ...d.capabilities,
          access: {
            battery: 0,
            rate: 0,
            cpi: 0,
            profiles: 0,
            buttons: 0,
            macros: 5,
            lighting: 0,
            sensor: 0,
          },
        },
        macros: [{ id: 'macro-0', name: 'Test', repeatMode: 'once', repeatCount: 1, actions: [] }],
      },
    });
    expect(panel.get('#macro-name').attributes('disabled')).toBeDefined();
    const deletion = panel.findAll('button').find((b) => b.text() === 'DELETE')!;
    expect(deletion.attributes('disabled')).toBeUndefined();
    await deletion.trigger('click');
    expect(panel.emitted('update')?.[0]).toEqual([[]]);
    panel.unmount();
  });
});

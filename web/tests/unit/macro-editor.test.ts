import { mount } from '@vue/test-utils';
import { defineComponent, h, ref } from 'vue';
import { describe, expect, it, vi } from 'vitest';
import { createReferenceMouseDefinitions } from '@gx-gaming/reference-mouse';
import { validateMouseConfiguration } from '@gx-gaming/mouse-model';
import MouseMacrosPanel from '../../src/features/mouse/MouseMacrosPanel.vue';

describe('macro editor', () => {
  it('changes action categories using type-compatible default values', async () => {
    const definition = createReferenceMouseDefinitions()[0]!;
    const configuration = ref(definition.createDefaultConfiguration());
    configuration.value.macros = [
      { id: 'macro', name: 'Test', repeatMode: 'once', repeatCount: 1, actions: [] },
    ];
    const rejected: string[] = [];
    const wrapper = mount(
      defineComponent(
        () => () =>
          h(MouseMacrosPanel, {
            capabilities: definition.capabilities,
            macros: configuration.value.macros,
            onUpdate(macros) {
              const next = { ...configuration.value, macros };
              try {
                validateMouseConfiguration(next, definition.capabilities);
                configuration.value = next;
              } catch (error) {
                rejected.push(String(error));
              }
            },
          }),
      ),
    );
    await wrapper.find('.add-action').trigger('click');
    const select = wrapper.find('.macro-action-row select');
    for (const type of ['key-down', 'mouse-down', 'delay', 'wheel', 'key-up']) {
      await select.setValue(type);
      expect(configuration.value.macros[0]!.actions[0]!.type).toBe(type);
    }
    expect(rejected).toEqual([]);
    wrapper.unmount();
  });
  it('records a key-only device without inventing unsupported delay opcodes', async () => {
    const definition = createReferenceMouseDefinitions()[0]!;
    const configuration = ref(definition.createDefaultConfiguration());
    configuration.value.macros = [
      { id: 'macro-0', name: 'Key only', repeatMode: 'once', repeatCount: 1, actions: [] },
    ];
    const capabilities = {
      ...definition.capabilities,
      macroActionTypes: ['key-down', 'key-up'] as const,
      macroMaxDelayMs: 1000,
    };
    const time = vi.spyOn(performance, 'now');
    const wrapper = mount(
      defineComponent(
        () => () =>
          h(MouseMacrosPanel, {
            capabilities,
            macros: configuration.value.macros,
            onUpdate(macros) {
              configuration.value = { ...configuration.value, macros };
            },
          }),
      ),
    );
    try {
      await wrapper
        .findAll('button')
        .find((button) => button.text().includes('RECORD KEYS'))!
        .trigger('click');
      time.mockReturnValue(100);
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA' }));
      await wrapper.vm.$nextTick();
      time.mockReturnValue(350);
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyA' }));
      await wrapper.vm.$nextTick();
      expect(configuration.value.macros[0]!.actions.map((action) => action.type)).toEqual([
        'key-down',
        'key-up',
      ]);
      expect(configuration.value.macros[0]!.actions[1]!.delayBeforeMs).toBe(250);
    } finally {
      wrapper.unmount();
      time.mockRestore();
    }
  });
});

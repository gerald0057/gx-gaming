import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import App from '../../src/app/App.vue';

vi.mock('@gx-gaming/reference-mouse', async (original) => {
  const module = await original<typeof import('@gx-gaming/reference-mouse')>();
  return {
    ...module,
    createReferenceMouseDefinitions: () =>
      module.createReferenceMouseDefinitions().map((definition) => ({
        ...definition,
        device: { ...definition.device, id: `catalog-${definition.device.uid}` },
      })),
  };
});

describe('application session selection', () => {
  it('edits and saves by UID when the catalog ID differs', async () => {
    const wrapper = mount(App);
    try {
      await vi.waitFor(() => expect(wrapper.text()).toContain('SYNCED'));
      await wrapper.get('button[aria-label="500 Hz"]').trigger('click');
      await vi.waitFor(() => expect(wrapper.text()).toContain('UNSAVED'));
      const save = wrapper
        .findAll('button')
        .find((button) => button.text().includes('SAVE ALL TO DEVICE'))!;
      await save.trigger('click');
      await vi.waitFor(() => expect(wrapper.text()).not.toContain('UNSAVED'));
      expect(wrapper.text()).toContain('SYNCED');
    } finally {
      wrapper.unmount();
    }
  });
});

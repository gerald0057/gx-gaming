import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import App from '../../src/app/App.vue';
import { createAppDriver } from '../../src/app/driver';

describe('application session selection', () => {
  it('edits and saves by UID when the catalog ID differs', async () => {
    const wrapper = mount(App, { props: { driver: createAppDriver({ demo: true }) } });
    try {
      await vi.waitFor(() => expect(wrapper.text()).toContain('SYNCED'));
      await wrapper.get('select[aria-label="Write behavior"]').setValue('preview');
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

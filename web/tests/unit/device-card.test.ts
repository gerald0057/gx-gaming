import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import DeviceCard from '../../src/components/DeviceCard.vue';

describe('DeviceCard', () => {
  it('emits selection for an available device', async () => {
    const wrapper = mount(DeviceCard, {
      props: {
        kind: 'mouse',
        index: '01',
        title: 'Gaming Mouse',
        subtitle: 'Precision',
        capabilityLabel: 'CPI / POLLING',
        deviceCount: 2,
      },
    });

    await wrapper.trigger('click');

    expect(wrapper.emitted('select')).toEqual([['mouse']]);
  });

  it('keeps a planned category selectable for preview', async () => {
    const wrapper = mount(DeviceCard, {
      props: {
        kind: 'keyboard',
        index: '02',
        title: 'Gaming Keyboard',
        subtitle: 'Coming soon',
        capabilityLabel: 'KEYMAP / RAPID TRIGGER',
        deviceCount: 0,
        planned: true,
      },
    });

    await wrapper.trigger('click');

    expect(wrapper.emitted('select')).toEqual([['keyboard']]);
    expect(wrapper.text()).toContain('SYSTEM PREVIEW');
  });
});

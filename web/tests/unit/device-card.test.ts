import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import DeviceCard from '../../src/components/DeviceCard.vue';

describe('DeviceCard', () => {
  it('emits selection for an available device', async () => {
    const wrapper = mount(DeviceCard, {
      props: {
        kind: 'mouse',
        title: 'Gaming Mouse',
        subtitle: 'Precision',
      },
    });

    await wrapper.trigger('click');

    expect(wrapper.emitted('select')).toEqual([['mouse']]);
  });

  it('does not emit selection for a future device', async () => {
    const wrapper = mount(DeviceCard, {
      props: {
        kind: 'keyboard',
        title: 'Gaming Keyboard',
        subtitle: 'Coming soon',
        disabled: true,
      },
    });

    await wrapper.trigger('click');

    expect(wrapper.emitted('select')).toBeUndefined();
  });
});

import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import App from '../../src/app/App.vue';
import DeviceOrbit from '../../src/features/orbit/DeviceOrbit.vue';
import { createAppDriver } from '../../src/app/driver';
import { createDeviceSession } from '@gx-gaming/device-runtime';
import { createReferenceMouseDefinitions } from '@gx-gaming/reference-mouse';
beforeEach(() => {
  history.replaceState(null, '', '/?device=gx-mk');
  localStorage.clear();
});
describe('orbit session selection', () => {
  it('shows a verified mouse before configuration finishes and keeps a subsequent manual choice', async () => {
    const driver = createAppDriver();
    const wrapper = mount(App, { props: { driver } });
    const definition = createReferenceMouseDefinitions()[0]!;
    definition.device.source = 'hid';
    const read = definition.configuration.read.bind(definition.configuration);
    let finishRead!: () => void;
    const gate = new Promise<void>((resolve) => (finishRead = resolve));
    definition.configuration.read = async (source) => {
      await gate;
      return read(source);
    };
    const session = createDeviceSession(definition);
    driver.manager.add(session);
    const connecting = session.connect();
    try {
      await nextTick();
      expect(wrapper.get('#scene').attributes('data-device')).toBe('GX Mouse');
      expect(wrapper.find('.configuration-marker:not([hidden])').exists()).toBe(false);
      wrapper.getComponent(DeviceOrbit).vm.$emit('open', 'gx-mouse');
      await nextTick();
      expect(wrapper.get('.connection-state').text()).toContain('正在读取设备配置');
      expect(wrapper.find('[aria-label="灵敏度数值"]').exists()).toBe(false);
      await wrapper.get('#back-orbit').trigger('click');
      await vi.waitFor(() => expect(wrapper.get('.orbit').attributes('data-view')).toBe('orbit'));
      await wrapper.get('[aria-label="Show GX MK"]').trigger('click');
      finishRead();
      await connecting;
      await nextTick();
      expect(wrapper.get('#scene').attributes('data-device')).toBe('GX MK');
      expect(wrapper.get('.configuration-marker:not([hidden])').attributes('data-product')).toBe(
        'gx-mouse',
      );
      await driver.manager.remove(session.getSnapshot().device.uid);
      await nextTick();
      expect(wrapper.find('.configuration-marker:not([hidden])').exists()).toBe(false);
    } finally {
      finishRead();
      await connecting;
      wrapper.unmount();
    }
  });

  it('follows newly ready models, keeps manual choices through refresh, and saves to the selected UID', async () => {
    const driver = createAppDriver();
    const sessions = createReferenceMouseDefinitions().map((d) => createDeviceSession(d));
    const wrapper = mount(App, { props: { driver } });
    try {
      for (const s of sessions) {
        driver.manager.add(s);
        await s.connect();
      }
      await vi.waitFor(() => expect(wrapper.get('.connect-orbit').text()).toContain('2'));
      expect(wrapper.get('#scene').attributes('data-device')).toBe('GX Mouse');
      await wrapper.get('[aria-label="Show GX MK"]').trigger('click');
      const [a, b] = driver.manager.getSnapshots();
      await driver.manager.getSession(a!.device.uid)!.refreshConfiguration();
      expect(wrapper.get('#scene').attributes('data-device')).toBe('GX MK');
      await wrapper.get('[aria-label="Show GX Mouse"]').trigger('click');
      wrapper.getComponent(DeviceOrbit).vm.$emit('open', 'gx-mouse');
      await nextTick();
      await wrapper.get('select[aria-label="当前设备"]').setValue(b!.device.id);
      await wrapper.get('select[aria-label="写入方式"]').setValue('preview');
      await wrapper.get('input[aria-label="灵敏度数值"]').setValue('3200');
      await vi.waitFor(() =>
        expect(driver.manager.getSession(b!.device.uid)!.getSnapshot().dirty).toBe(true),
      );
      expect(driver.manager.getSession(a!.device.uid)!.getSnapshot().dirty).toBe(false);
      await wrapper
        .findAll('button')
        .find((el) => el.text() === '保存到设备')!
        .trigger('click');
      await vi.waitFor(() =>
        expect(driver.manager.getSession(b!.device.uid)!.getSnapshot().dirty).toBe(false),
      );
    } finally {
      wrapper.unmount();
    }
  });
  it('pins an open studio while another device arrives and follows it on return', async () => {
    history.replaceState(null, '', '/?device=gx-mk&view=studio');
    const driver = createAppDriver();
    const wrapper = mount(App, { props: { driver } });
    try {
      const session = createDeviceSession(createReferenceMouseDefinitions()[0]!);
      driver.manager.add(session);
      await session.connect();
      await nextTick();
      expect(wrapper.get('#studio-name').text()).toBe('GX MK');
      expect(wrapper.find('select[aria-label="当前设备"]').exists()).toBe(false);
      await wrapper.get('#back-orbit').trigger('click');
      expect(wrapper.get('#scene').attributes('data-device')).toBe('GX Mouse');
      expect(wrapper.get('.orbit').attributes('data-view')).toBe('orbit');
    } finally {
      wrapper.unmount();
    }
  });

  it('matches the reported model or SKU and leaves unknown devices out of the orbit', async () => {
    const driver = createAppDriver();
    const wrapper = mount(App, { props: { driver } });
    try {
      await wrapper.get('[aria-label="Show GX Mic"]').trigger('click');
      const unknown = createReferenceMouseDefinitions()[0]!;
      Object.assign(unknown.device, { model: 'Other', sku: 'OTHER' });
      const unknownSession = createDeviceSession(unknown);
      driver.manager.add(unknownSession);
      await unknownSession.connect();
      await nextTick();
      expect(wrapper.get('#scene').attributes('data-device')).toBe('GX Mic');
      const keyboard = createReferenceMouseDefinitions()[1]!;
      Object.assign(keyboard.device, { kind: 'keyboard', model: '', sku: 'gx-mk' });
      const session = createDeviceSession(keyboard);
      driver.manager.add(session);
      await session.connect();
      await nextTick();
      expect(wrapper.get('#scene').attributes('data-device')).toBe('GX MK');
    } finally {
      wrapper.unmount();
    }
  });

  it('lists a newly authorized keyboard only on request and does not expose hardware settings after identification', async () => {
    history.replaceState(null, '', '/?device=gx-headset');
    const keyboard = {
      id: 'keyboard',
      vendorId: 0xa700,
      productId: 0x2001,
      productName: 'GX MK',
      collections: [],
    };
    let authorized: (typeof keyboard)[] = [];
    let changed: (() => void) | undefined;
    const open = vi.fn(async () => {
      throw new Error('No keyboard configuration protocol');
    });
    const driver = createAppDriver({
      host: {
        supported: true,
        authorizedDevices: async () => authorized,
        requestDevices: async () => [],
        onDevicesChanged(listener) {
          changed = listener;
          return () => {
            changed = undefined;
          };
        },
        open,
      },
    });
    const wrapper = mount(App, { props: { driver } });
    try {
      await nextTick();
      authorized = [keyboard];
      await changed!();
      await nextTick();
      expect(wrapper.get('#scene').attributes('data-device')).toBe('GX Headset');
      await wrapper.get('.connect-orbit').trigger('click');
      const choice = wrapper
        .get('dialog')
        .findAll('button')
        .find((b) => b.text().includes('GX MK'))!;
      await choice.trigger('click');
      await vi.waitFor(() => expect(wrapper.get('#scene').attributes('data-device')).toBe('GX MK'));
      wrapper.getComponent(DeviceOrbit).vm.$emit('open', 'gx-mk');
      await nextTick();
      expect(wrapper.get('#studio-name').text()).toBe('GX MK');
      expect(wrapper.find('[role="tab"]').exists()).toBe(false);
      expect(wrapper.find('.configuration-marker:not([hidden])').exists()).toBe(false);
      expect(open).not.toHaveBeenCalled();
    } finally {
      wrapper.unmount();
    }
    expect(changed).toBeUndefined();
  });
});

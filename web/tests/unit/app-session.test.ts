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
    const driver = createAppDriver({ demo: false });
    const wrapper = mount(App, { props: { driver } });
    const definition = createReferenceMouseDefinitions()[0]!;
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
    } finally {
      finishRead();
      await connecting;
      wrapper.unmount();
    }
  });

  it('follows newly ready models, keeps manual choices through refresh, and saves to the selected UID', async () => {
    const driver = createAppDriver({ demo: true });
    const wrapper = mount(App, { props: { driver } });
    try {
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
    const driver = createAppDriver({ demo: false });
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
    const driver = createAppDriver({ demo: false });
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

  it('follows an authorized USB product name and defers its return while editing another model', async () => {
    history.replaceState(null, '', '/?device=gx-headset');
    const keyboard = {
      id: 'keyboard',
      vendorId: 0xa700,
      productId: 0x2001,
      productName: 'GX MK',
      collections: [],
    };
    const other = [
      { ...keyboard, id: 'other', productName: 'Another Keyboard' },
      { ...keyboard, id: 'foreign', vendorId: 0xffff },
    ];
    let allowed = [...other];
    let changed: (() => void) | undefined;
    const open = vi.fn(async () => {
      throw new Error('Preview devices only announce their name');
    });
    const driver = createAppDriver({
      demo: false,
      host: {
        supported: true,
        authorizedDevices: async () => allowed,
        onDevicesChanged(listener) {
          changed = listener;
          return () => {
            changed = undefined;
          };
        },
        requestDevices: async () => [],
        open,
      },
    });
    const wrapper = mount(App, { props: { driver } });
    try {
      await nextTick();
      expect(wrapper.get('#scene').attributes('data-device')).toBe('GX Headset');
      allowed = [...other, keyboard];
      changed!();
      await vi.waitFor(() => expect(wrapper.get('#scene').attributes('data-device')).toBe('GX MK'));
      await wrapper.get('[aria-label="Show GX Mouse"]').trigger('click');
      changed!();
      await nextTick();
      expect(wrapper.get('#scene').attributes('data-device')).toBe('GX Mouse');
      wrapper.getComponent(DeviceOrbit).vm.$emit('open', 'gx-mouse');
      await nextTick();
      allowed = [...other];
      changed!();
      await nextTick();
      allowed.push(keyboard);
      changed!();
      await nextTick();
      expect(wrapper.get('#studio-name').text()).toBe('GX Mouse');
      await wrapper.get('#back-orbit').trigger('click');
      await vi.waitFor(() => expect(wrapper.get('#scene').attributes('data-device')).toBe('GX MK'));
      expect(open).not.toHaveBeenCalled();
    } finally {
      wrapper.unmount();
    }
    expect(changed).toBeUndefined();
  });
});

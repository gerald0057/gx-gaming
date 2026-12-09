import { createDeviceSession } from '@gx-gaming/device-runtime';
import { createGxClient, Command, decodeFrame, decodeRequest } from '@gx-gaming/gx-protocol';
import { discoverGxMouseDefinitions, sdkMousePreset } from '@gx-gaming/gx-mouse';
import { createGxSimulator, createSimulatedGxMice } from '@gx-gaming/gx-mouse/simulator';
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import App from '../../src/app/App.vue';
import DeviceOrbit from '../../src/features/orbit/DeviceOrbit.vue';
import MouseDevicePanel from '../../src/features/mouse/MouseDevicePanel.vue';
import { createAppDriver } from '../../src/app/driver';

afterEach(() => {
  localStorage.clear();
  history.replaceState(null, '', '/');
});
async function studio() {
  history.replaceState(null, '', '/?usb-loopback=1');
  const driver = createAppDriver();
  const { client, definitions } = await createSimulatedGxMice();
  for (const definition of definitions) {
    definition.device.source = 'hid';
    const session = createDeviceSession(definition);
    driver.manager.add(session);
    await session.connect();
  }
  const wrapper = mount(App, { props: { driver } });
  await vi.waitFor(() => expect(wrapper.get('.connect-orbit').text()).toContain('2'));
  wrapper.getComponent(DeviceOrbit).vm.$emit('open', 'gx-mouse');
  await nextTick();
  return { driver, wrapper, close: () => client.close() };
}
describe('protocol 3.0 UI', () => {
  it('resets one RAM profile using RESET_DEFAULTS when rate and CPI are read-only', async () => {
    const simulator = createGxSimulator({ access: { profiles: 33, rate: 1, cpi: 1 } });
    const channel = simulator.openChannel();
    const commands: number[] = [];
    const resets: unknown[] = [];
    const client = createGxClient({
      ...channel,
      async send(report) {
        commands.push(decodeFrame(report.data).command);
        const request = decodeRequest(decodeFrame(report.data));
        if (request.command === Command.RESET_DEFAULTS) resets.push(request.args);
        await channel.send(report);
      },
    });
    const definitions = await discoverGxMouseDefinitions(
      client,
      { vendorId: 0xa700, productId: 0x1000, productName: 'GX Simulator' },
      sdkMousePreset.controls,
    );
    const driver = createAppDriver();
    const session = createDeviceSession(definitions[1]!);
    driver.manager.add(session);
    await session.connect();
    expect(session.getSnapshot().configuration.profiles[0]!.settings.reportRate).toBe(2000);
    history.replaceState(
      null,
      '',
      '/?device=gx-mouse&view=studio&module=profiles&instance=' + session.getSnapshot().device.id,
    );
    const wrapper = mount(App, { props: { driver } });
    try {
      await vi.waitFor(() => expect(wrapper.text()).toContain('RAM Profiles'));
      commands.length = 0;
      await wrapper
        .findAll('button')
        .find((b) => b.text() === 'RESET')!
        .trigger('click');
      await vi.waitFor(() =>
        expect(session.getSnapshot().configuration.profiles[0]!.settings.reportRate).toBe(1000),
      );
      expect(
        commands.filter((command) =>
          new Set<number>([
            Command.RESET_DEFAULTS,
            Command.SET_RATE,
            Command.SET_CPI_STATE,
            Command.SET_LIGHTING,
            Command.SET_SENSOR,
          ]).has(command),
        ),
      ).toEqual([Command.RESET_DEFAULTS]);
      await vi.waitFor(() => expect(session.getSnapshot().saving).toBe(false));
      expect(session.getSnapshot().errorMessage).toBeFalsy();
      expect(resets).toEqual([{ profile: 1 }]);
    } finally {
      wrapper.unmount();
      await client.close();
    }
  });
  it('offers only reported fixed CPI presets and no Flash/save/preview controls', async () => {
    const x = await studio();
    try {
      expect(x.wrapper.find('input[aria-label="灵敏度数值"]').exists()).toBe(false);
      expect(x.wrapper.find('input[aria-label="指针灵敏度"]').exists()).toBe(false);
      expect(x.wrapper.find('select[aria-label="写入方式"]').exists()).toBe(false);
      const button = x.wrapper.findAll('button').find((b) => b.text() === '1,800')!;
      await button.trigger('click');
      await vi.waitFor(() =>
        expect(
          x.driver.manager.getSnapshots()[0]!.configuration.profiles[0]!.settings.activeCpiStage,
        ).toBe(3),
      );
      await vi.waitFor(() => expect(x.wrapper.text()).toContain('命令已应答'));
      expect(x.wrapper.text()).not.toContain('模拟快照');
    } finally {
      x.wrapper.unmount();
      await x.close();
    }
  });
  it('keeps test inputs separate from fixed GET values and reloads on demand', async () => {
    const x = await studio();
    try {
      await x.wrapper.get('#gx-tab-lighting').trigger('click');
      await x.wrapper.get('input[aria-label="亮度"]').setValue('80');
      await vi.waitFor(() => expect(x.wrapper.text()).toContain('命令已应答'));
      const snapshot = x.driver.manager.getSnapshots()[0]!;
      expect(snapshot.configuration.profiles[0]!.settings.lighting.brightness).toBe(80);
      expect(snapshot.deviceConfiguration!.profiles[0]!.settings.lighting.brightness).toBe(75);
      expect(x.wrapper.text()).toContain('仅打印');
      await x.wrapper
        .findAll('button')
        .find((b) => b.text() === '重新读取')!
        .trigger('click');
      await vi.waitFor(() =>
        expect(x.wrapper.get('input[aria-label="亮度"]').element).toHaveProperty('value', '75'),
      );
    } finally {
      x.wrapper.unmount();
      await x.close();
    }
  });
  it('shows unknown or known battery independently and removes BLE sleep configuration', async () => {
    const x = await studio();
    const snapshot = x.driver.manager.getSnapshots()[0]!;
    const panel = mount(MouseDevicePanel, {
      props: {
        device: snapshot.device,
        capabilities: snapshot.capabilities,
        battery: { percent: null, charge: 'unknown' },
      },
    });
    try {
      expect(panel.text()).toContain('电量未知');
      expect(panel.text()).toContain('充电状态未知');
      expect(panel.text()).not.toContain('Idle & sleep');
      await panel.setProps({ battery: { percent: 80, charge: 'charging' } });
      expect(panel.text()).toContain('80%');
      expect(panel.text()).toContain('充电中');
      await panel.setProps({ capabilities: { ...snapshot.capabilities, battery: false } });
      expect(panel.find('[data-testid="battery-status"]').exists()).toBe(false);
    } finally {
      panel.unmount();
      x.wrapper.unmount();
      await x.close();
    }
  });
  it('shows device read after a failed command is discarded, never a successful ACK', async () => {
    const f = await createSimulatedGxMice();
    const definition = f.definitions[0]!;
    definition.configuration.apply = async () => {
      throw new Error('Device BUSY');
    };
    const driver = createAppDriver();
    const session = createDeviceSession(definition);
    driver.manager.add(session);
    await session.connect();
    history.replaceState(null, '', '/');
    const wrapper = mount(App, { props: { driver } });
    try {
      wrapper.getComponent(DeviceOrbit).vm.$emit('open', 'gx-mouse');
      await nextTick();
      await wrapper.get('#gx-tab-lighting').trigger('click');
      await wrapper.get('input[aria-label="亮度"]').setValue('80');
      await vi.waitFor(() => expect(wrapper.text()).toContain('Device BUSY'));
      await wrapper
        .findAll('button')
        .find((b) => b.text() === '重新读取')!
        .trigger('click');
      await vi.waitFor(() => expect(wrapper.text()).toContain('设备已读取'));
      expect(wrapper.text()).not.toContain('命令已应答');
    } finally {
      wrapper.unmount();
      await f.client.close();
    }
  });
});

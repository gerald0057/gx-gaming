import { computed, onScopeDispose, shallowRef } from 'vue';
import type { DeviceManager } from '@gx-gaming/device-runtime';
import type { ConfigurationWriteMode, DeviceSessionSnapshot } from '@gx-gaming/device-contracts';

/** Vue owns subscriptions, not the device state machine. */
export function useDeviceRegistry<TConfiguration, TCapabilities>(
  manager: DeviceManager<TConfiguration, TCapabilities>,
) {
  const sessions = shallowRef<DeviceSessionSnapshot<TConfiguration, TCapabilities>[]>([]);
  const errors = new Map<string, string>();
  const refresh = () => {
    sessions.value = manager.getSnapshots().map((snapshot) => ({
      ...snapshot,
      errorMessage: errors.get(snapshot.device.uid) ?? snapshot.errorMessage,
    }));
  };
  const unsubscribe = manager.subscribe(refresh);
  const perform = async (uid: string, operation: () => Promise<void>) => {
    errors.delete(uid);
    try {
      await operation();
    } catch (error) {
      errors.set(uid, error instanceof Error ? error.message : String(error));
    }
    refresh();
  };
  onScopeDispose(() => {
    unsubscribe();
  });
  return {
    sessions,
    connectedCount: computed(
      () => sessions.value.filter((s) => s.connectionState === 'ready').length,
    ),
    async initialize() {
      errors.clear();
      await manager.initialize();
    },
    async updateConfiguration(uid: string, configuration: TConfiguration) {
      const session = manager.getSession(uid);
      if (session) await perform(uid, () => session.updateConfiguration(configuration));
    },
    async setWriteMode(uid: string, mode: ConfigurationWriteMode) {
      const session = manager.getSession(uid);
      if (session)
        await perform(uid, async () => {
          session.setWriteMode(mode);
        });
    },
    async refreshConfiguration(uid: string) {
      const session = manager.getSession(uid);
      if (session) await perform(uid, () => session.refreshConfiguration(true));
    },
    async resetConfiguration(uid: string, scope?: string) {
      const session = manager.getSession(uid);
      if (session) await perform(uid, () => session.resetConfiguration(scope));
    },
    async saveConfiguration(uid: string) {
      const session = manager.getSession(uid);
      if (session) await perform(uid, () => session.saveConfiguration());
    },
  };
}

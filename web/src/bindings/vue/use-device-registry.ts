import { computed, onScopeDispose, shallowRef } from 'vue';
import type { DeviceManager, DeviceSession } from '@gx-gaming/device-runtime';
import type { ConfigurationWriteMode, DeviceSessionSnapshot } from '@gx-gaming/device-contracts';

/** Vue owns subscriptions, not the device state machine. */
export function useDeviceRegistry<TConfiguration, TCapabilities>(
  manager: DeviceManager<TConfiguration, TCapabilities>,
) {
  const sessions = shallowRef<DeviceSessionSnapshot<TConfiguration, TCapabilities>[]>([]);
  // A UID can survive rediscovery; an error belongs to one session/connection only.
  const contexts = new Map<
    string,
    {
      session: DeviceSession<TConfiguration, TCapabilities>;
      connectionState: DeviceSessionSnapshot<TConfiguration, TCapabilities>['connectionState'];
      error?: string;
    }
  >();
  let disposed = false;
  const refresh = () => {
    if (disposed) return;
    for (const uid of contexts.keys()) {
      if (!manager.getSession(uid)) contexts.delete(uid);
    }
    sessions.value = manager.getSnapshots().map((snapshot) => {
      const uid = snapshot.device.uid;
      const session = manager.getSession(uid)!;
      let context = contexts.get(uid);
      if (
        !context ||
        context.session !== session ||
        context.connectionState !== snapshot.connectionState
      ) {
        context = { session, connectionState: snapshot.connectionState };
        contexts.set(uid, context);
      }
      return { ...snapshot, errorMessage: context.error ?? snapshot.errorMessage };
    });
  };
  const unsubscribe = manager.subscribe(refresh);
  const perform = async (uid: string, operation: () => Promise<void>) => {
    if (disposed) return;
    const context = contexts.get(uid);
    if (context) delete context.error;
    try {
      await operation();
    } catch (error) {
      if (!disposed && context && contexts.get(uid) === context)
        context.error = error instanceof Error ? error.message : String(error);
    }
    refresh();
  };
  onScopeDispose(() => {
    disposed = true;
    unsubscribe();
    contexts.clear();
  });
  return {
    sessions,
    connectedCount: computed(
      () => sessions.value.filter((s) => s.connectionState === 'ready').length,
    ),
    async initialize() {
      contexts.clear();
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

import type { BusinessConfigurationPort } from '@gx-gaming/business-protocol';

export type ConfigurationValidator<T> = (value: unknown) => asserts value is T;

export interface ConfigurationService<T> {
  validate: ConfigurationValidator<T>;
  read(): Promise<T>;
  apply(value: T): Promise<void>;
  commit(value: T): Promise<T>;
}

export function createConfigurationService<T>(
  protocol: BusinessConfigurationPort<T>,
  validate: ConfigurationValidator<T>,
): ConfigurationService<T> {
  const checkedCopy = (value: unknown): T => {
    validate(value);
    return structuredClone(value);
  };
  return {
    validate,
    read: async () => checkedCopy(await protocol.read()),
    apply: async (value) => protocol.apply(checkedCopy(value)),
    commit: async (value) => checkedCopy(await protocol.commit(checkedCopy(value))),
  };
}

import type { BusinessConfigurationPort } from '@gx-gaming/business-protocol';

export type ConfigurationValidator<T> = (value: unknown) => asserts value is T;

export interface ConfigurationService<T> {
  validate: ConfigurationValidator<T>;
  read(source?: 'ram' | 'flash'): Promise<T>;
  apply(value: T, options?: { preview?: boolean; base?: T }): Promise<void>;
  commit(value: T): Promise<T>;
  reset?(options?: { preview?: boolean; scope?: string }): Promise<T>;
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
    ...(protocol.reset
      ? {
          reset: async (options?: { preview?: boolean; scope?: string }) =>
            checkedCopy(await protocol.reset!(options)),
        }
      : {}),
    validate,
    read: async (source) => checkedCopy(await protocol.read(source)),
    apply: async (value, options) =>
      protocol.apply(
        checkedCopy(value),
        options?.base !== undefined ? { ...options, base: checkedCopy(options.base) } : options,
      ),
    commit: async (value) => checkedCopy(await protocol.commit(checkedCopy(value))),
  };
}

export { ConfigurationConflictError } from '@gx-gaming/business-protocol';

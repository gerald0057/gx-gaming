import { describe, expect, it } from 'vitest';
import { createConfigurationService } from '../src/index.js';

describe('configuration service', () => {
  it('validates before writing and detaches caller-owned data', async () => {
    let received = { value: 0 };
    const service = createConfigurationService(
      {
        read: async () => ({ value: 1 }),
        apply: async (value: { value: number }) => {
          received = value;
        },
        commit: async (value: { value: number }) => value,
      },
      (value: unknown): asserts value is { value: number } => {
        if (
          !value ||
          typeof value !== 'object' ||
          !('value' in value) ||
          typeof value.value !== 'number' ||
          value.value < 0
        )
          throw new Error('Invalid value');
      },
    );
    await expect(service.apply({ value: -1 })).rejects.toThrow('Invalid value');
    expect(received.value).toBe(0);
    const draft = { value: 8 };
    await service.apply(draft);
    draft.value = 99;
    expect(received.value).toBe(8);
    expect(await service.read()).toEqual({ value: 1 });
  });
});

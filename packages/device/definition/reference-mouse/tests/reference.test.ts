import { describe, expect, it } from 'vitest';
import { createReferenceMouseDefinitions } from '../src/index.js';

describe('reference mouse definitions', () => {
  it('separates temporary application from persisted configuration across reconnect', async () => {
    const definition = createReferenceMouseDefinitions()[0]!;
    await definition.connect();
    const draft = await definition.configuration.read();
    draft.profiles[0]!.settings.reportRate = 500;
    await definition.configuration.apply(draft, { preview: true });
    expect((await definition.configuration.read()).profiles[0]!.settings.reportRate).toBe(500);
    await definition.disconnect();
    await definition.connect();
    expect((await definition.configuration.read()).profiles[0]!.settings.reportRate).toBe(1000);
    await definition.configuration.commit(draft);
    await definition.disconnect();
    await definition.connect();
    expect((await definition.configuration.read()).profiles[0]!.settings.reportRate).toBe(500);
  });
});

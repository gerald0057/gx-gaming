import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkBoundaries } from '../../tools/check-boundaries.mjs';

const folders: string[] = [];
afterEach(() => {
  for (const path of folders.splice(0)) rmSync(path, { recursive: true, force: true });
});

function fixture(
  packages: {
    name: string;
    layer: number;
    deps?: Record<string, string>;
    peers?: Record<string, string>;
    source: string;
  }[],
) {
  const root = mkdtempSync(join(tmpdir(), 'gx-boundaries-'));
  folders.push(root);
  writeFileSync(
    join(root, 'package.json'),
    JSON.stringify({ workspaces: packages.map((p) => `packages/${p.name}`) }),
  );
  for (const p of packages) {
    const directory = join(root, 'packages', p.name);
    mkdirSync(join(directory, 'src'), { recursive: true });
    writeFileSync(
      join(directory, 'package.json'),
      JSON.stringify({
        name: `@fixture/${p.name}`,
        gxLayer: p.layer,
        exports: { '.': './dist/index.js' },
        dependencies: p.deps ?? {},
        peerDependencies: p.peers ?? {},
      }),
    );
    writeFileSync(join(directory, 'src/index.ts'), p.source);
  }
  return root;
}

describe('workspace dependency boundaries', () => {
  it('accepts declared downward imports through public entries', () => {
    const root = fixture([
      { name: 'low', layer: 1, source: 'export const value = 1;' },
      {
        name: 'high',
        layer: 3,
        deps: { '@fixture/low': '0.1.0' },
        source: "import { value } from '@fixture/low'; export { value };",
      },
    ]);
    expect(checkBoundaries(root)).toEqual([]);
  });

  it('rejects upward type imports and undeclared direct dependencies', () => {
    const root = fixture([
      { name: 'low', layer: 1, source: "import type { Value } from '@fixture/high';" },
      { name: 'high', layer: 3, source: 'export interface Value {}' },
    ]);
    const errors = checkBoundaries(root).join('\n');
    expect(errors).toMatch(/upward/i);
    expect(errors).toMatch(/undeclared/i);
  });

  it('rejects cross-package private paths and declared dependency cycles', () => {
    const root = fixture([
      {
        name: 'a',
        layer: 2,
        deps: { '@fixture/b': '0.1.0' },
        source: "export * from '@fixture/b/src/private.js';",
      },
      { name: 'b', layer: 2, deps: { '@fixture/a': '0.1.0' }, source: 'export {};' },
    ]);
    const errors = checkBoundaries(root).join('\n');
    expect(errors).toMatch(/public/i);
    expect(errors).toMatch(/cycle/i);
  });

  it('rejects relative imports that bypass package ownership', () => {
    const root = fixture([
      { name: 'low', layer: 1, source: 'export const value = 1;' },
      { name: 'high', layer: 3, source: "import { value } from '../../low/src/index.js';" },
    ]);
    expect(checkBoundaries(root).join('\n')).toMatch(/cross-package relative/i);
  });

  it('checks peer dependency cycles and upward edges even without a source import', () => {
    const root = fixture([
      { name: 'a', layer: 2, peers: { '@fixture/b': '0.1.0' }, source: 'export {};' },
      { name: 'b', layer: 3, peers: { '@fixture/a': '0.1.0' }, source: 'export {};' },
    ]);
    const errors = checkBoundaries(root).join('\n');
    expect(errors).toMatch(/upward/i);
    expect(errors).toMatch(/cycle/i);
  });
});

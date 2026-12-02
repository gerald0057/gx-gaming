import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const workspace = mkdtempSync(join(tmpdir(), 'gx-sdk-consumer-'));
const npm = process.env.npm_execpath;
if (!npm) throw new Error('Run this check with npm run verify:packages');
const run = (program, args, cwd) => {
  const result = spawnSync(program, args, { cwd, encoding: 'utf8' });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(result.stderr || result.stdout || `Command exited ${result.status}`);
  return result.stdout;
};
try {
  const dependencies = {};
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  for (const path of manifest.workspaces.filter((path) => path.startsWith('packages/'))) {
    const leaf = join(root, path);
    const pkg = JSON.parse(readFileSync(join(leaf, 'package.json'), 'utf8'));
    const result = JSON.parse(
      run(
        process.execPath,
        [
          npm,
          'pack',
          leaf,
          '--pack-destination',
          workspace,
          '--ignore-scripts',
          '--offline',
          '--cache',
          join(workspace, 'cache'),
          '--json',
        ],
        root,
      ),
    );
    dependencies[pkg.name] = `file:${join(workspace, result[0].filename)}`;
  }
  const consumer = join(workspace, 'consumer');
  mkdirSync(consumer);
  writeFileSync(
    join(consumer, 'package.json'),
    JSON.stringify({ private: true, type: 'module', dependencies }),
  );
  run(
    process.execPath,
    [
      npm,
      'install',
      '--offline',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      '--cache',
      join(workspace, 'cache'),
    ],
    consumer,
  );
  if (existsSync(join(consumer, 'node_modules/vue')))
    throw new Error('SDK consumer unexpectedly installed Vue');
  writeFileSync(
    join(consumer, 'types.ts'),
    `
import { createDeviceSession } from '@gx-gaming/device-runtime';
import { createReferenceMouseDefinitions } from '@gx-gaming/reference-mouse';
import { createGxClient } from '@gx-gaming/gx-protocol';
import { createSimulatedGxMice } from '@gx-gaming/gx-mouse/simulator';
export type GxClient = ReturnType<typeof createGxClient>;
export type SimulatedDriver = Awaited<ReturnType<typeof createSimulatedGxMice>>;
import type { ReportChannel } from '@gx-gaming/hid';
export const session = createDeviceSession(createReferenceMouseDefinitions()[0]!);
export type Channel = ReportChannel;
`,
  );
  writeFileSync(
    join(consumer, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        noEmit: true,
        target: 'ES2022',
        module: 'NodeNext',
        moduleResolution: 'NodeNext',
        lib: ['ES2022'],
        types: [],
        skipLibCheck: false,
      },
      include: ['types.ts'],
    }),
  );
  run(
    process.execPath,
    [join(root, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.json'],
    consumer,
  );
  writeFileSync(
    join(consumer, 'smoke.mjs'),
    `
import assert from 'node:assert/strict';
import { createDeviceManager, createDeviceSession } from '@gx-gaming/device-runtime';
import { createSimulatedGxMice } from '@gx-gaming/gx-mouse/simulator';
const driver = await createSimulatedGxMice();
const sessions = driver.definitions.map(createDeviceSession);
const session = sessions[0];
const manager = createDeviceManager(sessions);
await manager.initialize();
assert.equal(session.getSnapshot().connectionState, 'ready');
session.setWriteMode('preview');
const draft = session.getSnapshot().configuration;
draft.profiles[0].settings.reportRate = 500;
await session.updateConfiguration(draft);
assert.equal(session.getSnapshot().dirty, true);
assert.equal(session.getSnapshot().deviceConfiguration.profiles[0].settings.reportRate, 1000);
await session.saveConfiguration();
assert.equal(session.getSnapshot().deviceConfiguration.profiles[0].settings.reportRate, 500);
assert.equal(session.getSnapshot().dirty, false);
await manager.dispose(); await driver.client.close();
`,
  );
  run(process.execPath, ['smoke.mjs'], consumer);
  console.log(
    `${Object.keys(dependencies).length} SDK packages packed, installed and consumed outside the workspace; ES2022-only types and runtime: OK (no Vue/DOM)`,
  );
} finally {
  rmSync(workspace, { recursive: true, force: true });
}

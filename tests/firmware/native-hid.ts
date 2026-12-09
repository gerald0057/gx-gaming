import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import {
  createReportChannel,
  type HidBackend,
  type HidReport,
  type ReportChannel,
} from '@gx-gaming/hid';
import { createGxClient } from '@gx-gaming/gx-protocol';

/** Test-only bridge. Node and child-process types never enter the SDK. */
export function openNativeFirmware(executable: string) {
  const child = spawn(executable, [], { stdio: 'pipe' });
  const inputs = new Set<(report: HidReport) => void>();
  const disconnects = new Set<() => void>();
  const requests: Uint8Array[] = [];
  let closing = false;
  let stderr = '';
  let failure: Error | undefined;
  const exited = new Promise<void>((resolve) => {
    const finish = () => {
      if (!closing) for (const notify of [...disconnects]) notify();
      resolve();
    };
    child.once('exit', finish);
    child.once('error', (error) => {
      failure = error;
      finish();
    });
  });
  child.stderr.on('data', (chunk: Buffer) => {
    stderr = (stderr + chunk.toString()).slice(-65536);
  });
  child.stdin.on('error', (error) => {
    failure = error;
    if (!closing) for (const notify of [...disconnects]) notify();
  });
  const lines = createInterface({ input: child.stdout });
  lines.on('line', (line) => {
    if (line === 'DROP') return;
    if (!/^[0-9a-f]{128}$/i.test(line)) {
      failure = new Error(`Invalid native HID output: ${line}`);
      for (const notify of [...disconnects]) notify();
      return;
    }
    const data = Uint8Array.from(Buffer.from(line, 'hex'));
    for (const notify of inputs) notify({ type: 'input', id: 0, data });
  });
  const backend: HidBackend = {
    async send(report) {
      if (failure) throw failure;
      if (report.type !== 'output' || report.id !== 0 || report.data.length !== 64)
        throw new Error('Native communication test accepts only 64B Output reportId=0');
      if (report.data[0] !== 0xa5) throw new Error('Maintenance packets are outside this test');
      requests.push(report.data.slice());
      await new Promise<void>((resolve, reject) => {
        child.stdin.write(Buffer.from(report.data).toString('hex') + '\n', (error) => {
          if (error) reject(error);
          else resolve();
        });
      });
    },
    async readFeature() {
      throw new Error('Native test does not expose Feature reports');
    },
    subscribe(listener) {
      inputs.add(listener);
      return () => inputs.delete(listener);
    },
    onDisconnect(listener) {
      disconnects.add(listener);
      return () => disconnects.delete(listener);
    },
    async close() {
      closing = true;
      child.stdin.end();
      const timer = setTimeout(() => child.kill(), 1000);
      try {
        await exited;
      } finally {
        clearTimeout(timer);
        lines.close();
      }
    },
  };
  const channel = createReportChannel(backend);
  const client = createGxClient(channel);
  return {
    channel,
    client,
    process: child,
    requests,
    stderr: () => stderr,
    close: () => client.close(),
  };
}

export function exchangeNativeReport(channel: ReportChannel, data: Uint8Array) {
  return new Promise<Uint8Array>((resolve, reject) => {
    let offInput = () => {},
      offDisconnect = () => {};
    const finish = (error?: Error, response?: Uint8Array) => {
      clearTimeout(timer);
      offInput();
      offDisconnect();
      if (error) reject(error);
      else resolve(response!);
    };
    const timer = setTimeout(() => finish(new Error('Native C response timeout')), 3000);
    offInput = channel.subscribe((report) => {
      if (report.data[1] === data[1] && report.data[2] === data[2] && (report.data[3]! & 7) === 2)
        finish(undefined, report.data);
    });
    offDisconnect = channel.onDisconnect((reason) => finish(new Error(`Native channel ${reason}`)));
    void channel.send({ type: 'output', id: 0, data }).catch((error: Error) => finish(error));
  });
}

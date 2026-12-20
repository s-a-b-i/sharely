import { formatCode } from '../core/codes';
import type { Device } from '../core/types';
import type { Client } from './client';

type Confirm = (opts: { title: string; message?: string; confirmLabel?: string }) => Promise<boolean>;

/**
 * Before sending: a picked device that is offline but shows up nearby under a new code (Device.movedTo) is offered
 * at that code. The nearby list cannot prove who is behind it, so you decide; a device that holds a key from this
 * one still has to prove itself before anything goes there (Engine.followDevice).
 */
export async function followMoved(client: Client, devices: Device[], codes: string[], confirm: Confirm): Promise<string[]> {
  const out: string[] = [];
  for (const code of codes) {
    const d = devices.find((x) => x.code === code);
    if (!d?.movedTo) {
      out.push(code);
      continue;
    }
    const name = d.alias || d.name;
    const yes = await confirm({
      title: `Did ${name} change its code?`,
      message: `${name} is offline at ${formatCode(d.code)}, but a device on your network says it is ${name} with the code ${formatCode(d.movedTo)}. Send there instead?`,
      confirmLabel: 'Use the new code',
    });
    out.push(yes ? await client.call('followDevice', code) : code);
  }
  return out;
}

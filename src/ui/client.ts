import { createContext, useContext, useEffect, useState } from 'react';
import type { OutItem } from '../core/engine';
import type { CommandName, Commands, EngineState, Transfer } from '../core/types';

/** What every UI talks to: the extension's offscreen engine, or an engine running in the web page. */
export interface Client {
  kind: 'extension' | 'web';
  subscribe(fn: (s: EngineState) => void): () => void;
  call<K extends CommandName>(cmd: K, ...args: Parameters<Commands[K]>): Promise<Awaited<ReturnType<Commands[K]>>>;
  sendFiles(code: string, items: OutItem[]): Promise<string>;
  /** Show (in its folder) or open a received file; the website saves it again. */
  openFile(t: Transfer, index: number, show: boolean): void;
  /** Website only: save every file of a received transfer. */
  saveAll?(t: Transfer): void;
  /** Extension only: open the full DropKiwi tab, optionally to send to a device. */
  openApp?(to?: string): void;
  /** Extension only: the URL and title of the tab the popup was opened on. */
  currentTab?(): Promise<{ url: string; title: string } | null>;
}

export const ClientContext = createContext<Client | null>(null);

export function useClient(): Client {
  const c = useContext(ClientContext);
  if (!c) throw new Error('No client');
  return c;
}

export function useEngineState(): EngineState | null {
  const client = useClient();
  const [state, setState] = useState<EngineState | null>(null);
  useEffect(() => client.subscribe(setState), [client]);
  return state;
}

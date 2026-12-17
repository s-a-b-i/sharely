import { FilePlus2, FolderUp, Send as SendIcon, UploadCloud } from 'lucide-react';
import { useRef, useState } from 'react';
import type { OutItem } from '../core/engine';
import { formatBytes } from '../core/format';
import type { EngineState } from '../core/types';
import { DeviceIcon, deviceLabel } from './bits';
import { useClient } from './client';
import { Button, Card, Dot, FOCUS, Tag } from './components';
import { itemsFromDrop, itemsFromInput, textFromDrop } from './files';

export function SendPanel({ state, initialTo }: { state: EngineState; initialTo?: string }) {
  const client = useClient();
  const targets = state.devices.filter((d) => d.paired || d.online);
  const [to, setTo] = useState<string>(initialTo ?? '');
  const [text, setText] = useState('');
  const [over, setOver] = useState(false);
  const [note, setNote] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const dirRef = useRef<HTMLInputElement>(null);

  // Default target: the first online device, else the first saved one.
  const target = targets.find((d) => d.code === to) ?? targets.find((d) => d.online) ?? targets[0];


  const send = async (items: OutItem[]) => {
    if (!target) return setNote('Add a device first.');
    if (!items.length) return;
    const total = items.reduce((a, i) => a + i.file.size, 0);
    await client.sendFiles(target.code, items);
    setNote(`${items.length} file${items.length === 1 ? '' : 's'} (${formatBytes(total)}) → ${deviceLabel(target)}${target.online ? '' : ': sends when it comes online'}`);
  };
  const sendText = async () => {
    if (!target || !text.trim()) return;
    await client.call('sendText', target.code, text);
    setText('');
    setNote(`Sent to ${deviceLabel(target)}`);
  };

  return (
    <section>
      <Tag tone="violet">Send</Tag>
      <Card>
        {targets.length === 0 ? (
          <p className="text-sm font-bold">Add a device below (or on the other device, add this one) to start sending.</p>
        ) : (
          <>
            <div className="mb-2 text-xs font-extrabold uppercase tracking-wide opacity-70">To</div>
            <div role="radiogroup" aria-label="Send to" className="flex flex-wrap gap-2">
              {targets.map((d) => {
                const on = d.code === target?.code;
                return (
                  <button
                    key={d.code}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setTo(d.code)}
                    className={`flex items-center gap-1.5 rounded-lg border-2 border-ink px-2.5 py-1.5 text-xs font-extrabold transition active:translate-x-[2px] active:translate-y-[2px] ${FOCUS} ${on ? 'bg-sun text-black shadow-brut-sm' : 'bg-card hover:bg-paper'}`}
                  >
                    <Dot on={d.online} />
                    <DeviceIcon platform={d.platform} size={14} />
                    {deviceLabel(d)}
                  </button>
                );
              })}
            </div>
          </>
        )}

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            const dt = e.dataTransfer;
            if (dt.files.length) void itemsFromDrop(dt).then(send);
            else {
              const t = textFromDrop(dt);
              if (t) setText(t);
            }
          }}
          className={`mt-3 grid place-items-center rounded-xl border-2 border-dashed border-ink px-4 py-8 text-center transition ${over ? 'bg-sun' : 'bg-paper'}`}
        >
          <UploadCloud size={34} strokeWidth={2.4} aria-hidden="true" />
          <div className="mt-2 text-sm font-extrabold">Drop files or folders here</div>
          <div className="mt-0.5 text-xs font-medium opacity-70">Any size. Sent directly to the device, never stored on a server.</div>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <Button tone="violet" onClick={() => fileRef.current?.click()} disabled={!target}>
              <FilePlus2 size={14} strokeWidth={2.8} /> Choose files
            </Button>
            <Button onClick={() => dirRef.current?.click()} disabled={!target}>
              <FolderUp size={14} strokeWidth={2.8} /> Choose a folder
            </Button>
          </div>
          <input
            ref={fileRef}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              void send(itemsFromInput(e.target.files));
              e.target.value = '';
            }}
          />
          <input
            ref={dirRef}
            type="file"
            hidden
            webkitdirectory=""
            onChange={(e) => {
              void send(itemsFromInput(e.target.files));
              e.target.value = '';
            }}
          />
        </div>

        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void sendText();
          }}
        >
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void sendText();
            }}
            rows={2}
            placeholder="Or paste a link or text…"
            aria-label="Text or link to send"
            className={`min-h-[2.75rem] flex-1 resize-y rounded-lg border-2 border-ink bg-card px-2.5 py-2 text-sm font-bold shadow-brut-sm placeholder:font-medium placeholder:opacity-50 ${FOCUS}`}
          />
          <Button tone="violet" type="submit" disabled={!target || !text.trim()} className="self-stretch px-3" aria-label="Send text">
            <SendIcon size={15} strokeWidth={2.8} />
          </Button>
        </form>
        {note && <p className="mt-2 text-xs font-bold opacity-80">{note}</p>}
      </Card>
    </section>
  );
}

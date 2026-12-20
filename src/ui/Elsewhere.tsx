import { useState } from 'react';
import { useClient } from './client';

/**
 * Extension pages, while the DropKiwi website of this browser runs it (the two are one device, src/core/twin.ts).
 * "Use it here" asks the website to let go; with transfers running there, you choose to wait for them or stop them.
 */
export function ElsewhereNotice({ compact = false }: { compact?: boolean }) {
  const client = useClient();
  const [busy, setBusy] = useState(0);
  const [asking, setAsking] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const use = async (mode: 'check' | 'idle' | 'now') => {
    setAsking(true);
    try {
      const r = await client.call('useHere', mode);
      setBusy(r.moved ? 0 : r.busy);
      setWaiting(!r.moved && mode === 'idle');
    } finally {
      setAsking(false);
    }
  };
  return (
    <main className={compact ? 'bg-page p-5 text-center' : 'grid min-h-screen place-items-center bg-alt px-5 dark:bg-page'}>
      <div className={compact ? '' : 'panel w-full max-w-md p-7 text-center'}>
        <h1 className={`${compact ? 'text-lg' : 'text-2xl'} font-extrabold tracking-[-0.03em] text-fg`}>DropKiwi is running on the website</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-muted">
          {waiting
            ? `It moves here as soon as ${busy === 1 ? 'the transfer running there finishes' : 'the transfers running there finish'}.`
            : busy
              ? `${busy === 1 ? 'A transfer is' : `${busy} transfers are`} running on the website. Moving now stops ${busy === 1 ? 'it' : 'them'}.`
              : 'The extension and the website of this browser are one device, with one code. It runs in one of them at a time.'}
        </p>
        {waiting ? null : busy ? (
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <button type="button" disabled={asking} onClick={() => void use('idle')} className="btn btn-primary">
              Move when it finishes
            </button>
            <button type="button" disabled={asking} onClick={() => void use('now')} className="btn">
              Move now
            </button>
          </div>
        ) : (
          <button type="button" disabled={asking} onClick={() => void use('check')} className="btn btn-primary mt-5">
            Use it here
          </button>
        )}
      </div>
    </main>
  );
}

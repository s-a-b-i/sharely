import { File as FileIcon, FolderUp, Image as ImageIcon, Link2, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { FOCUS, IconButton } from './components';

/** The + button on phones and tablets: choices for what to send rise from below as raised cards. */
export function SendSheet({ devices, onMedia, onFiles, onFolder, onText }: { devices: ReactNode; onMedia: () => void; onFiles: () => void; onFolder?: () => void; onText: () => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) box.current?.showModal();
  }, [open]);
  // Closed right away, not after a render: the page behind a modal dialog cannot take the focus or open a file picker.
  const choose = (go: () => void) => () => {
    box.current?.close();
    go();
  };
  const choices = [
    { text: 'Photos and videos', icon: ImageIcon, go: onMedia },
    { text: 'Files', icon: FileIcon, go: onFiles },
    ...(onFolder ? [{ text: 'A whole folder', icon: FolderUp, go: onFolder }] : []),
    { text: 'Text or link', icon: Link2, go: onText },
  ];
  return createPortal(
    <>
      <button type="button" aria-label="Send something" className={`fab lg:hidden ${FOCUS}`} onClick={() => setOpen(true)}>
        <Plus size={28} strokeWidth={2.6} />
      </button>
      {open && (
        <dialog ref={box} className="sheet" aria-labelledby="sheet-title" onClose={() => setOpen(false)} onClick={(e) => e.target === e.currentTarget && box.current?.close()}>
          <div className="sheet-body">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 id="sheet-title" className="text-[1.4rem] font-extrabold tracking-[-0.03em] text-fg">
                What do you want to send?
              </h2>
              <IconButton label="Close" onClick={() => box.current?.close()}>
                <X size={17} strokeWidth={2.2} />
              </IconButton>
            </div>
            <div className="mb-4">{devices}</div>
            <div className="fan space-y-3">
              {choices.map((c, i) => (
                <button key={c.text} type="button" onClick={choose(c.go)} style={{ animationDelay: `${80 + i * 50}ms` }} className={`card3d card3d-tap flex w-full items-center gap-4 px-5 py-4 text-left text-base font-bold text-fg ${FOCUS}`}>
                  <c.icon size={22} strokeWidth={2} className="shrink-0" />
                  {c.text}
                </button>
              ))}
            </div>
          </div>
        </dialog>
      )}
    </>,
    document.body,
  );
}

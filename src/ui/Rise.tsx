import { X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IconButton } from './components';

/**
 * A panel for one question. On phones it rises from below, on a computer it opens in the middle. Esc and a click beside
 * it close it. Its content gets a way to close it at once, before a file picker opens: the page behind a modal dialog
 * cannot open one.
 */
export function Rise({ title, subtitle, icon, onClose, children }: { title: string; subtitle?: ReactNode; icon?: ReactNode; onClose: () => void; children: (shut: () => void) => ReactNode }) {
  const [box, setBox] = useState<HTMLDialogElement | null>(null);
  useEffect(() => {
    if (!box || box.open) return;
    box.showModal();
    // The browser puts the focus on the close button; only a text box should have it from the start.
    if (document.activeElement?.tagName !== 'INPUT') box.focus();
  }, [box]);
  const shut = () => box?.close();
  return createPortal(
    <dialog ref={setBox} tabIndex={-1} className="sheet" aria-labelledby="sheet-title" onClose={onClose} onClick={(e) => e.target === e.currentTarget && shut()}>
      <div className="sheet-body">
        <div className="mb-5 flex items-center gap-3.5">
          {icon}
          <div className="min-w-0 flex-1">
            <h2 id="sheet-title" className="truncate text-[1.3rem] font-bold leading-tight tracking-[-0.025em] text-fg">
              {title}
            </h2>
            {subtitle && <div className="mt-0.5 text-sm text-muted">{subtitle}</div>}
          </div>
          <IconButton label="Close" onClick={shut}>
            <X size={17} strokeWidth={2.2} />
          </IconButton>
        </div>
        {children(shut)}
      </div>
    </dialog>,
    document.body,
  );
}

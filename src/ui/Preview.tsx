import { File as FileIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { OutItem } from '../core/engine';

const ext = (name: string) => (/\.([a-z0-9]{1,5})$/i.exec(name)?.[1] ?? '').toUpperCase();

/** Square preview: the picture or the video's first frame; the file type for anything else. */
function Preview({ file }: { file: File }) {
  const kind = file.type.startsWith('image/') ? 'image' : file.type.startsWith('video/') ? 'video' : 'other';
  const ref = useRef<HTMLImageElement & HTMLVideoElement>(null);
  // The object URL is set on the element directly and freed when the preview goes away.
  useEffect(() => {
    const el = ref.current;
    if (!el || kind === 'other') return;
    const u = URL.createObjectURL(file);
    el.src = kind === 'video' ? `${u}#t=0.1` : u;
    return () => URL.revokeObjectURL(u);
  }, [file, kind]);
  return (
    <div className="absolute inset-0 grid place-items-center text-muted">
      <div className="flex flex-col items-center">
        <FileIcon size={19} strokeWidth={1.7} />
        {ext(file.name) && <span className="text-[10px] font-semibold">{ext(file.name)}</span>}
      </div>
      {/* If the browser cannot show it, hide the preview and keep the file-type icon underneath. */}
      {kind === 'image' && <img ref={ref} alt="" onError={(e) => (e.currentTarget.style.display = 'none')} className="absolute inset-0 h-full w-full object-cover" />}
      {kind === 'video' && <video ref={ref} muted playsInline preload="metadata" onError={(e) => (e.currentTarget.style.display = 'none')} className="absolute inset-0 h-full w-full object-cover" />}
    </div>
  );
}

/** Files waiting to go, as a small pile: one file is one card, more lie behind it. */
export function Pile({ items }: { items: OutItem[] }) {
  return (
    <div className="pile" aria-hidden="true">
      {items.slice(0, 3).map((it, i) => (
        <div key={`${it.dir}/${it.file.name}${i}`} className="pile-card" style={{ zIndex: 3 - i, transform: `translate(${i * 7}px, ${i * -3}px) rotate(${i * 7}deg)` }}>
          <Preview file={it.file} />
        </div>
      ))}
    </div>
  );
}

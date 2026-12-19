import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { normalizeCode } from '../core/codes';
import { IconButton } from './components';

/** The toolbar popup closes as soon as the browser asks for the camera, so it has no scanner. */
export const canScan = () => !!navigator.mediaDevices?.getUserMedia && !/popup/.test(location.pathname);

type Detector = { detect(v: HTMLVideoElement): Promise<{ rawValue: string }[]> };

/** The browser's own QR reader where there is one (Chrome on Android and Mac), else jsQR (iPhone, Windows). */
async function reader(): Promise<(v: HTMLVideoElement) => Promise<string | null>> {
  const BD = (window as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> } }).BarcodeDetector;
  if (BD && (await BD.getSupportedFormats().catch(() => [] as string[])).includes('qr_code')) {
    const d = new BD({ formats: ['qr_code'] });
    return async (v) => (await d.detect(v))[0]?.rawValue ?? null;
  }
  const { default: jsQR } = await import('jsqr');
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  return async (v) => {
    const k = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight, 1));
    const w = (canvas.width = Math.round(v.videoWidth * k));
    const h = (canvas.height = Math.round(v.videoHeight * k));
    if (!w || !h) return null;
    g.drawImage(v, 0, 0, w, h);
    return jsQR(g.getImageData(0, 0, w, h).data, w, h)?.data ?? null;
  };
}

/** Full-screen camera that reads the QR code of another DropKiwi device. */
export function Scanner({ onFound, onClose }: { onFound: (text: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const found = useRef(onFound);
  const [note, setNote] = useState('Point the camera at the QR code in DropKiwi on the other device.');
  useEffect(() => {
    found.current = onFound;
  }, [onFound]);
  useEffect(() => {
    let alive = true;
    let stream: MediaStream | undefined;
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
      } catch {
        if (alive) setNote('No camera available. Allow camera access for this page, or type the code instead.');
        return;
      }
      const v = video.current;
      if (!alive || !v) return stream.getTracks().forEach((t) => t.stop());
      v.srcObject = stream;
      await v.play().catch(() => undefined);
      const read = await reader();
      while (alive) {
        const text = await read(v).catch(() => null);
        if (!alive) return;
        if (text && normalizeCode(text)) return found.current(text);
        if (text) setNote('That is not a DropKiwi code.');
        await new Promise((r) => setTimeout(r, 160));
      }
    })();
    return () => {
      alive = false;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  return createPortal(
    <div className="fixed inset-0 z-[80] bg-black" role="dialog" aria-modal="true" aria-label="Scan a QR code">
      <video ref={video} muted playsInline className="absolute inset-0 h-full w-full object-cover" />
      <div className="absolute left-1/2 top-[44%] h-[min(68vw,300px)] w-[min(68vw,300px)] -translate-x-1/2 -translate-y-1/2 rounded-[34px] border-4 border-white shadow-[0_0_0_200vmax_rgb(0_0_0/0.5)]" />
      <p className="absolute inset-x-6 bottom-16 mx-auto max-w-sm text-center text-[17px] font-semibold leading-snug text-white">{note}</p>
      <div className="absolute right-4 top-4">
        <IconButton label="Close scanner" onClick={onClose}>
          <X size={18} strokeWidth={2.2} />
        </IconButton>
      </div>
    </div>,
    document.body,
  );
}

import { Check, ChevronDown, Download, MonitorDown, Puzzle, Share, Smartphone, SquarePlus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { isInstalled, navigate, useInstall } from './nav';
import { Logo, ThemeToggle } from './ui/bits';
import { FOCUS } from './ui/components';

const EXTENSION_ZIP = '/hopdrop-extension.zip';
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const ANDROID = /Android/i.test(navigator.userAgent);

function goHome(e: React.MouseEvent) {
  e.preventDefault();
  navigate('/');
}

/** Install Hopdrop from the browser: a real button where the browser supports it, clear steps elsewhere. */
function InstallApp() {
  const { canPrompt, install } = useInstall();
  const [done, setDone] = useState(isInstalled());
  if (done)
    return (
      <p className="flex items-center gap-2 text-[0.97rem] font-semibold text-emerald-600 dark:text-emerald-400">
        <Check size={18} strokeWidth={2.5} /> Hopdrop is installed on this device.
      </p>
    );
  if (canPrompt)
    return (
      <button type="button" className={`btn btn-primary btn-lg ${FOCUS}`} onClick={() => void install().then(setDone)}>
        <Download size={18} strokeWidth={2} /> Install Hopdrop
      </button>
    );
  if (IOS)
    return (
      <ol className="space-y-3 text-[0.97rem] leading-relaxed text-fg">
        <li className="flex items-start gap-3">
          <span className="icon-tile !h-9 !w-9 !rounded-lg">
            <Share size={17} strokeWidth={2} />
          </span>
          <span>
            Open this page in <strong>Safari</strong> and tap the <strong>Share</strong> button.
          </span>
        </li>
        <li className="flex items-start gap-3">
          <span className="icon-tile !h-9 !w-9 !rounded-lg">
            <SquarePlus size={17} strokeWidth={2} />
          </span>
          <span>
            Choose <strong>Add to Home Screen</strong>, then <strong>Add</strong>. Hopdrop opens from its icon, full screen.
          </span>
        </li>
      </ol>
    );
  return (
    <p className="text-[0.97rem] leading-relaxed text-muted">
      {ANDROID
        ? 'Open this page in Chrome, tap the ⋮ menu and choose Install app (or Add to Home screen).'
        : 'In Chrome or Edge, click the install icon at the right end of the address bar, or open the browser menu and choose Install Hopdrop.'}
    </p>
  );
}

function Band({ id, children, alt = false }: { id?: string; children: ReactNode; alt?: boolean }) {
  return (
    <section id={id} className={`border-t border-line ${alt ? 'bg-alt' : ''}`}>
      <div className="wrap py-[72px] sm:py-24">{children}</div>
    </section>
  );
}

function H2({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-11 max-w-2xl">
      <h2 className="text-[clamp(1.9rem,3.2vw,2.6rem)] font-extrabold leading-[1.1] tracking-[-0.035em] text-fg">{children}</h2>
      {sub && <p className="mt-3.5 text-[1.07rem] leading-relaxed text-muted">{sub}</p>}
    </div>
  );
}

function CellGrid({ children, cols }: { children: ReactNode; cols: string }) {
  return <div className={`grid gap-px overflow-hidden rounded-2xl border border-line bg-line [&>*]:bg-surface ${cols}`}>{children}</div>;
}

function Cell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="p-7">
      <h3 className="text-[1.1rem] font-bold tracking-[-0.015em] text-fg">{title}</h3>
      <p className="mt-2 text-[0.97rem] leading-relaxed text-muted">{children}</p>
    </div>
  );
}

const FAQ: { q: string; a: string }[] = [
  { q: 'Is the installed app different from the website?', a: 'No. It is the same Hopdrop, opened from its own icon in its own window. Devices, codes and history are shared with the website in that browser.' },
  { q: 'Why is Hopdrop not in the App Store or Google Play yet?', a: 'It runs in the browser today, so nothing has to be downloaded from a store. Native apps are planned; they will use the same protocol, so they will work with the website and the extension.' },
  { q: 'Is there a file size limit?', a: 'No. Files are written to disk piece by piece as they arrive, so a 50 GB video works the same way as a photo. The only limit is free space on the receiving device.' },
  { q: 'Where do my files go on the way?', a: 'Straight from one device to the other over an encrypted WebRTC connection. A small connection server helps the two devices find each other; file data never passes through it.' },
  { q: 'Why does my iPhone take a while before sending videos?', a: 'When you pick videos from Photos, iOS prepares each one before handing it to the browser, and downloads it first if it is stored in iCloud. Saving the videos to the Files app and picking them from there (Choose File or Browse) skips that step and keeps the original quality.' },
  { q: 'Do both devices need to be on at the same time?', a: 'Yes, because nothing is stored in between. With the extension, a transfer to an offline device waits and starts by itself when that device is back, as long as your browser stays open.' },
];

export function DownloadPage() {
  return (
    <div className="min-h-screen bg-page">
      <header className="sticky top-0 z-40 border-b border-line bg-page/90 backdrop-blur-md">
        <div className="wrap flex h-16 items-center gap-6">
          <a href="/" onClick={goHome} aria-label="Hopdrop" className={`rounded-lg ${FOCUS}`}>
            <Logo size="lg" />
          </a>
          <div className="ml-auto flex items-center gap-2.5">
            <ThemeToggle />
            <a href="/" onClick={goHome} className={`btn btn-primary btn-sm ${FOCUS}`}>
              Open Hopdrop
            </a>
          </div>
        </div>
      </header>

      <section className="wrap py-14 sm:py-20">
        <h1 className="max-w-[18ch] text-balance text-[clamp(2.4rem,4.6vw,3.8rem)] font-extrabold leading-[1.05] tracking-[-0.04em] text-fg">Get Hopdrop on every device</h1>
        <p className="mb-10 mt-5 max-w-[40em] text-[1.15rem] leading-relaxed text-muted">
          Install the app from your browser on phones and computers, and add the extension to Chrome or Edge to receive in the background. They all work together. Hopdrop is not in the App Store, Google Play or the Chrome Web Store yet.
        </p>
        <CellGrid cols="lg:grid-cols-2">
          <div className="flex flex-col p-7 sm:p-9">
            <div className="flex items-center gap-3.5">
              <span className="icon-tile">
                <Smartphone size={22} strokeWidth={2} />
              </span>
              <div>
                <h2 className="text-[1.45rem] font-extrabold tracking-[-0.025em] text-fg">The app</h2>
                <p className="text-sm text-muted">Phones, tablets and computers</p>
              </div>
            </div>
            <p className="mt-5 text-[0.97rem] leading-relaxed text-muted">
              Installs straight from the browser, with no store. Opens from its own icon in its own window. On Android it also appears when you tap Share in other apps.
            </p>
            <div className="mt-auto pt-7">
              <InstallApp />
            </div>
          </div>
          <div className="flex flex-col p-7 sm:p-9">
            <div className="flex items-center gap-3.5">
              <span className="icon-tile">
                <Puzzle size={22} strokeWidth={2} />
              </span>
              <div>
                <h2 className="text-[1.45rem] font-extrabold tracking-[-0.025em] text-fg">Browser extension</h2>
                <p className="text-sm text-muted">Chrome and Edge on a computer</p>
              </div>
            </div>
            <p className="mt-5 text-[0.97rem] leading-relaxed text-muted">Receives in the background while the browser is open, saves to your Downloads folder, and adds Send to device to the right-click menu.</p>
            <ol className="mt-4 list-decimal space-y-1.5 pl-5 text-[0.97rem] leading-relaxed text-fg">
              <li>Download the zip and unzip it.</li>
              <li>
                Open <code className="rounded-md border border-line bg-alt px-1.5 py-0.5 text-[0.85rem]">chrome://extensions</code> and turn on Developer mode.
              </li>
              <li>Choose Load unpacked and select the unzipped folder.</li>
            </ol>
            <div className="mt-auto pt-7">
              <a href={EXTENSION_ZIP} download className={`btn btn-lg ${FOCUS}`}>
                <MonitorDown size={18} strokeWidth={2} /> Download the extension
              </a>
            </div>
          </div>
        </CellGrid>
      </section>

      <Band id="how" alt>
        <H2 sub="Connect two devices once. After that: pick, choose the device, send.">How it works</H2>
        <CellGrid cols="md:grid-cols-3">
          <Cell title="Open Hopdrop on both devices">The app, the website or the extension: any mix works. Devices on the same Wi-Fi find each other by themselves.</Cell>
          <Cell title="Connect them once">Tap Connect on a nearby device, or type the other device's code, or scan its QR code with a phone camera.</Cell>
          <Cell title="Pick, choose, send">Pick or drop files of any type and size. They go straight to the other device; nothing is uploaded.</Cell>
        </CellGrid>
      </Band>

      <Band id="faq">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr] lg:gap-16">
          <div>
            <h2 className="text-[clamp(1.9rem,3.2vw,2.6rem)] font-extrabold leading-[1.1] tracking-[-0.035em] text-fg">Questions</h2>
            <p className="mt-3.5 text-[1.07rem] leading-relaxed text-muted">About installing, size limits, privacy and phones.</p>
          </div>
          <div className="divide-y divide-line border-y border-line">
            {FAQ.map((f) => (
              <details key={f.q} className="group">
                <summary className={`flex cursor-pointer list-none items-center justify-between gap-4 py-[18px] text-[1rem] font-bold text-fg ${FOCUS}`}>
                  {f.q}
                  <ChevronDown size={18} strokeWidth={2} className="shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <p className="pb-5 pr-8 text-[0.97rem] leading-relaxed text-muted">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </Band>

      <footer className="border-t border-line">
        <div className="wrap flex flex-wrap items-center justify-between gap-4 py-8">
          <Logo />
          <p className="text-[0.9rem] text-muted">Hopdrop {__VERSION__}. Files go from device to device and are never stored on a server.</p>
        </div>
      </footer>
    </div>
  );
}

import {
  ArrowDown,
  ArrowRight,
  Puzzle,
  FolderTree,
  Laptop,
  Link2,
  Lock,
  MousePointerClick,
  RotateCcw,
  Server,
  ShieldCheck,
  Smartphone,
  Infinity as InfinityIcon,
  Zap,
} from 'lucide-react';
import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Logo } from '../ui/bits';
import { Card, Chip, FOCUS, PRESS, ProgressBar, Tag } from '../ui/components';
import '../pages/index.css';

const EXTENSION_ZIP = 'sharely-extension.zip';

function LinkButton({ href, children, tone = 'violet', download }: { href: string; children: ReactNode; tone?: 'violet' | 'card' | 'sun'; download?: boolean }) {
  const fill = tone === 'violet' ? 'bg-violet text-white' : tone === 'sun' ? 'bg-sun text-black' : 'bg-card text-ink hover:bg-paper';
  return (
    <a
      href={href}
      download={download || undefined}
      className={`inline-flex items-center justify-center gap-2 rounded-xl border-2 border-ink px-5 py-3 text-sm font-extrabold shadow-brut hover:-translate-x-0.5 hover:-translate-y-0.5 ${fill} ${PRESS} ${FOCUS}`}
    >
      {children}
    </a>
  );
}

/** A still picture of a transfer, built from the app's own components. */
function HeroDemo() {
  return (
    <div className="relative mx-auto w-full max-w-md">
      <Card className="relative z-10">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-extrabold">
            <span className="grid h-9 w-9 place-items-center rounded-lg border-2 border-ink bg-sky text-white">
              <Laptop size={17} strokeWidth={2.6} />
            </span>
            My laptop
          </div>
          <ArrowRight size={20} strokeWidth={3} />
          <div className="flex items-center gap-2 text-sm font-extrabold">
            My phone
            <span className="grid h-9 w-9 place-items-center rounded-lg border-2 border-ink bg-mint">
              <Smartphone size={17} strokeWidth={2.6} />
            </span>
          </div>
        </div>
        <div className="mt-4 rounded-lg border-2 border-ink bg-paper p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-sm font-extrabold">holiday-videos (214 files)</span>
            <Chip tone="sun">18.6 GB</Chip>
          </div>
          <div className="mt-2.5">
            <ProgressBar value={0.64} />
          </div>
          <div className="mt-1.5 flex justify-between font-mono text-[11px] font-bold opacity-70">
            <span>11.9 GB of 18.6 GB</span>
            <span>direct · encrypted</span>
          </div>
        </div>
        <div className="mt-3 flex items-center gap-2 rounded-lg border-2 border-ink bg-sun px-2.5 py-1.5">
          <span className="text-[11px] font-extrabold uppercase tracking-wide text-black/70">Code</span>
          <span className="font-mono text-base font-extrabold tracking-[0.18em]">K7QM-2XPA</span>
        </div>
      </Card>
      <div aria-hidden="true" className="absolute -bottom-4 -right-4 h-full w-full rounded-xl border-2 border-ink bg-beam" />
    </div>
  );
}

function Feature({ icon, title, children, tone = 'card' }: { icon: ReactNode; title: string; children: ReactNode; tone?: 'card' | 'sun' | 'mint' }) {
  return (
    <Card tone={tone === 'card' ? 'card' : tone} className="h-full">
      <span className="grid h-10 w-10 place-items-center rounded-lg border-2 border-ink bg-card shadow-brut-sm">{icon}</span>
      <h3 className="mt-3 text-base font-extrabold">{title}</h3>
      <p className="mt-1 text-sm font-medium leading-relaxed opacity-80">{children}</p>
    </Card>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <Card className="h-full">
      <span className="inline-grid h-9 w-9 place-items-center rounded-lg border-2 border-ink bg-violet font-mono text-lg font-extrabold text-white shadow-brut-sm">{n}</span>
      <h3 className="mt-3 text-base font-extrabold">{title}</h3>
      <p className="mt-1 text-sm font-medium leading-relaxed opacity-80">{children}</p>
    </Card>
  );
}

const FAQ: { q: string; a: ReactNode }[] = [
  { q: 'Is there a file size limit?', a: 'No. Files are sent in pieces and written to disk as they arrive, so a 50 GB file works the same way as a photo. The limit is the free space on the receiving device.' },
  { q: 'Where are my files stored?', a: 'Nowhere in between. Files go straight from one device to the other over an encrypted WebRTC connection. A small connection server only introduces the two devices to each other; it never sees your files.' },
  { q: 'Do both devices need to be online?', a: 'Yes, at the same time, because there is no server copy to pick up later. With the extension, a transfer to an offline device waits and starts by itself when that device comes online.' },
  { q: 'What if the connection drops?', a: 'The transfer pauses and continues from where it stopped when the devices reconnect. It does not start again from zero.' },
  { q: 'Does it work over the internet, not only on Wi-Fi?', a: 'Yes. Devices on the same network connect directly. Over the internet most networks connect directly too. A few strict networks (some mobile data and office networks) need a relay (TURN) server, which you can add in Settings → Network.' },
  { q: 'Can anyone send me files?', a: 'Only someone who knows your device code, and devices you have not added always have to ask first. You can make a new code at any time.' },
  { q: 'Which browsers work?', a: 'The extension works in Chrome and Edge. The web app works in current Chrome, Edge, Firefox and Safari, on computers and phones. Keep the web page open while a transfer runs: phones pause pages in the background.' },
];

function Landing() {
  return (
    <div className="overflow-x-hidden">
      <nav className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-5 sm:px-6">
        <a href="./" className={`rounded-lg ${FOCUS}`} aria-label="Sharely home">
          <Logo size="lg" />
        </a>
        <div className="flex items-center gap-5">
          <a href="#how" className="hidden text-sm font-extrabold underline-offset-4 hover:underline sm:inline">How it works</a>
          <a href="#get" className="hidden text-sm font-extrabold underline-offset-4 hover:underline sm:inline">Get it</a>
          <a href="#faq" className="hidden text-sm font-extrabold underline-offset-4 hover:underline sm:inline">FAQ</a>
          <a href="app.html" className={`rounded-lg border-2 border-ink bg-sun px-3 py-1.5 text-sm font-extrabold text-black shadow-brut-sm ${PRESS} ${FOCUS}`}>Open app</a>
        </div>
      </nav>

      <header className="mx-auto grid max-w-6xl items-center gap-12 px-4 pb-16 pt-6 sm:px-6 lg:grid-cols-2 lg:pt-12">
        <div>
          <Tag tone="violet">Peer to peer · free</Tag>
          <h1 className="mt-2 text-4xl font-extrabold uppercase leading-[1.05] tracking-tight sm:text-6xl">
            Send any file.
            <br />
            <span className="inline-block -rotate-1 rounded-xl border-2 border-ink bg-sun px-2 shadow-brut">Any size.</span>
            <br />
            Device to device.
          </h1>
          <p className="mt-6 max-w-lg text-lg font-medium leading-relaxed opacity-80">
            Move files, whole folders, links and text between your computer and phone. They travel straight from one device to the other, encrypted, and never sit on a server.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <LinkButton href="app.html">
              <Zap size={17} strokeWidth={2.8} /> Open the web app
            </LinkButton>
            <LinkButton href="#get" tone="card">
              <Puzzle size={17} strokeWidth={2.6} /> Get the extension
            </LinkButton>
          </div>
          <p className="mt-4 font-mono text-xs font-bold opacity-60">No account. No upload. No size limit.</p>
        </div>
        <HeroDemo />
      </header>

      <section className="border-y-2 border-ink bg-ink text-paper">
        <ul className="mx-auto grid max-w-6xl grid-cols-2 gap-4 px-4 py-6 text-sm font-extrabold uppercase tracking-wide sm:px-6 lg:grid-cols-4">
          <li className="flex items-center gap-2"><InfinityIcon size={18} strokeWidth={2.8} className="text-sun" /> No size limit</li>
          <li className="flex items-center gap-2"><Server size={18} strokeWidth={2.8} className="text-sun" /> Never on a server</li>
          <li className="flex items-center gap-2"><Lock size={18} strokeWidth={2.8} className="text-sun" /> End-to-end encrypted</li>
          <li className="flex items-center gap-2"><RotateCcw size={18} strokeWidth={2.8} className="text-sun" /> Resumes after drops</li>
        </ul>
      </section>

      <section id="how" className="mx-auto max-w-6xl scroll-mt-6 px-4 py-16 sm:px-6">
        <Tag>How it works</Tag>
        <h2 className="mt-1 text-3xl font-extrabold uppercase tracking-tight">Three steps, once</h2>
        <div className="mt-8 grid gap-5 md:grid-cols-3">
          <Step n={1} title="Open Sharely on both devices">Install the extension on your computer, or open the web app. On a phone, open this site and add it to the home screen.</Step>
          <Step n={2} title="Connect them with a code">Each device shows a code like K7QM-2XPA and a QR code. Type the code or scan it, and the devices remember each other.</Step>
          <Step n={3} title="Drop and send">Drop files or folders on a device, paste a link or text, or right-click anything on a web page. It arrives in seconds.</Step>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
        <Tag>What you get</Tag>
        <div className="mt-2 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <Feature icon={<InfinityIcon size={20} strokeWidth={2.6} />} title="Huge files are fine" tone="sun">
            Files stream to disk as they arrive, so memory stays flat whether you send 2 MB or 200 GB.
          </Feature>
          <Feature icon={<FolderTree size={20} strokeWidth={2.6} />} title="Whole folders">
            Send a folder and it arrives with all its subfolders, ready in your Downloads.
          </Feature>
          <Feature icon={<RotateCcw size={20} strokeWidth={2.6} />} title="Picks up where it stopped">
            Wi-Fi dropped halfway? The transfer pauses and continues when the devices see each other again.
          </Feature>
          <Feature icon={<MousePointerClick size={20} strokeWidth={2.6} />} title="Right-click to send" tone="mint">
            In Chrome or Edge, send a page, link, image, video or selected text to your phone from the right-click menu.
          </Feature>
          <Feature icon={<Link2 size={20} strokeWidth={2.6} />} title="Links and text too">
            Paste a link on your laptop and open it on your phone, or move a note without emailing yourself.
          </Feature>
          <Feature icon={<ShieldCheck size={20} strokeWidth={2.6} />} title="Private by design">
            Encrypted end to end. Devices you have not added must ask before sending anything.
          </Feature>
        </div>
      </section>

      <section id="get" className="scroll-mt-6 border-y-2 border-ink bg-beam">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <Tag>Get Sharely</Tag>
          <div className="mt-2 grid gap-5 md:grid-cols-2">
            <Card>
              <div className="flex items-center gap-2">
                <Puzzle size={22} strokeWidth={2.6} />
                <h3 className="text-xl font-extrabold">Browser extension</h3>
                <Chip tone="mint">Best on computers</Chip>
              </div>
              <p className="mt-2 text-sm font-medium leading-relaxed opacity-80">
                Receives in the background while your browser is open, saves to Downloads, adds “Send to device” to the right-click menu. Chrome and Edge.
              </p>
              <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm font-bold">
                <li>Download and unzip the extension.</li>
                <li>
                  Open <code className="rounded border border-ink bg-paper px-1 font-mono text-xs">chrome://extensions</code> and turn on Developer mode.
                </li>
                <li>Click “Load unpacked” and pick the unzipped folder.</li>
              </ol>
              <div className="mt-4">
                <LinkButton href={EXTENSION_ZIP} download>
                  <ArrowDown size={17} strokeWidth={3} /> Download the extension
                </LinkButton>
              </div>
            </Card>
            <Card>
              <div className="flex items-center gap-2">
                <Smartphone size={22} strokeWidth={2.6} />
                <h3 className="text-xl font-extrabold">Web app</h3>
                <Chip tone="sun">Phones and any browser</Chip>
              </div>
              <p className="mt-2 text-sm font-medium leading-relaxed opacity-80">
                Nothing to install. Works with the extension and with other web app users. On Android, add it to the home screen and Sharely shows up in the share menu of every app.
              </p>
              <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm font-bold">
                <li>Open the web app on your phone.</li>
                <li>Scan the QR code shown on your computer, or type its code.</li>
                <li>Keep the page open while files move.</li>
              </ol>
              <div className="mt-4">
                <LinkButton href="app.html" tone="sun">
                  <Zap size={17} strokeWidth={2.8} /> Open the web app
                </LinkButton>
              </div>
            </Card>
          </div>
        </div>
      </section>

      <section id="faq" className="mx-auto max-w-3xl scroll-mt-6 px-4 py-16 sm:px-6">
        <Tag>FAQ</Tag>
        <div className="mt-2 space-y-3">
          {FAQ.map((f) => (
            <details key={f.q} className="group rounded-xl border-2 border-ink bg-card shadow-brut-sm open:shadow-brut">
              <summary className={`flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm font-extrabold ${FOCUS}`}>
                {f.q}
                <ArrowDown size={16} strokeWidth={3} className="shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <p className="border-t-2 border-dashed border-ink px-4 py-3 text-sm font-medium leading-relaxed opacity-85">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <footer className="border-t-2 border-ink">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-6 sm:px-6">
          <Logo />
          <p className="font-mono text-xs font-bold opacity-60">Sharely {__VERSION__} · files go device to device, never through our servers</p>
        </div>
      </footer>
    </div>
  );
}

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <Landing />
  </StrictMode>,
);

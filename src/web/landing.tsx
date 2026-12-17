import { ChevronDown, FilePlus2, FileText, Film, Image as ImageIcon } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { itemsFromDrop, itemsFromInput } from '../ui/files';
import { navigate, setPendingFiles } from './nav';
import { Logo, ThemeToggle } from '../ui/bits';
import { FOCUS } from '../ui/components';

const EXTENSION_ZIP = '/hopdrop-extension.zip';

function go(e: React.MouseEvent) {
  e.preventDefault();
  navigate('/app');
}

/** Hero drop area (the DoItAll pattern): drop or choose files, and the app opens with them ready to send. */
function HeroDrop() {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const open = (items: Awaited<ReturnType<typeof itemsFromDrop>>) => {
    if (!items.length) return;
    setPendingFiles(items);
    navigate('/app');
  };
  const card = 'absolute top-3 grid h-[86px] w-[68px] place-items-center rounded-[10px] border border-line bg-surface';
  const shadow = { boxShadow: '0 2px 0 var(--border-strong), 0 8px 18px rgb(17 24 39 / 0.08)' };
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        void itemsFromDrop(e.dataTransfer).then(open);
      }}
      className={`flex min-h-[340px] flex-col items-center justify-center gap-2.5 rounded-[18px] border-2 border-dashed px-7 py-9 text-center transition-colors lg:min-h-[440px] ${over ? 'border-primary bg-primary-soft' : 'border-line-strong bg-alt'}`}
    >
      <div className="relative mb-3.5 h-[110px] w-[150px]" aria-hidden="true">
        <span className={`${card} left-0 -rotate-[8deg] text-emerald-500`} style={shadow}>
          <ImageIcon size={26} strokeWidth={1.8} />
        </span>
        <span className={`${card} right-0 rotate-[8deg] text-rose-500`} style={shadow}>
          <FileText size={26} strokeWidth={1.8} />
        </span>
        <span className={`${card} left-[41px] !top-0 z-10 text-primary transition-transform ${over ? '-translate-y-1.5' : ''}`} style={shadow}>
          <Film size={26} strokeWidth={1.8} />
        </span>
      </div>
      <div className="text-[1.3rem] font-extrabold tracking-[-0.02em] text-fg">Drop files to send</div>
      <p className="text-[0.97rem] text-muted">Pick a device in the next step. Nothing is uploaded.</p>
      <button type="button" className={`btn btn-primary mt-3.5 ${FOCUS}`} onClick={() => input.current?.click()}>
        <FilePlus2 size={17} strokeWidth={2} /> Choose files
      </button>
      <p className="mt-1.5 text-[0.83rem] text-muted">Videos, photos, PDF, ZIP, APK, documents: any type, any size</p>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          open(itemsFromInput(e.target.files));
          e.target.value = '';
        }}
      />
    </div>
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

/** Cells divided by hairlines, the way DoItAll lays out its tools. */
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
  { q: 'Is there a file size limit?', a: 'No. Files are written to disk piece by piece as they arrive, so a 50 GB video works the same way as a photo. The only limit is free space on the receiving device.' },
  { q: 'Which file types work?', a: 'All of them. Hopdrop sends the bytes of any file without looking inside, so videos, photos, documents, archives, apps and anything else arrive exactly as they were sent.' },
  { q: 'Where do my files go on the way?', a: 'Straight from one device to the other over an encrypted WebRTC connection. A small connection server helps the two devices find each other; file data never passes through it.' },
  { q: 'Why does my iPhone take a while before sending videos?', a: 'When you pick videos from Photos, iOS prepares each one before handing it to the browser, and downloads it first if it is stored in iCloud. That happens before Hopdrop receives anything and can take minutes for long videos. Saving the videos to the Files app and picking them from there (Choose File or Browse) skips that step and keeps the original quality.' },
  { q: 'Do both devices need to be on at the same time?', a: 'Yes, because nothing is stored in between. With the extension, a transfer to an offline device waits and starts by itself when that device is back, as long as your browser stays open.' },
  { q: 'Is there an app for my phone?', a: 'Not in the App Store or Google Play. On a phone you use this website, which you can add to your home screen so it opens like an app.' },
  { q: 'Does it work over the internet or only on the same Wi-Fi?', a: 'Both. Most networks connect directly. A few strict ones, such as some mobile and office networks, need a relay (TURN) server, which you can add in Settings.' },
];

export function Landing() {
  return (
    <div className="bg-page">
      <header className="sticky top-0 z-40 border-b border-line bg-page/90 backdrop-blur-md">
        <div className="wrap flex h-16 items-center gap-8">
          <a href="/" aria-label="Hopdrop home" className={`rounded-lg ${FOCUS}`}>
            <Logo size="lg" />
          </a>
          <nav className="hidden items-center gap-0.5 md:flex">
            {[
              ['#how', 'How it works'],
              ['#features', 'Features'],
              ['#get', 'Get Hopdrop'],
              ['#faq', 'Questions'],
            ].map(([href, label]) => (
              <a key={href} href={href} className="rounded-lg px-3 py-1.5 text-[0.93rem] font-semibold text-muted hover:text-fg">
                {label}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2.5">
            <ThemeToggle />
            <a href="/app" onClick={go} className={`btn btn-primary btn-sm ${FOCUS}`}>
              Open the app
            </a>
          </div>
        </div>
      </header>

      <section className="wrap grid min-h-[calc(100svh-65px)] items-center gap-10 py-14 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16">
        <div>
          <h1 className="max-w-[15ch] text-balance text-[clamp(2.5rem,5vw,4.2rem)] font-extrabold leading-[1.05] tracking-[-0.04em] text-fg">Send any file between your devices</h1>
          <p className="mb-8 mt-5 max-w-[32em] text-[1.15rem] leading-relaxed text-muted">
            Move videos, photos, folders and links from your phone to your computer and back. Files go directly from one device to the other, so there is no upload, no size limit and no account.
          </p>
          <div className="flex flex-wrap gap-3">
            <a href="/app" onClick={go} className={`btn btn-primary btn-lg ${FOCUS}`}>
              Open the web app
            </a>
            <a href="#get" className={`btn btn-lg ${FOCUS}`}>
              Get the browser extension
            </a>
          </div>
          <p className="mt-6 max-w-[32em] text-[0.93rem] leading-relaxed text-muted">Runs in Chrome, Edge, Safari and Firefox. Nothing to install from an app store.</p>
        </div>
        <HeroDrop />
      </section>

      <Band id="how">
        <H2 sub="You connect two devices once. After that, sending is pick, choose the device, send.">How it works</H2>
        <CellGrid cols="md:grid-cols-3">
          <Cell title="Open Hopdrop on both devices">On a computer, use the browser extension or this website. On a phone, open this website; you can add it to your home screen.</Cell>
          <Cell title="Connect them once">Each device has a code like K7QM-2XPA and a QR code. Type one device's code on the other, or scan the QR code with a phone camera.</Cell>
          <Cell title="Pick, choose, send">Pick or drop files, choose the device and press Send. Every file shows its own progress, and the other device saves it as it arrives.</Cell>
        </CellGrid>
      </Band>

      <Band id="features" alt>
        <H2 sub="Built for the files that do not fit in a chat app or an email.">What it handles</H2>
        <CellGrid cols="sm:grid-cols-2 lg:grid-cols-3">
          <Cell title="Large files">Files are written to disk as they arrive, so a 200 GB video uses no more memory than a photo.</Cell>
          <Cell title="Every file type">Videos, photos, documents, archives and anything else arrive byte for byte as they were sent.</Cell>
          <Cell title="Whole folders">A folder arrives with its subfolders intact, ready in your Downloads.</Cell>
          <Cell title="Dropped connections">If the Wi-Fi drops halfway, the transfer pauses and continues from where it stopped.</Cell>
          <Cell title="Links and text">Paste a link on the laptop and open it on the phone, or send a note without emailing yourself.</Cell>
          <Cell title="Private transfers">Encrypted end to end. A device you have not added has to ask before it can send you anything.</Cell>
        </CellGrid>
      </Band>

      <Band id="get">
        <H2 sub="Hopdrop is not in the App Store, Google Play or the Chrome Web Store. Use the website, or install the extension yourself.">Get Hopdrop</H2>
        <CellGrid cols="md:grid-cols-2">
          <div className="flex flex-col p-7 sm:p-9">
            <h3 className="text-[1.4rem] font-extrabold tracking-[-0.025em] text-fg">Web app</h3>
            <p className="mt-2 text-[0.97rem] leading-relaxed text-muted">For phones and any computer. Nothing to install, and it works together with the extension.</p>
            <ul className="mt-5 space-y-2.5 text-[0.97rem] leading-relaxed text-fg">
              <li>Opens in any modern browser.</li>
              <li>On a phone, use Add to Home Screen to open it like an app.</li>
              <li>On Android it then also appears when you tap Share in other apps.</li>
              <li>Keep the page open while files are moving.</li>
            </ul>
            <div className="mt-auto pt-8">
              <a href="/app" onClick={go} className={`btn btn-primary ${FOCUS}`}>
                Open the web app
              </a>
            </div>
          </div>
          <div className="flex flex-col p-7 sm:p-9">
            <h3 className="text-[1.4rem] font-extrabold tracking-[-0.025em] text-fg">Browser extension</h3>
            <p className="mt-2 text-[0.97rem] leading-relaxed text-muted">For Chrome and Edge on a computer. It receives in the background while the browser is open and saves files to your Downloads folder.</p>
            <ul className="mt-5 space-y-2.5 text-[0.97rem] leading-relaxed text-fg">
              <li>Download the zip below and unzip it.</li>
              <li>
                Open <code className="rounded-md border border-line bg-alt px-1.5 py-0.5 text-[0.85rem]">chrome://extensions</code> and turn on Developer mode.
              </li>
              <li>Choose Load unpacked and select the unzipped folder.</li>
            </ul>
            <div className="mt-auto pt-8">
              <a href={EXTENSION_ZIP} download className={`btn ${FOCUS}`}>
                Download the extension
              </a>
            </div>
          </div>
        </CellGrid>
      </Band>

      <Band id="faq" alt>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr] lg:gap-16">
          <div>
            <h2 className="text-[clamp(1.9rem,3.2vw,2.6rem)] font-extrabold leading-[1.1] tracking-[-0.035em] text-fg">Questions</h2>
            <p className="mt-3.5 text-[1.07rem] leading-relaxed text-muted">Short answers about size limits, privacy and phones.</p>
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

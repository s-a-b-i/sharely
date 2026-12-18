import '@fontsource-variable/archivo/standard.css';
import { ChevronDown, FilePlus2 } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { itemsFromDrop, itemsFromInput } from '../ui/files';
import { navigate, setPendingFiles } from './nav';
import { Logo, Qr, ThemeToggle } from '../ui/bits';
import { FOCUS } from '../ui/components';

const EXTENSION_ZIP = '/hopdrop-extension.zip';

function go(e: React.MouseEvent) {
  e.preventDefault();
  navigate('/app');
}

/**
 * Hero: a big expanded headline over a real photo of a laptop and a phone on a bright desk (Artem Podrez on
 * Pexels, free under the Pexels License), with a screenshot of Hopdrop on the laptop screen and a Scan it card
 * on the desk. Files dropped anywhere on the hero open the app with them ready to send.
 */
function Hero() {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const open = (items: Awaited<ReturnType<typeof itemsFromDrop>>) => {
    if (!items.length) return;
    setPendingFiles(items);
    navigate('/app');
  };
  return (
    <section
      className="relative overflow-hidden"
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        void itemsFromDrop(e.dataTransfer).then(open);
      }}
    >
      <div className="wrap relative z-10 flex flex-col items-center pt-12 text-center sm:pt-14">
        <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-1.5 text-[0.85rem] font-semibold text-muted shadow-[0_2px_0_var(--border-strong)]">
          <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
          Free, no account, no size limit
        </span>
        <h1 className="hero-title mt-6 text-[clamp(2.4rem,5.6vw,5.8rem)]">
          Send<span className="text-primary">.</span>
          <wbr />
          Receive<span className="text-primary">.</span>
          <wbr />
          Done<span className="text-primary">.</span>
        </h1>
        <p className="mt-6 max-w-[40em] text-[1.06rem] leading-relaxed text-muted sm:text-[1.15rem]">
          Move videos, photos, folders and links between your phone and computer. Files go straight from one device to the other: no upload, no size limit, no account.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <button type="button" className={`btn btn-primary btn-lg ${FOCUS}`} onClick={() => input.current?.click()}>
            <FilePlus2 size={18} strokeWidth={2.1} /> Choose files to send
          </button>
          <a href="#get" className={`btn btn-lg ${FOCUS}`}>
            Get the browser extension
          </a>
        </div>
        <p className="mt-4 text-[0.9rem] text-muted">Or drop files anywhere on this page. Works in Chrome, Edge, Safari and Firefox.</p>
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

      {/* The photo is cropped to a wide strip; the inner box keeps the photo's own 16:9 shape, so the screenshot
          and the Scan it card stay on the laptop screen and the desk at every width. */}
      <div className="hero-photo relative mx-auto mt-8 aspect-[1.25] w-full max-w-[1760px] sm:mt-10 sm:aspect-[2.1] lg:aspect-[2.4]">
        <div className="absolute left-1/2 top-0 aspect-[16/9] w-[200%] -translate-x-1/2 -translate-y-[18%] sm:w-full">
          <img
            src="/images/hero-desk.jpg"
            srcSet="/images/hero-desk-1200.jpg 1200w, /images/hero-desk.jpg 2400w"
            sizes="(max-width: 640px) 200vw, 100vw"
            alt="A laptop and a phone on a bright desk"
            className="hero-desk absolute inset-0 h-full w-full"
            fetchPriority="high"
          />
          <img
            src="/images/hero-app.jpg"
            alt="Hopdrop open on the laptop, sending a video to a phone"
            className="hero-screen absolute object-cover object-left-top"
            style={{ left: '35.5%', top: '23.7%', width: '31.4%', height: '37.4%' }}
          />
          <a
            href="/app"
            onClick={go}
            className={`absolute hidden flex-col items-center rounded-2xl border border-line bg-surface p-2.5 pb-0 shadow-[0_4px_0_var(--border-strong),0_18px_40px_rgb(17_24_39/0.18)] transition-transform hover:-translate-y-1 md:flex ${FOCUS}`}
            style={{ left: '74%', top: '50%' }}
          >
            <Qr text={`${location.origin}/app`} size={96} alt="QR code that opens Hopdrop on your phone" />
            <span className="py-2 text-[0.85rem] font-bold text-fg">Scan to open on your phone</span>
          </a>
        </div>
      </div>

      {over && (
        <div className="pointer-events-none absolute inset-3 z-20 grid place-items-center rounded-[22px] border-[3px] border-dashed border-primary bg-primary-soft backdrop-blur-sm">
          <div className="hero-title text-[clamp(2rem,5vw,4rem)] text-primary">Drop to send</div>
        </div>
      )}
    </section>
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

      <Hero />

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

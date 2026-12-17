import { ChevronDown } from 'lucide-react';
import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Logo } from './ui/bits';
import { FOCUS, PRESS } from './ui/components';
import './web.css';

const EXTENSION_ZIP = 'sharely-extension.zip';
const WRAP = 'mx-auto max-w-6xl px-5 sm:px-8';

function LinkButton({ href, children, primary = false, download = false, small = false }: { href: string; children: ReactNode; primary?: boolean; download?: boolean; small?: boolean }) {
  return (
    <a
      href={href}
      download={download || undefined}
      className={`inline-flex items-center justify-center rounded-xl border-2 border-ink font-semibold shadow-brut-sm ${small ? 'h-10 px-4 text-sm' : 'h-12 px-5 text-[15px]'} ${primary ? 'bg-violet text-white' : 'bg-white text-gray-900 hover:bg-gray-50'} ${PRESS} ${FOCUS}`}
    >
      {children}
    </a>
  );
}

/** A full-width band with a hairline on top: the page's sections. */
function Band({ id, children, className = '' }: { id?: string; children: ReactNode; className?: string }) {
  return (
    <section id={id} className={`scroll-mt-4 border-t border-gray-200 ${className}`}>
      <div className={`${WRAP} py-16 sm:py-20`}>{children}</div>
    </section>
  );
}

function H2({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-10 max-w-2xl">
      <h2 className="text-3xl font-extrabold leading-[1.15] tracking-[-0.03em] text-gray-900 sm:text-[2.1rem]">{children}</h2>
      {sub && <p className="mt-3 text-base leading-relaxed text-gray-500">{sub}</p>}
    </div>
  );
}

/** Cells divided by hairlines, the way DoItAll lays out its tools. */
function CellGrid({ children, cols }: { children: ReactNode; cols: string }) {
  return <div className={`grid overflow-hidden rounded-2xl border border-gray-200 bg-gray-200 [&>*]:bg-white ${cols} gap-px`}>{children}</div>;
}

function Cell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="p-6 sm:p-7">
      <h3 className="text-[17px] font-bold tracking-[-0.01em] text-gray-900">{title}</h3>
      <p className="mt-2 text-[15px] leading-relaxed text-gray-500">{children}</p>
    </div>
  );
}

const FAQ: { q: string; a: string }[] = [
  { q: 'Is there a file size limit?', a: 'No. Files are written to disk piece by piece as they arrive, so a 50 GB video works the same way as a photo. The only limit is free space on the receiving device.' },
  { q: 'Which file types work?', a: 'All of them. Sharely sends the bytes of any file without looking inside, so videos, photos, documents, archives, apps and anything else arrive exactly as they were sent.' },
  { q: 'Where do my files go on the way?', a: 'Straight from one device to the other over an encrypted WebRTC connection. A small connection server helps the two devices find each other; file data never passes through it.' },
  { q: 'Why does my iPhone take a while before sending videos?', a: 'When you pick videos from Photos, iOS prepares each one before handing it to the browser, and downloads it first if it is stored in iCloud. That happens before Sharely receives anything and can take minutes for long videos. Saving the videos to the Files app and picking them from there (Choose File or Browse) skips that step and keeps the original quality.' },
  { q: 'Do both devices need to be on at the same time?', a: 'Yes, because nothing is stored in between. With the extension, a transfer to an offline device waits and starts by itself when that device is back, as long as your browser stays open.' },
  { q: 'Is there an app for my phone?', a: 'Not in the App Store or Google Play. On a phone you use the website, which you can add to your home screen so it opens like an app.' },
  { q: 'Does it work over the internet or only on the same Wi-Fi?', a: 'Both. Most networks connect directly. A few strict ones, such as some mobile and office networks, need a relay (TURN) server, which you can add in Settings.' },
];

function Landing() {
  return (
    <div className="bg-white">
      <header className="border-b border-gray-200">
        <nav className={`${WRAP} flex h-16 items-center justify-between gap-4`}>
          <a href="./" aria-label="Sharely home" className={`rounded-lg ${FOCUS}`}>
            <Logo size="lg" />
          </a>
          <div className="flex items-center gap-7">
            <a href="#how" className="hidden text-[15px] font-medium text-gray-600 hover:text-gray-900 md:inline">How it works</a>
            <a href="#get" className="hidden text-[15px] font-medium text-gray-600 hover:text-gray-900 md:inline">Get Sharely</a>
            <a href="#faq" className="hidden text-[15px] font-medium text-gray-600 hover:text-gray-900 md:inline">Questions</a>
            <LinkButton href="app.html" primary small>
              Open the app
            </LinkButton>
          </div>
        </nav>
      </header>

      <section className={`${WRAP} grid items-center gap-12 py-16 sm:py-20 lg:grid-cols-[1fr_1.05fr] lg:gap-16`}>
        <div>
          <h1 className="text-[2.6rem] font-extrabold leading-[1.04] tracking-[-0.04em] text-gray-900 sm:text-6xl">Send any file between your devices</h1>
          <p className="mt-6 max-w-xl text-lg leading-[1.6] text-gray-500 sm:text-[1.15rem]">
            Move videos, photos, folders and links from your phone to your computer and back. Files go directly from one device to the other, so there is no upload, no size limit and no account.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <LinkButton href="app.html" primary>
              Open the web app
            </LinkButton>
            <LinkButton href="#get">Get the browser extension</LinkButton>
          </div>
          <p className="mt-5 max-w-xl text-sm leading-relaxed text-gray-500">Runs in Chrome, Edge, Safari and Firefox. There is no app to install from a store.</p>
        </div>
        <figure className="rounded-2xl border border-dashed border-gray-300 bg-gray-50 p-3 sm:p-4">
          <img src="screens/web-app.png" alt="The Sharely web app: picked videos shown as tiles, sending progress and the device list" className="w-full rounded-xl border border-gray-200 bg-white" />
        </figure>
      </section>

      <Band id="how">
        <H2 sub="You connect two devices once. After that, sending is pick, choose the device, send.">How it works</H2>
        <CellGrid cols="md:grid-cols-3">
          <Cell title="Open Sharely on both devices">On a computer, use the browser extension or this website. On a phone, open this website; you can add it to your home screen.</Cell>
          <Cell title="Connect them once">Each device has a code like K7QM-2XPA and a QR code. Type one device's code on the other, or scan the QR code with a phone camera.</Cell>
          <Cell title="Pick, choose, send">Pick or drop files, choose the device and press Send. Every file shows its own progress, and the other device saves it as it arrives.</Cell>
        </CellGrid>
      </Band>

      <Band className="bg-gray-50">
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
        <H2 sub="Sharely is not in the App Store, Google Play or the Chrome Web Store. You use the website, or install the extension yourself.">Get Sharely</H2>
        <CellGrid cols="md:grid-cols-2">
          <div className="flex flex-col p-6 sm:p-8">
            <h3 className="text-xl font-extrabold tracking-[-0.02em] text-gray-900">Web app</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-gray-500">For phones and any computer. Nothing to install, and it works together with the extension.</p>
            <ul className="mt-4 space-y-2 text-[15px] leading-relaxed text-gray-700">
              <li>Opens in any modern browser.</li>
              <li>On a phone, use Add to Home Screen to open it like an app.</li>
              <li>On Android, it then also appears when you tap Share in other apps.</li>
              <li>Keep the page open while files are moving.</li>
            </ul>
            <div className="mt-auto pt-7">
              <LinkButton href="app.html" primary>
                Open the web app
              </LinkButton>
            </div>
          </div>
          <div className="flex flex-col p-6 sm:p-8">
            <h3 className="text-xl font-extrabold tracking-[-0.02em] text-gray-900">Browser extension</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-gray-500">For Chrome and Edge on a computer. It receives in the background while the browser is open and saves files to your Downloads folder.</p>
            <ul className="mt-4 space-y-2 text-[15px] leading-relaxed text-gray-700">
              <li>Download the zip below and unzip it.</li>
              <li>
                Open <code className="rounded bg-gray-100 px-1 py-0.5 text-[13px]">chrome://extensions</code> and turn on Developer mode.
              </li>
              <li>Choose Load unpacked and select the unzipped folder.</li>
            </ul>
            <div className="mt-auto pt-7">
              <LinkButton href={EXTENSION_ZIP} download>
                Download the extension
              </LinkButton>
            </div>
          </div>
        </CellGrid>
      </Band>

      <Band id="faq">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr] lg:gap-16">
          <div>
            <h2 className="text-3xl font-extrabold leading-[1.15] tracking-[-0.03em] text-gray-900 sm:text-[2.1rem]">Questions</h2>
            <p className="mt-3 text-base leading-relaxed text-gray-500">Short answers about size limits, privacy and phones.</p>
          </div>
          <div className="divide-y divide-gray-200 border-y border-gray-200">
            {FAQ.map((f) => (
              <details key={f.q} className="group">
                <summary className={`flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-[15px] font-bold text-gray-900 ${FOCUS}`}>
                  {f.q}
                  <ChevronDown size={18} strokeWidth={2} className="shrink-0 text-gray-400 transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <p className="pb-5 pr-8 text-[15px] leading-relaxed text-gray-500">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </Band>

      <footer className="border-t border-gray-200">
        <div className={`${WRAP} flex flex-wrap items-center justify-between gap-4 py-8`}>
          <Logo />
          <p className="text-sm text-gray-500">Sharely {__VERSION__}. Files go from device to device and are never stored on a server.</p>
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

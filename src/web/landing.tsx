import { Plus } from 'lucide-react';
import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Logo } from '../ui/bits';
import { FOCUS, PRESS } from '../ui/components';
import '../pages/index.css';

const EXTENSION_ZIP = 'sharely-extension.zip';

function LinkButton({ href, children, primary = false, download = false }: { href: string; children: ReactNode; primary?: boolean; download?: boolean }) {
  return (
    <a
      href={href}
      download={download || undefined}
      className={`inline-flex h-12 items-center justify-center rounded-xl border-2 border-ink px-5 text-[15px] font-semibold shadow-brut-sm ${primary ? 'bg-violet text-white' : 'bg-white text-gray-900 hover:bg-gray-50'} ${PRESS} ${FOCUS}`}
    >
      {children}
    </a>
  );
}

/** A heading on the left and its content on the right (stacked on phones). */
function Block({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-6 border-t border-gray-200 py-14">
      <div className="grid gap-6 md:grid-cols-[14rem_1fr] md:gap-12">
        <h2 className="text-xl font-semibold tracking-tight text-gray-900">{title}</h2>
        <div>{children}</div>
      </div>
    </section>
  );
}

function Item({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="border-b border-gray-100 py-4 first:pt-0 last:border-0 last:pb-0">
      <h3 className="text-[15px] font-medium text-gray-900">{title}</h3>
      <p className="mt-1 text-[15px] leading-relaxed text-gray-600">{children}</p>
    </div>
  );
}

const FAQ: { q: string; a: string }[] = [
  { q: 'Is there a file size limit?', a: 'No. Files are written to disk piece by piece as they arrive, so a 50 GB video works the same way as a photo. The only limit is free space on the receiving device.' },
  { q: 'Where do my files go on the way?', a: 'Straight from one device to the other over an encrypted WebRTC connection. A small connection server helps the two devices find each other, but file data never passes through it.' },
  { q: 'Do both devices need to be on at the same time?', a: 'Yes, because nothing is stored in between. With the extension, a transfer to an offline device waits and starts by itself when that device is back, as long as your browser stays open.' },
  { q: 'Why does my iPhone take a while before sending videos?', a: 'After you tap Done in the photo picker, iOS prepares each video before handing it to the browser, and downloads it first if it is stored in iCloud. A small circle fills on the thumbnail while that happens. Picking a few videos at a time gets the first ones moving sooner.' },
  { q: 'What happens if the connection drops?', a: 'The transfer pauses and continues from the last byte that arrived once the devices reconnect, instead of starting again.' },
  { q: 'Does it work over the internet or only on the same Wi-Fi?', a: 'Both. Most networks connect directly. A few strict ones, such as some mobile and office networks, need a relay (TURN) server, which you can add in Settings.' },
  { q: 'Can strangers send me files?', a: 'Only someone who knows your device code, and devices you have not added always have to ask first. You can make a new code at any time.' },
];

function Landing() {
  return (
    <div className="bg-white">
      <div className="mx-auto max-w-5xl px-5 sm:px-8">
        <nav className="flex items-center justify-between gap-4 py-5">
          <a href="./" aria-label="Sharely home" className={`rounded-lg ${FOCUS}`}>
            <Logo size="lg" />
          </a>
          <div className="flex items-center gap-6">
            <a href="#how" className="hidden text-sm text-gray-600 hover:text-gray-900 sm:inline">How it works</a>
            <a href="#faq" className="hidden text-sm text-gray-600 hover:text-gray-900 sm:inline">Questions</a>
            <a href="app.html" className={`inline-flex h-10 items-center rounded-lg border-2 border-ink bg-white px-4 text-sm font-semibold text-gray-900 shadow-brut-sm hover:bg-gray-50 ${PRESS} ${FOCUS}`}>
              Open the app
            </a>
          </div>
        </nav>

        <header className="grid items-center gap-12 pb-16 pt-10 md:grid-cols-[1fr_20rem] md:pt-16">
          <div>
            <h1 className="max-w-xl text-4xl font-bold leading-[1.1] tracking-tight text-gray-900 sm:text-5xl">Send files between your phone and computer, whatever their size.</h1>
            <p className="mt-5 max-w-lg text-lg leading-relaxed text-gray-600">
              Sharely moves photos, videos, folders and links directly from one of your devices to another. Nothing is uploaded to a server along the way, which is why large files are not a problem.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <LinkButton href="app.html" primary>
                Open the web app
              </LinkButton>
              <LinkButton href="#get">Get the browser extension</LinkButton>
            </div>
            <p className="mt-5 text-sm text-gray-500">Free to use, with no account, in Chrome, Edge, Safari and Firefox.</p>
          </div>
          <figure className="mx-auto w-full max-w-[20rem]">
            <img src="screens/phone.png" alt="Sharely on a phone, with a received file and a sent link in the activity list" className="w-full rounded-[1.75rem] border border-gray-200 shadow-xl shadow-gray-200/60" />
          </figure>
        </header>

        <Block id="how" title="How it works">
          <Item title="Open Sharely on both devices">On a computer, install the extension or open the web app. On a phone, open this site; you can add it to your home screen.</Item>
          <Item title="Connect them once">Each device has a code like K7QM-2XPA. Type one device's code on the other, or scan its QR code with a phone camera. They remember each other from then on.</Item>
          <Item title="Send">Pick or drop files, choose the device, press Send. Each file shows its own progress, and the other device saves it when it arrives.</Item>
        </Block>

        <Block title="What it handles">
          <Item title="Large files">Files are streamed to disk as they arrive, so memory use stays the same for a 20 MB photo and a 200 GB video.</Item>
          <Item title="Whole folders">A folder arrives with its subfolders intact.</Item>
          <Item title="Dropped connections">If the Wi-Fi drops halfway, the transfer pauses and picks up from where it stopped.</Item>
          <Item title="Links and text">Paste a link on the laptop and open it on the phone, or send a note without emailing yourself.</Item>
          <Item title="Sending from any web page">With the extension, right-click a page, link, image, video or selected text and send it to a device.</Item>
          <Item title="Privacy">Transfers are encrypted end to end. A device you have not added has to ask before it can send you anything.</Item>
        </Block>

        <Block id="get" title="Get Sharely">
          <div className="grid gap-10 sm:grid-cols-2 sm:gap-8">
            <div>
              <h3 className="text-[15px] font-medium text-gray-900">Browser extension</h3>
              <p className="mt-1 text-[15px] leading-relaxed text-gray-600">For Chrome and Edge on a computer. It receives in the background while the browser is open and saves files to your Downloads folder.</p>
              <p className="mt-3 text-sm leading-relaxed text-gray-600">
                Download and unzip it, open <code className="rounded bg-gray-100 px-1 py-0.5 text-[13px]">chrome://extensions</code>, turn on Developer mode, then choose Load unpacked and select the folder.
              </p>
              <div className="mt-5">
                <LinkButton href={EXTENSION_ZIP} download primary>
                  Download the extension
                </LinkButton>
              </div>
            </div>
            <div>
              <h3 className="text-[15px] font-medium text-gray-900">Web app</h3>
              <p className="mt-1 text-[15px] leading-relaxed text-gray-600">For phones and any other browser. Nothing to install, and it works with the extension. On Android, once it is on your home screen, Sharely also appears when you tap Share in other apps.</p>
              <p className="mt-3 text-sm leading-relaxed text-gray-600">Keep the page open while files are moving; phones pause pages that are in the background.</p>
              <div className="mt-5">
                <LinkButton href="app.html">Open the web app</LinkButton>
              </div>
            </div>
          </div>
        </Block>

        <Block id="faq" title="Questions">
          <div className="divide-y divide-gray-100">
            {FAQ.map((f) => (
              <details key={f.q} className="group py-1">
                <summary className={`flex cursor-pointer list-none items-center justify-between gap-4 rounded py-3 text-[15px] font-medium text-gray-900 ${FOCUS}`}>
                  {f.q}
                  <Plus size={18} strokeWidth={2} className="shrink-0 text-gray-400 transition-transform group-open:rotate-45" aria-hidden="true" />
                </summary>
                <p className="pb-4 pr-8 text-[15px] leading-relaxed text-gray-600">{f.a}</p>
              </details>
            ))}
          </div>
        </Block>

        <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-gray-200 py-8">
          <Logo />
          <p className="text-sm text-gray-500">Sharely {__VERSION__}. Files go from device to device and are never stored on a server.</p>
        </footer>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <Landing />
  </StrictMode>,
);

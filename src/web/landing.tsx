import { Check, ChevronDown, FilePlus2, FileText, FileVideo, FolderTree, Image as ImageIcon, HardDrive, Link2, Puzzle, RefreshCw, ShieldCheck, Shapes, Smartphone } from 'lucide-react';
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

const HOP_FILES = [
  { icon: <FileVideo />, delay: '0s' },
  { icon: <ImageIcon />, delay: '-1s' },
  { icon: <FileText />, delay: '-2s' },
];

/**
 * The hero photo, cropped to a wide card. The inner box keeps the photo's own 3:2 shape, so the phone's screen,
 * the hopping files and the Scan it card stay in place at every width; their sizes use cqw (1% of that box).
 */
function HeroPhoto() {
  return (
    <div className="wrap relative mt-12 sm:mt-14">
      <div className="hero-card relative aspect-[1.7] overflow-hidden rounded-[28px] sm:aspect-[2.2] lg:aspect-[2.75]">
        <div className="hero-box absolute left-1/2 top-0 aspect-[3/2] w-[143%] -translate-x-1/2 sm:w-full">
          <img
            src="/images/hero-flatlay.jpg"
            srcSet="/images/hero-flatlay-1200.jpg 1200w, /images/hero-flatlay.jpg 2400w"
            sizes="(max-width: 640px) 143vw, 1240px"
            alt="A laptop and a phone on a beige desk"
            className="hero-img absolute inset-0 h-full w-full"
            fetchPriority="high"
          />
          {/* The phone's screen, turned to match the phone in the photo: a file arriving. */}
          <div className="hero-phone absolute flex items-center gap-[0.9cqw] px-[1.3cqw]" aria-hidden="true">
            <span className="hero-phone-check grid aspect-square w-[3.2cqw] shrink-0 place-items-center rounded-full bg-emerald-500 text-white">
              <Check className="h-[60%] w-[60%]" strokeWidth={3.4} />
            </span>
            <span className="min-w-0 flex-1 text-left">
              <span className="block text-[1.25cqw] font-extrabold leading-tight text-white">Received</span>
              <span className="block truncate text-[0.95cqw] leading-tight text-white/60">Holiday in Hunza.mp4</span>
              <span className="mt-[0.5cqw] block h-[0.35cqw] overflow-hidden rounded-full bg-white/15">
                <span className="hero-phone-bar block h-full rounded-full bg-[var(--primary)]" />
              </span>
            </span>
          </div>
          {HOP_FILES.map((f, i) => (
            <span key={i} className="hero-hop absolute" style={{ animationDelay: f.delay }} aria-hidden="true">
              <span className="hero-hop-arc block" style={{ animationDelay: f.delay }}>
                <span className="grid aspect-[4/5] w-[3.3cqw] place-items-center rounded-[0.7cqw] border border-[var(--border-strong)] bg-white text-[var(--primary)] shadow-[0_0.4cqw_1.2cqw_rgb(60_30_20/0.22)] [&>svg]:h-[55%] [&>svg]:w-[55%]">
                  {f.icon}
                </span>
              </span>
            </span>
          ))}
          <a
            href="/app"
            onClick={go}
            className={`scan absolute hidden -translate-x-1/2 -translate-y-1/2 flex-col items-center transition-transform hover:-translate-y-[calc(50%+4px)] md:flex ${FOCUS}`}
            style={{ left: '81%', top: '33%' }}
          >
            <Qr text={`${location.origin}/app`} size={112} alt="QR code that opens Hopdrop on your phone" />
            <span className="py-2 text-[0.95rem] font-extrabold tracking-[-0.01em] text-white">Scan it on your phone</span>
          </a>
        </div>
      </div>
    </div>
  );
}

/**
 * Hero: a giant heavy headline, one line under it, the two main actions, and a real photo of a laptop and a phone
 * (kaboompics on Pexels, free under the Pexels License) with files hopping from one to the other and a "Scan it"
 * card that opens the app on a phone. Files dropped anywhere on the hero open the app with them ready to send.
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
      className="relative pb-16 sm:pb-24"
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
      <div className="wrap relative z-10 flex flex-col items-center pt-10 text-center sm:pt-12 lg:pt-14">
        <h1 className="display text-[clamp(2rem,9.4vw,8.6rem)]">
          Send<span className="text-primary">.</span>Hop<span className="text-primary">.</span>Drop<span className="text-primary">.</span>
        </h1>
        <p className="mt-6 max-w-[34em] text-[1.05rem] font-medium leading-relaxed text-fg/80 sm:text-[1.15rem]">
          Videos, photos, folders and links, straight from one of your devices to another. No upload, no size limit, no account.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <button type="button" className={`btn btn-primary btn-lg ${FOCUS}`} onClick={() => input.current?.click()}>
            <FilePlus2 size={18} strokeWidth={2.2} /> Choose files to send
          </button>
          <a href="/app" onClick={go} className={`btn btn-lg ${FOCUS}`}>
            Open the web app
          </a>
        </div>
        <p className="mt-4 text-[0.9rem] text-muted">Or drop files anywhere here. Any type, any size.</p>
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

      <HeroPhoto />

      {over && (
        <div className="pointer-events-none absolute inset-3 z-20 grid place-items-center rounded-[22px] border-[3px] border-dashed border-primary bg-primary-soft backdrop-blur-sm">
          <div className="display text-[clamp(2rem,5vw,4rem)] text-primary">Drop to send</div>
        </div>
      )}
    </section>
  );
}

function Section({ id, children, alt = false }: { id?: string; children: ReactNode; alt?: boolean }) {
  return (
    <section id={id} className={alt ? 'bg-alt' : ''}>
      <div className="wrap py-20 sm:py-28">{children}</div>
    </section>
  );
}

function Heading({ kicker, children, sub }: { kicker: string; children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-12 max-w-3xl">
      <div className="mb-4 text-[0.85rem] font-extrabold uppercase tracking-[0.14em] text-primary">{kicker}</div>
      <h2 className="display text-[clamp(2.4rem,5.4vw,4.4rem)]">{children}</h2>
      {sub && <p className="mt-5 max-w-[36em] text-[1.08rem] leading-relaxed text-muted">{sub}</p>}
    </div>
  );
}

function Step({ n, title, children }: { n: string; title: string; children: ReactNode }) {
  return (
    <div className="clay p-8">
      <div className="display text-[3.6rem] text-primary">{n}</div>
      <h3 className="mt-5 text-[1.25rem] font-extrabold tracking-[-0.02em] text-fg">{title}</h3>
      <p className="mt-2 text-[0.98rem] leading-relaxed text-muted">{children}</p>
    </div>
  );
}

function Feature({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="clay p-7">
      <div className="grid h-12 w-12 place-items-center rounded-2xl bg-primary-soft text-primary">{icon}</div>
      <h3 className="mt-5 text-[1.15rem] font-extrabold tracking-[-0.02em] text-fg">{title}</h3>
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

const NAV: [string, string][] = [
  ['#how', 'How it works'],
  ['#features', 'Features'],
  ['#get', 'Get Hopdrop'],
  ['#faq', 'Questions'],
];

export function Landing() {
  return (
    <div className="landing min-h-screen">
      <div>
        <header className="sticky top-0 z-40 border-b border-line bg-page/85 backdrop-blur-md">
          <div className="wrap flex h-[68px] items-center gap-6">
            <a href="/" aria-label="Hopdrop home" className={`rounded-lg ${FOCUS}`}>
              <Logo size="lg" />
            </a>
            <nav className="mx-auto hidden items-center gap-1 md:flex">
              {NAV.map(([href, label]) => (
                <a key={href} href={href} className="rounded-full px-3.5 py-1.5 text-[0.93rem] font-semibold text-fg/75 hover:bg-alt hover:text-fg">
                  {label}
                </a>
              ))}
            </nav>
            <div className="ml-auto flex items-center gap-2.5 md:ml-0">
              <ThemeToggle />
              <a href="/app" onClick={go} className={`btn btn-primary btn-sm ${FOCUS}`}>
                Open the app
              </a>
            </div>
          </div>
        </header>

        <Hero />

        <Section id="how">
          <Heading kicker="How it works" sub="You connect two devices once. After that, sending is pick, choose the device, send.">
            Three steps<span className="text-primary">.</span> That's it<span className="text-primary">.</span>
          </Heading>
          <div className="grid gap-6 md:grid-cols-3">
            <Step n="01" title="Open Hopdrop on both">On a computer, use the browser extension or this website. On a phone, open this website; you can add it to your home screen.</Step>
            <Step n="02" title="Connect them once">Each device has a code like K7QM-2XPA and a QR code. Type one device's code on the other, or scan it with a phone camera. Devices on the same Wi-Fi find each other.</Step>
            <Step n="03" title="Pick, choose, send">Pick or drop files, choose the device and press Send. Every file shows its own progress, and the other device saves it as it arrives.</Step>
          </div>
        </Section>

        <Section id="features" alt>
          <Heading kicker="Features" sub="Built for the files that don't fit in a chat app or an email.">
            Big files<span className="text-primary">.</span> No limits<span className="text-primary">.</span>
          </Heading>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            <Feature icon={<HardDrive size={22} strokeWidth={2} />} title="Any size">Files are written to disk as they arrive, so a 200 GB video uses no more memory than a photo.</Feature>
            <Feature icon={<Shapes size={22} strokeWidth={2} />} title="Every file type">Videos, photos, documents, archives and anything else arrive byte for byte as they were sent.</Feature>
            <Feature icon={<FolderTree size={22} strokeWidth={2} />} title="Whole folders">A folder arrives with its subfolders intact, ready in your Downloads.</Feature>
            <Feature icon={<RefreshCw size={22} strokeWidth={2} />} title="Picks up where it stopped">If the Wi-Fi drops halfway, the transfer pauses and continues from the same spot.</Feature>
            <Feature icon={<Link2 size={22} strokeWidth={2} />} title="Links and text">Paste a link on the laptop and open it on the phone, or send a note without emailing yourself.</Feature>
            <Feature icon={<ShieldCheck size={22} strokeWidth={2} />} title="Private">Encrypted end to end. A device you haven't added has to ask before it can send you anything.</Feature>
          </div>
        </Section>

        <Section id="get">
          <Heading kicker="Get Hopdrop" sub="Not in the App Store, Google Play or the Chrome Web Store yet. Use the website, or install the extension yourself.">
            Phone<span className="text-primary">.</span> Computer<span className="text-primary">.</span> Both<span className="text-primary">.</span>
          </Heading>
          <div className="grid gap-6 md:grid-cols-2">
            <div className="clay flex flex-col p-8 sm:p-10">
              <div className="grid h-14 w-14 place-items-center rounded-2xl bg-primary-soft text-primary">
                <Smartphone size={26} strokeWidth={2} />
              </div>
              <h3 className="mt-6 text-[1.6rem] font-extrabold tracking-[-0.03em] text-fg">Web app</h3>
              <p className="mt-2 text-[0.98rem] leading-relaxed text-muted">For phones and any computer. Nothing to install, and it works together with the extension.</p>
              <ul className="mt-5 space-y-2.5 text-[0.98rem] leading-relaxed text-fg">
                <li>Opens in any modern browser.</li>
                <li>On a phone, use Add to Home Screen to open it like an app.</li>
                <li>On Android it then also appears when you tap Share in other apps.</li>
                <li>Keep the page open while files are moving.</li>
              </ul>
              <div className="mt-auto pt-8">
                <a href="/app" onClick={go} className={`btn btn-primary btn-lg ${FOCUS}`}>
                  Open the web app
                </a>
              </div>
            </div>
            <div className="clay flex flex-col p-8 sm:p-10">
              <div className="grid h-14 w-14 place-items-center rounded-2xl bg-primary-soft text-primary">
                <Puzzle size={26} strokeWidth={2} />
              </div>
              <h3 className="mt-6 text-[1.6rem] font-extrabold tracking-[-0.03em] text-fg">Browser extension</h3>
              <p className="mt-2 text-[0.98rem] leading-relaxed text-muted">For Chrome and Edge on a computer. It receives in the background while the browser is open and saves files to your Downloads folder.</p>
              <ul className="mt-5 space-y-2.5 text-[0.98rem] leading-relaxed text-fg">
                <li>Download the zip below and unzip it.</li>
                <li>
                  Open <code className="rounded-md border border-line bg-alt px-1.5 py-0.5 text-[0.85rem]">chrome://extensions</code> and turn on Developer mode.
                </li>
                <li>Choose Load unpacked and select the unzipped folder.</li>
              </ul>
              <div className="mt-auto pt-8">
                <a href={EXTENSION_ZIP} download className={`btn btn-lg ${FOCUS}`}>
                  Download the extension
                </a>
              </div>
            </div>
          </div>
        </Section>

        <Section id="faq" alt>
          <div className="grid gap-10 lg:grid-cols-[1fr_1.5fr] lg:gap-16">
            <Heading kicker="Questions" sub="Short answers about size limits, privacy and phones.">
              Good to know<span className="text-primary">.</span>
            </Heading>
            <div className="clay divide-y divide-line px-6 sm:px-8">
              {FAQ.map((f) => (
                <details key={f.q} className="group">
                  <summary className={`flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-[1.02rem] font-bold text-fg ${FOCUS}`}>
                    {f.q}
                    <ChevronDown size={18} strokeWidth={2.2} className="shrink-0 text-primary transition-transform group-open:rotate-180" aria-hidden="true" />
                  </summary>
                  <p className="pb-5 pr-6 text-[0.97rem] leading-relaxed text-muted">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </Section>

        <footer className="relative">
          <div className="wrap flex flex-col items-center pb-6 pt-20 text-center">
            <div className="display text-[clamp(2.6rem,8vw,6.5rem)]">
              Ready<span className="text-primary">?</span>
            </div>
            <p className="mt-4 max-w-[30em] text-[1.05rem] text-muted">Open Hopdrop on two devices and send your first file in under a minute.</p>
            <a href="/app" onClick={go} className={`btn btn-primary btn-lg mt-7 ${FOCUS}`}>
              Open the web app
            </a>
          </div>
          <div className="wrap flex flex-wrap items-center justify-between gap-4 border-t border-line py-6">
            <Logo />
            <p className="text-[0.9rem] text-muted">Hopdrop {__VERSION__}. Files go from device to device and are never stored on a server.</p>
          </div>
        </footer>
      </div>
    </div>
  );
}

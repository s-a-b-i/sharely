import { FOCUS } from '../ui/components';
import { Footer, Header } from './landing';

/** The privacy policy (also the one the Chrome Web Store listing links to). Plain words; keep it true to the code. */
const UPDATED = '23 December 2026';

const SECTIONS: { title: string; body: React.ReactNode }[] = [
  {
    title: 'The short version',
    body: (
      <>
        <p>
          DropKiwi sends files, links and text straight from one of your devices to another. Your files are never uploaded
          to or stored on a server. There are no accounts, no ads and no analytics, and nothing you send is read or sold.
        </p>
      </>
    ),
  },
  {
    title: 'What you send',
    body: (
      <>
        <p>
          Files, folders, links and text travel directly between the two devices over an encrypted WebRTC connection
          (DTLS). We cannot see them. DropKiwi runs no relay server: if two devices cannot reach each other directly, the
          transfer does not start (unless you add a relay server of your own in Settings).
        </p>
        <p>Received files are saved on the receiving device only: in the browser extension, in your Downloads folder.</p>
      </>
    ),
  },
  {
    title: 'What is stored on your device',
    body: (
      <p>
        Your device code, the name you give the device, your list of added devices, your settings and your transfer history
        are kept in the browser's own storage on your device. Removing the extension (or clearing the site's data) deletes
        them.
      </p>
    ),
  },
  {
    title: 'What leaves your device to make a connection',
    body: (
      <>
        <p>To find each other, devices need a little help from servers. These see only what is listed here:</p>
        <ul>
          <li>
            <b>Connection server.</b> To set up a direct connection, your device registers its 8-character device code with a
            signalling server (by default the free PeerJS server, 0.peerjs.com) and exchanges connection details with the
            other device through it. Like any server, it sees your IP address.
          </li>
          <li>
            <b>Address helpers (STUN).</b> Public STUN servers run by Google, Cloudflare and Twilio tell your device its
            public network address so the two devices can reach each other. They see your IP address and nothing else.
          </li>
          <li>
            <b>Nearby devices.</b> If "Visible nearby" is on (you can turn it off in Settings), your device code, device name,
            platform (for example "Chrome on Windows") and a random device id are sent to the DropKiwi website so devices on
            the same network can see each other. Others stop seeing you about 45 seconds after your last check-in, and the
            server forgets the entry within about 90 seconds. Entries are filed under a one-way hash of your network address;
            the address itself is not stored.
          </li>
          <li>
            <b>The same Wi-Fi or hotspot (Android app).</b> The app announces itself on the local network with a random
            temporary id that says nothing about you or your device. DropKiwi apps that hear it then exchange their device
            code, device name, platform and random device id over an encrypted connection, without any server.
          </li>
        </ul>
      </>
    ),
  },
  {
    title: 'Location',
    body: (
      <p>
        Only if you turn on "Distances", your browser asks for your location. Your approximate position is then shared with
        the devices you have added, so each can show how far away the others are. It is never sent to a server.
      </p>
    ),
  },
  {
    title: 'What we do not do',
    body: (
      <ul>
        <li>No accounts, sign-ins, email addresses or phone numbers.</li>
        <li>No analytics, tracking, advertising or fingerprinting.</li>
        <li>We do not sell, rent or share data, and we do not use it for anything other than connecting your devices.</li>
        <li>The extension does not read the pages you visit or your browsing history.</li>
      </ul>
    ),
  },
  {
    title: 'Browser extension permissions',
    body: (
      <ul>
        <li>
          <b>Downloads:</b> to save received files and to open or show them when you ask.
        </li>
        <li>
          <b>Notifications:</b> to tell you when something arrives or needs your OK.
        </li>
        <li>
          <b>Storage and unlimited storage:</b> to keep your devices and settings, and to hold large incoming files while
          they arrive.
        </li>
        <li>
          <b>Offscreen document:</b> to keep transfers running when the DropKiwi window is closed.
        </li>
        <li>
          <b>Context menus:</b> for "Send to device" when you right-click a page, link, image, video, audio or selected text.
        </li>
        <li>
          <b>Access to sites (optional, off until you allow it):</b> only to fetch an image you right-click, so it can be
          sent as a file. Nothing is read from any page otherwise.
        </li>
      </ul>
    ),
  },
  {
    title: 'Android app permissions',
    body: (
      <ul>
        <li>
          <b>Photos, videos and music:</b> to show them in the Send screen (and on a TV, in DropKiwi's own browser) so you
          can pick what to send. Nothing is read until you open it, and nothing goes anywhere you did not choose.
        </li>
        <li>
          <b>Install apps:</b> only when you tap Install on an app another of your devices sent. Android asks you to confirm
          every install.
        </li>
        <li>
          <b>Notifications and running in the background:</b> to keep receiving and show progress while DropKiwi is not on
          screen. The ongoing notification has a button to go offline.
        </li>
        <li>
          <b>Nearby Wi-Fi devices and Wi-Fi:</b> to find your devices on the same network, and to share over your
          phone&apos;s own hotspot when there is no Wi-Fi. They are not used to find your location.
        </li>
        <li>
          <b>Location (optional):</b> only for the &quot;Distances&quot; setting described above.
        </li>
        <li>
          <b>Scanning a QR code:</b> done by Google Play services&apos; scanner. DropKiwi itself has no camera permission.
        </li>
      </ul>
    ),
  },
  {
    title: 'Children',
    body: <p>DropKiwi does not knowingly collect any personal information from anyone, including children.</p>,
  },
  {
    title: 'Changes and contact',
    body: (
      <p>
        If this policy changes, the new version will be posted on this page with a new date. DropKiwi is open source: you
        can read exactly what it does in the{' '}
        <a href="https://github.com/s-a-b-i/sharely" className={`font-medium text-primary underline underline-offset-4 ${FOCUS}`}>
          source code
        </a>
        . Questions:{' '}
        <a href="https://github.com/s-a-b-i/sharely/issues" className={`font-medium text-primary underline underline-offset-4 ${FOCUS}`}>
          open an issue on GitHub
        </a>
        .
      </p>
    ),
  },
];

export function Privacy() {
  return (
    <div className="relative min-h-[100dvh] overflow-x-clip bg-[#f7f7f9]">
      <Header />
      <main className="wrap pb-10 pt-14 sm:pt-20">
        <div className="max-w-[68ch]">
          <h1 className="text-[clamp(2.2rem,4.6vw,3.4rem)] font-semibold leading-[1.05] tracking-[-0.045em] text-fg">Privacy policy</h1>
          <p className="mt-4 text-[1.02rem] text-fg/70">Last updated {UPDATED}. Applies to the DropKiwi website, browser extension and apps.</p>
          <div className="mt-12 space-y-11">
            {SECTIONS.map((s) => (
              <section key={s.title} aria-labelledby={id(s.title)}>
                <h2 id={id(s.title)} className="text-[1.3rem] font-semibold tracking-[-0.025em] text-fg">
                  {s.title}
                </h2>
                <div className="mt-3 space-y-3 text-[1.02rem] leading-[1.7] text-fg/80 [&_b]:font-semibold [&_b]:text-fg [&_li]:pl-1 [&_ul]:list-disc [&_ul]:space-y-2.5 [&_ul]:pl-5">
                  {s.body}
                </div>
              </section>
            ))}
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}

const id = (t: string) => t.toLowerCase().replace(/[^a-z]+/g, '-');

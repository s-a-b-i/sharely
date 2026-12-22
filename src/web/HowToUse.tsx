import { useGSAP } from '@gsap/react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useRef, type CSSProperties } from 'react';
import './how.css';

gsap.registerPlugin(ScrollTrigger);

const STEPS = [
  {
    title: 'Open it on both devices',
    text: 'Open DropKiwi on your phone and on your computer: in any browser, in the Android app, or with the Chrome extension. No account, nothing to sign up for.',
    tags: ['Any browser', 'Android app', 'Chrome extension'],
  },
  {
    title: 'Scan the code',
    text: 'Point your phone camera at the QR code on the other screen, or type its code. On the same Wi-Fi the devices also show up by themselves.',
    tags: ['QR code', 'Device code', 'Same Wi-Fi'],
  },
  {
    title: 'Accept once',
    text: 'Nothing connects by itself. The other device asks first, and after one tap on Accept the two know each other from then on.',
    tags: ['Asks first', 'Saved for next time'],
  },
  {
    title: 'Send anything',
    text: 'Choose one or more devices and pick photos, videos, files or a whole folder. They go straight from device to device, at full quality, as big as they are.',
    tags: ['Photos and videos', 'Folders', 'No size limit', 'Device to device'],
  },
];

/** Written out, because the style sheet only keeps class names it can find in the code. */
const TONES = ['stack-card--paper', 'stack-card--accent', 'stack-card--pale', 'stack-card--dark'];
const GLYPHS = ['⌗', '⌁', '✓', '↗'];

/**
 * "How it works": one large card per step. Each card stays near the top while you scroll, the next one slides up over it,
 * and they pile up like a deck, each a little lower than the one before so the earlier ones still show. The stacking is
 * plain CSS (position: sticky); GSAP only shrinks and darkens a card while it is being covered, scrubbed by the scroll,
 * and lets a card's contents rise in when it arrives. With reduced motion the cards still stack, without the rest.
 */
export function HowToUse() {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const cards = gsap.utils.toArray<HTMLElement>('.stack-card', root.current);
      // Each card shrinks and darkens while the next one slides over it.
      cards.forEach((card, i) => {
        const next = cards[i + 1];
        if (!next) return;
        gsap.to(card, { scale: 0.9 + i * 0.015, '--dim': 0.55, ease: 'none', scrollTrigger: { trigger: next, start: 'top bottom', end: 'top 20%', scrub: true } });
      });
      // A card's contents rise in when it arrives.
      cards.forEach((card) => {
        gsap.from(card.querySelectorAll('.stack-fade'), { y: 40, opacity: 0, duration: 1.1, ease: 'expo.out', stagger: 0.07, scrollTrigger: { trigger: card, start: 'top 75%', once: true } });
      });
    },
    { scope: root },
  );

  return (
    <section id="how" className="how" ref={root}>
      <div className="wrap">
        <h2 className="how-title">How it works</h2>
        <p className="how-sub">Four steps, and the first three you only do once.</p>
        <div className="stack">
          {STEPS.map((s, i) => (
            <article key={s.title} className={`stack-card ${TONES[i % TONES.length]}`} style={{ '--i': i } as CSSProperties}>
              <div className="stack-top stack-fade">
                <span>Step {i + 1}</span>
                <span>
                  {String(i + 1).padStart(2, '0')} of {String(STEPS.length).padStart(2, '0')}
                </span>
              </div>
              <div className="stack-body">
                <h3 className="stack-title stack-fade">{s.title}</h3>
                <div className="stack-copy">
                  <p className="stack-fade">{s.text}</p>
                  <div className="tags stack-fade">
                    {s.tags.map((t) => (
                      <span className="tag" key={t}>
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
              <span className="stack-glyph" aria-hidden="true">
                {GLYPHS[i % GLYPHS.length]}
              </span>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

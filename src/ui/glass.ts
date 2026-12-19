/**
 * The light on the glass (theme.css) follows the pointer: this only tells the card or button under it where it is.
 * Phones have no pointer; there the light rests at the top left and sweeps across when something is tapped.
 */
export function followLight() {
  if (!matchMedia('(hover: hover)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let frame = 0;
  addEventListener(
    'pointermove',
    (e) => {
      const el = (e.target as Element | null)?.closest?.<HTMLElement>('.card3d, .btn, .hbtn, .who, .pick');
      if (!el || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        // A button on a card is lit, and so is the card around it.
        for (let x: HTMLElement | null = el; x; x = x.parentElement?.closest<HTMLElement>('.card3d, .pick') ?? null) {
          const r = x.getBoundingClientRect();
          x.style.setProperty('--lx', `${e.clientX - r.left}px`);
          x.style.setProperty('--ly', `${e.clientY - r.top}px`);
        }
      });
    },
    { passive: true },
  );
}

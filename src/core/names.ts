/**
 * A two-word name for each device, made from its code ("Amber Falcon", "Rapid Otter"), so devices that run the
 * same browser on the same system still look different. Same code, same name; the user can rename it any time.
 */
const ADJECTIVES = [
  'Amber', 'Brave', 'Bright', 'Calm', 'Clever', 'Coral', 'Cosmic', 'Crimson', 'Daring', 'Dusty', 'Eager', 'Emerald',
  'Fancy', 'Frosty', 'Gentle', 'Golden', 'Happy', 'Hidden', 'Indigo', 'Jolly', 'Lively', 'Lucky', 'Lunar', 'Mellow',
  'Misty', 'Noble', 'Olive', 'Polar', 'Proud', 'Quick', 'Rapid', 'Rosy', 'Royal', 'Rusty', 'Sandy', 'Scarlet',
  'Silver', 'Sleepy', 'Snowy', 'Solar', 'Sunny', 'Swift', 'Teal', 'Tiny', 'Velvet', 'Vivid', 'Wild', 'Witty',
];
const ANIMALS = [
  'Badger', 'Bear', 'Beaver', 'Bison', 'Cheetah', 'Crane', 'Dolphin', 'Eagle', 'Falcon', 'Ferret', 'Finch', 'Fox',
  'Gecko', 'Hawk', 'Hedgehog', 'Heron', 'Ibis', 'Jaguar', 'Koala', 'Lemur', 'Leopard', 'Lion', 'Lynx', 'Marten',
  'Moose', 'Narwhal', 'Ocelot', 'Orca', 'Otter', 'Owl', 'Panda', 'Panther', 'Parrot', 'Pelican', 'Penguin', 'Puffin',
  'Quokka', 'Rabbit', 'Raven', 'Robin', 'Salmon', 'Seal', 'Sparrow', 'Swan', 'Tiger', 'Turtle', 'Walrus', 'Wolf',
];

/** FNV-1a: a small, stable hash, so the same code always gives the same name everywhere. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

export function friendlyName(code: string): string {
  const h = hash(code.toUpperCase());
  return `${ADJECTIVES[h % ADJECTIVES.length]} ${ANIMALS[Math.floor(h / ADJECTIVES.length) % ANIMALS.length]}`;
}

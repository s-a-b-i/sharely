declare const __SITE__: string | undefined;

/**
 * Address of the DropKiwi website, for the extension's QR codes and nearby discovery. A build on Vercel uses that project's
 * own address (vite.config.ts). If the site moves, change it here and in the Android app (DEFAULT_SITE in core/Model.kt).
 */
export const DEFAULT_SITE = typeof __SITE__ === 'string' && __SITE__ ? __SITE__ : 'https://share-ly.netlify.app';

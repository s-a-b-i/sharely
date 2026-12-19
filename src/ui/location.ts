import { useEffect } from 'react';
import type { EngineState } from '../core/types';
import type { Client } from './client';

const read = () =>
  new Promise<GeolocationPosition>((ok, no) => {
    if (navigator.geolocation) navigator.geolocation.getCurrentPosition(ok, no, { timeout: 20_000, maximumAge: 60_000 });
    else no(new Error('no location here'));
  });

/** Turns the map's distances on. The browser asks for permission; resolves to what went wrong, or ''. */
export async function turnOnLocation(client: Client): Promise<string> {
  try {
    const { coords } = await read();
    await client.call('updateSettings', { location: true });
    await client.call('setPlace', { lat: coords.latitude, lon: coords.longitude });
    return '';
  } catch (e) {
    return (e as GeolocationPositionError).code === 1 ? 'The browser did not allow your location. You can change that in its site settings.' : 'This device could not find out where it is.';
  }
}

/** Keeps this device's place up to date while it is turned on and the page is visible. */
export function useLocation(state: EngineState | null, client: Client) {
  const on = !!state?.settings.location;
  useEffect(() => {
    if (!on) return;
    let gone = false;
    const look = async () => {
      if (document.hidden) return;
      const may = await navigator.permissions?.query({ name: 'geolocation' }).catch(() => null);
      // The toolbar popup closes as soon as the browser asks something there, so it only looks if it already may.
      if (may?.state === 'denied' || (may?.state !== 'granted' && /popup/.test(location.pathname))) return;
      const at = await read().catch(() => null);
      if (at && !gone) void client.call('setPlace', { lat: at.coords.latitude, lon: at.coords.longitude });
    };
    const again = () => void look();
    again();
    const id = setInterval(again, 120_000);
    document.addEventListener('visibilitychange', again);
    return () => {
      gone = true;
      clearInterval(id);
      document.removeEventListener('visibilitychange', again);
    };
  }, [on, client]);
}

// Draws the Cloudflare Turnstile widget and reports its one-time token to the parent.
// The token is sent to our API in the X-Turnstile-Token header; the API checks it with Cloudflare.
import { useEffect, useRef } from 'react';
import { TURNSTILE_SITE_KEY } from '../config';

export default function Turnstile({ onToken, resetKey = 0 }) {
  const container = useRef(null);

  useEffect(() => {
    let widgetId;
    let timer;
    let cancelled = false;

    // A FRESH inner box for every draw. Turnstile cannot draw twice into the same
    // element, and React (StrictMode, in development) mounts every component twice.
    const host = document.createElement('div');
    container.current.appendChild(host);

    const draw = () => {
      if (cancelled) return true;          // component already gone: stop waiting
      if (!window.turnstile) return false; // Cloudflare script not loaded yet
      widgetId = window.turnstile.render(host, {
        sitekey: TURNSTILE_SITE_KEY,
        callback: (token) => { if (!cancelled) onToken(token); },
        'expired-callback': () => onToken(''),
        'error-callback': () => onToken(''),
      });
      return true;
    };
    // The Cloudflare script loads asynchronously: wait for it if needed.
    if (!draw()) timer = setInterval(() => { if (draw()) clearInterval(timer); }, 200);

    return () => {
      cancelled = true;
      clearInterval(timer);
      if (widgetId !== undefined && window.turnstile) {
        try { window.turnstile.remove(widgetId); } catch { /* already removed */ }
      }
      host.remove();
    };
    // resetKey changes after a failed submit -> a fresh widget and a fresh token
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  return <div ref={container} className="turnstile" />;
}

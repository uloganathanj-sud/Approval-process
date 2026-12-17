/**
 * Where the app runs.
 * - Web build (Cloud Run): talks to the Express API with fetch.
 * - Apps Script build (`npm run build:gas`): the same React app is served by HtmlService
 *   and every API call goes through google.script.run to Code.gs.
 */
import hoodiePreview from '../assets/gas-previews/hoodie.jpg';
import overshirtPreview from '../assets/gas-previews/overshirt.jpg';
import activewearPreview from '../assets/gas-previews/activewear.jpg';

export const IS_GAS = import.meta.env.VITE_TARGET === 'gas';

interface GasRunner {
  withSuccessHandler(fn: (value: string) => void): GasRunner;
  withFailureHandler(fn: (err: Error) => void): GasRunner;
  api(request: string): void;
}
interface GasGlobal {
  script: {
    run: GasRunner;
    url: { getLocation(cb: (loc: { parameter: Record<string, string> }) => void): void };
    history: { replace(state: object | null, params: Record<string, string>, hash?: string): void };
  };
}
declare const google: GasGlobal;

export interface GasResponse {
  status: number;
  data: unknown;
}

/** Sends one API request to Code.gs `api()`; resolves with the HTTP-like status and JSON body. */
const GAS_TIMEOUT_MS = 90000;

export function gasRequest(method: string, url: string, body?: string): Promise<GasResponse> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url, 'https://app.local');
    const query: Record<string, string> = {};
    parsed.searchParams.forEach((v, k) => { query[k] = v; });
    const req = JSON.stringify({
      method,
      // Keep %2F etc. encoded: Code.gs decodes each path part, so a Style No like OR51/137 works.
      path: parsed.pathname,
      query,
      body: body ? JSON.parse(body) : null,
    });
    // google.script.run can stay silent (script quota, a dropped connection): never leave the page spinning.
    const timer = setTimeout(() => {
      reject(new Error('The server took too long to answer. Please reload the page.'));
    }, GAS_TIMEOUT_MS);
    google.script.run
      .withSuccessHandler((raw) => {
        clearTimeout(timer);
        try {
          resolve(JSON.parse(raw) as GasResponse);
        } catch {
          reject(new Error('Unexpected response from the server.'));
        }
      })
      .withFailureHandler((err) => {
        clearTimeout(timer);
        reject(new Error(err?.message || 'Could not reach the server.'));
      })
      .api(req);
  });
}

/** The ?style= deep link. In Apps Script the page runs in an iframe, so read it from google.script.url. */
export function readStyleParam(cb: (styleId: string | null) => void): void {
  if (IS_GAS) {
    try {
      google.script.url.getLocation((loc) => cb(loc.parameter?.style || null));
    } catch {
      cb(null);
    }
    return;
  }
  cb(new URLSearchParams(window.location.search).get('style'));
}

export function writeStyleParam(styleId: string | null): void {
  if (IS_GAS) {
    try {
      google.script.history.replace(null, styleId ? { style: styleId } : {});
    } catch {
      /* not available in tests */
    }
    return;
  }
  const url = new URL(window.location.href);
  if (styleId) url.searchParams.set('style', styleId);
  else url.searchParams.delete('style');
  window.history.replaceState({}, '', url.toString());
}

/** Preview images are stored as their original paths; the Apps Script build ships small embedded copies. */
const GAS_PREVIEWS: Record<string, string> = {
  '/src/assets/images/techpack_hoodie_cad_1796880318728.jpg': hoodiePreview,
  '/src/assets/images/techpack_overshirt_cad_1796880319024.jpg': overshirtPreview,
  '/src/assets/images/techpack_activewear_cad_1796880320702.jpg': activewearPreview,
};

export function previewSrc(path: string): string {
  return IS_GAS ? GAS_PREVIEWS[path] ?? path : path;
}

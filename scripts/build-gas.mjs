// Builds the Apps Script version: one self-contained page (apps-script/Index.html)
// that Code.gs serves with HtmlService. Run with: npm run build:gas
import { execSync } from 'node:child_process';
import fs from 'node:fs';

execSync('npx vite build --mode gas', { stdio: 'inherit' });

let html = fs.readFileSync('dist-gas/index.html', 'utf8');

/** Cuts the first <tag ...>...</tag> starting with `open` out of the page and returns its text. */
function cut(open, close) {
  const start = html.indexOf(open);
  if (start < 0) throw new Error(`${open} not found in dist-gas/index.html`);
  const bodyStart = html.indexOf('>', start) + 1;
  const end = html.indexOf(close, bodyStart);
  const text = html.slice(bodyStart, end);
  html = html.slice(0, start) + html.slice(end + close.length);
  return text;
}
const js = cut('<script type="module" crossorigin>', '</script>');
const css = cut('<style rel="stylesheet"', '</style>');

// Apps Script's HtmlService rewrites page content when it serves it, which breaks minified
// JavaScript ("Unexpected token"). So the app's JS and CSS travel as base64 (only letters,
// digits, + / =), split into short lines, and the page unpacks them in the browser.
const chunks = (text) => {
  const b64 = Buffer.from(text, 'utf8').toString('base64');
  const parts = [];
  for (let i = 0; i < b64.length; i += 2000) parts.push(`"${b64.slice(i, i + 2000)}"`);
  return `[\n${parts.join(',\n')}\n].join('')`;
};
const loader = `<script>
(function () {
  var css = ${chunks(css)};
  var js = ${chunks(js)};
  function unpack(b64) {
    var bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }
  var style = document.createElement('style');
  style.textContent = unpack(css);
  document.head.appendChild(style);
  window.__bundleLoaded = true;
  var script = document.createElement('script');
  script.textContent = unpack(js);
  document.body.appendChild(script);
})();
</script>`;

// Apps Script shows a blank page when something fails, so the page explains itself:
// a static "Loading" text, any startup error on screen, and a check that the whole file was pasted.
const guard = `<script>
(function () {
  function show(msg) {
    var root = document.getElementById('root');
    if (!root) return;
    root.innerHTML = '<div style="font-family:Arial,sans-serif;max-width:640px;margin:40px auto;padding:20px;border:1px solid #fca5a5;background:#fef2f2;color:#991b1b;border-radius:8px;font-size:14px;line-height:1.5"><b>The portal could not start.</b><br>' +
      String(msg).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }) +
      '<br><br><span style="color:#475569">Send a screenshot of this message to the person who set up the portal.</span></div>';
  }
  window.__portalStarted = false;
  window.addEventListener('error', function (e) { if (!window.__portalStarted) show('Error: ' + (e.message || e) + (e.lineno ? ' (line ' + e.lineno + ')' : '')); });
  window.addEventListener('unhandledrejection', function (e) { if (!window.__portalStarted) show('Error: ' + (e.reason && e.reason.message || e.reason)); });
  setTimeout(function () {
    if (!window.__bundleLoaded) show('Index.html looks incomplete: the end of the file is missing. In Apps Script, open Index.html, select everything (Ctrl+A), paste the whole file again, save, and deploy a new version.');
    else if (!window.__portalStarted) show('The page loaded but the app did not start within 20 seconds. Reload the page; if this stays, send a screenshot.');
  }, 20000);
})();
</script>`;

// Function-form replacements: the inserted text may contain $& style patterns.
html = html.replace('<div id="root"></div>', () =>
  '<div id="root"><div style="font-family:Arial,sans-serif;text-align:center;margin-top:80px;color:#475569;font-size:14px">Loading the Approval Process portal…</div></div>');
html = html.replace('<head>', () => '<head>\n' + guard);
html = html.replace('</body>', () => `${loader}\n<!-- END OF Index.html -->\n</body>`);
if (html.includes('<?')) throw new Error('Page contains "<?" which Apps Script templates would misread.');
fs.writeFileSync('apps-script/Index.html', html);
console.log(`apps-script/Index.html written (${Math.round(html.length / 1024)} KB)`);

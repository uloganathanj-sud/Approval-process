// Puts the page and the app's code into one folder for the Android web view.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
const out = path.resolve(process.argv[2]), at = (p) => new URL(p, import.meta.url).pathname;
const common = { target: 'es2019', charset: 'utf8', logLevel: 'warning' };
await build({
  ...common, entryPoints: [at('main.js')], outfile: path.join(out, 'app.js'), bundle: true, format: 'iife', inject: [at('native.js')],
  define: { fetch: 'nativeFetch', 'AbortSignal.timeout': 'noTimeout', 'process.env.YAHOO_BASE': 'undefined' },
  banner: { js: 'if (!Array.prototype.at) Array.prototype.at = function (i) { return this[i < 0 ? this.length + i : i]; };' },
});
const html = fs.readFileSync(at('../public/index.html'), 'utf8');
const start = html.indexOf('<script>'), end = html.indexOf('</script>', start);
fs.writeFileSync(path.join(out, 'page.src.js'), html.slice(start + 8, end));
await build({ ...common, entryPoints: [path.join(out, 'page.src.js')], outfile: path.join(out, 'page.js') });
fs.rmSync(path.join(out, 'page.src.js'));
fs.writeFileSync(path.join(out, 'index.html'), `${html.slice(0, start)}<script src="app.js"></script><script src="page.js">${html.slice(end)}`);

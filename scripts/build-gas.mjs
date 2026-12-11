// Builds the Apps Script version: one self-contained page (apps-script/Index.html)
// that Code.gs serves with HtmlService. Run with: npm run build:gas
import { execSync } from 'node:child_process';
import fs from 'node:fs';

execSync('npx vite build --mode gas', { stdio: 'inherit' });

let html = fs.readFileSync('dist-gas/index.html', 'utf8');
const start = html.indexOf('<script type="module" crossorigin>');
if (start < 0) throw new Error('Inline script not found in dist-gas/index.html');
const end = html.indexOf('</script>', start) + '</script>'.length;
const code = html.slice(start, end).replace('<script type="module" crossorigin>', '<script>');
html = html.slice(0, start) + html.slice(end);
// A classic script must run after #root exists, so put it at the end of <body>.
html = html.replace('</body>', () => `${code}\n</body>`); // function form: the bundle contains $& patterns
if (html.includes('<?')) throw new Error('Bundle contains "<?" which Apps Script templates would misread.');
fs.writeFileSync('apps-script/Index.html', html);
console.log(`apps-script/Index.html written (${Math.round(html.length / 1024)} KB)`);

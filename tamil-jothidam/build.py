"""Build YUKI-Jathaga-Kanippan.html: index.html with all scripts inlined (one file, works offline)."""
import pathlib
d = pathlib.Path(__file__).parent
s = (d / 'index.html').read_text()
for f in ['astronomy.min.js', 'astro.js', 'palan.js']:
    js = (d / f).read_text().replace('</script', '<\\/script')
    s = s.replace(f'<script src="{f}"></script>', '<script>\n' + js + '\n</script>')
(d / 'YUKI-Jathaga-Kanippan.html').write_text(s)
print('built', len(s))

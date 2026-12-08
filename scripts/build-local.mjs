// Folds a built `dist/` into one self-contained relay.html, so the app can be
// opened from a file:// link with no server and no hosting. Run after `vite build`.
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const dist = 'dist'
const out = 'relay.html'

let html = await readFile(join(dist, 'index.html'), 'utf8')

const read = (href) => readFile(join(dist, href.replace(/^\//, '')), 'utf8')

// <link rel="stylesheet" href="/assets/index-x.css"> -> <style>…</style>
// The replacement is a function on purpose: bundled code is full of `$`, which a
// string replacement would read as `$'` / `$&` and silently splice the page into itself.
for (const match of [...html.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g)]) {
  const css = await read(match[1])
  html = html.replace(match[0], () => `<style>\n${css}\n</style>`)
}

// <script type="module" src="/assets/index-x.js"></script> -> inline module
for (const match of [...html.matchAll(/<script[^>]*src="([^"]+\.js)"[^>]*><\/script>/g)]) {
  const code = await read(match[1])
  if (code.includes('</script>')) throw new Error(`${match[1]} contains a literal </script>`)
  html = html.replace(match[0], () => `<script type="module">\n${code}\n</script>`)
}

// Icons and the web manifest are separate files, and a single-file open cannot
// fetch them; drop the links rather than leave them pointing at nothing.
html = html.replace(/[ \t]*<link[^>]*rel="(?:manifest|icon|apple-touch-icon)"[^>]*>\s*\n?/g, '')

if (/(?:src|href)="\/assets\//.test(html)) {
  throw new Error('an asset is still referenced by path — the single file would be incomplete')
}

await writeFile(out, html)
console.log(`${out}: ${(Buffer.byteLength(html) / 1024).toFixed(0)} kB, self-contained`)

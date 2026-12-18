#!/usr/bin/env node
/**
 * Renders the PWA icons in public/ from the logo in public/favicon.svg, with
 * headless Chrome (no image library to install). Run it after changing the
 * logo: `node scripts/generate-icons.mjs`. Set CHROME to Chrome's path if it
 * is not in the usual place.
 *
 * - icon-192.png, icon-512.png: the rounded logo on a transparent background
 * - icon-maskable-512.png: full-bleed background, logo inside the safe zone,
 *   so Android can crop it to a circle or squircle
 * - apple-touch-icon.png: 180 px, full-bleed (iOS rounds the corners itself)
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const chrome =
  process.env.CHROME ??
  [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].find(existsSync)
if (!chrome) throw new Error('Chrome not found: set CHROME to its path')

const gradient =
  '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8b5cf6"/><stop offset="1" stop-color="#0ea5e9"/></linearGradient></defs>'
const bars =
  '<path d="M6 16h2.5M11 11v10M16 7.5v17M21 12v8M25.5 14.5v3" stroke="#fff" stroke-width="3" stroke-linecap="round"/>'

/** The favicon: rounded square, bars filling it. */
const rounded = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${gradient}<rect width="32" height="32" rx="8" fill="url(#g)"/>${bars}</svg>`

/** Full-bleed square, bars scaled into the central 60% (the maskable safe zone is 80%). */
const fullBleed = (scale) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${gradient}<rect width="32" height="32" fill="url(#g)"/><g transform="translate(16 16) scale(${scale}) translate(-16 -16)">${bars}</g></svg>`

const icons = [
  { file: 'icon-192.png', size: 192, svg: rounded },
  { file: 'icon-512.png', size: 512, svg: rounded },
  { file: 'icon-maskable-512.png', size: 512, svg: fullBleed(0.6) },
  { file: 'apple-touch-icon.png', size: 180, svg: fullBleed(0.75) },
]

const dir = mkdtempSync(join(tmpdir(), 'icons-'))
try {
  for (const { file, size, svg } of icons) {
    const html = join(dir, 'icon.html')
    writeFileSync(
      html,
      `<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
    )
    execFileSync(
      chrome,
      [
        '--headless=new',
        '--disable-gpu',
        '--hide-scrollbars',
        '--default-background-color=00000000',
        `--window-size=${size},${size}`,
        `--screenshot=${join(process.cwd(), 'public', file)}`,
        `file://${html}`,
      ],
      { stdio: 'ignore' },
    )
    console.log(`public/${file} (${size}×${size})`)
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
}

/**
 * Generate the app icon set from public/window_monitor.png.
 *
 * The source is a square logo on a solid white background. We trim the white
 * border, force a square, then round the corners with a transparent mask so the
 * icon sits cleanly on the taskbar (no white box). Multiple PNG sizes are packed
 * into build/icon.ico for electron-builder, and build/icon.png (512px) is kept
 * for the runtime BrowserWindow icon.
 *
 * Run: node scripts/make-icon.cjs
 */
const fs = require('fs')
const path = require('path')
const sharp = require('sharp')

const ROOT = path.resolve(__dirname, '..')
const SRC = path.join(ROOT, 'public', 'window_monitor.png')
const BUILD = path.join(ROOT, 'build')

/** Corner radius as a fraction of icon size (standard app-icon squircle). */
const RADIUS_RATIO = 0.22
const SIZES = [16, 24, 32, 48, 64, 128, 256, 512]

/** Round the corners of a square PNG buffer by masking with a rounded rect. */
async function round(buf, size) {
  const r = Math.round(size * RADIUS_RATIO)
  const mask = Buffer.from(
    `<svg width="${size}" height="${size}"><rect x="0" y="0" width="${size}" height="${size}" rx="${r}" ry="${r}"/></svg>`
  )
  return sharp(buf)
    .resize(size, size, { fit: 'cover', position: 'centre' })
    .composite([{ input: mask, blend: 'dest-in' }])
    .png()
    .toBuffer()
}

async function main() {
  fs.mkdirSync(BUILD, { recursive: true })

  // Trim the white border (matches the top-left pixel colour within threshold),
  // then normalise to a centred square on a transparent canvas.
  const trimmed = await sharp(SRC).ensureAlpha().trim({ threshold: 12 }).toBuffer()
  const meta = await sharp(trimmed).metadata()
  const side = Math.max(meta.width || 0, meta.height || 0)
  const square = await sharp(trimmed)
    .resize(side, side, {
      fit: 'contain',
      position: 'centre',
      background: { r: 0, g: 0, b: 0, alpha: 0 }
    })
    .toBuffer()

  const buffers = {}
  for (const s of SIZES) {
    buffers[s] = await round(square, s)
  }

  fs.writeFileSync(path.join(BUILD, 'icon.png'), buffers[512])
  const pngToIco = (await import('png-to-ico')).default
  const ico = await pngToIco([16, 24, 32, 48, 64, 128, 256].map((s) => buffers[s]))
  fs.writeFileSync(path.join(BUILD, 'icon.ico'), ico)

  console.log('Wrote build/icon.ico and build/icon.png (sizes:', SIZES.join(', '), ')')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { gunzipSync, inflateSync } from 'node:zlib'
import { collect, defaultPrefs, format } from '../app/core.js'
import { OCR_ASSETS } from '../ocr/assets.js'
import { dispose, recognize } from '../ocr/index.js'
import { locate } from '../ocr/layout.js'
import { read } from '../ocr/reader.js'
import TesseractCore from '../ocr/vendor/tesseract-core-simd-lstm.js'

const file = path => readFile(new URL('../' + path, import.meta.url))

// Both original demo illustrations use opaque 8-bit indexed PNG with filter 0.
// This deliberately narrow fixture reader needs no image or font dependencies.
async function demo(name) {
  const png = await file('app/art/' + name + '.png')
  const w = png.readUInt32BE(16), h = png.readUInt32BE(20)
  assert.deepEqual([...png.subarray(24, 29)], [8, 3, 0, 0, 0])
  let palette
  const parts = []
  for (let i = 8; i + 12 <= png.length;) {
    const n = png.readUInt32BE(i)
    const type = png.toString('ascii', i + 4, i + 8)
    const chunk = png.subarray(i + 8, i + 8 + n)
    if (type === 'PLTE') palette = chunk
    if (type === 'IDAT') parts.push(chunk)
    i += n + 12
  }
  const raw = inflateSync(Buffer.concat(parts))
  assert.equal(raw.length, (w + 1) * h)
  const rgba = new Uint8ClampedArray(w * h * 4)
  for (let y = 0, i = 0, p = 0; y < h; y++) {
    assert.equal(raw[i++], 0)
    for (let x = 0; x < w; x++) {
      const k = raw[i++] * 3
      rgba[p++] = palette[k]
      rgba[p++] = palette[k + 1]
      rgba[p++] = palette[k + 2]
      rgba[p++] = 255
    }
  }
  const view = { x: 0, y: 0, width: w, height: h }
  return { w, h, width: w, height: h, rgba, view, focus: view }
}

async function unpack(path) {
  const payload = gunzipSync(await file('ocr/vendor/' + path + '.gz'))
  const digest = createHash('sha256').update(payload).digest('hex')
  const notices = await file('ocr/vendor/NOTICE.txt')
  assert.ok(notices.includes(digest), 'Unexpected payload for ' + path)
  return payload
}

async function engine() {
  const wasmBinary = await unpack('tesseract-core-simd-lstm.wasm')
  const english = await unpack('eng.traineddata')
  // The upstream Node entry expects CommonJS bindings, even when the actual
  // WASM bytes are provided. Restrict that bridge to factory initialization.
  const previous = { require: globalThis.require, __dirname: globalThis.__dirname }
  globalThis.require = createRequire(import.meta.url)
  globalThis.__dirname = fileURLToPath(new URL('../ocr/vendor/', import.meta.url))
  let core
  try {
    core = await TesseractCore({ wasmBinary })
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key]
      else globalThis[key] = value
    }
  }
  core.FS.writeFile('/eng.traineddata', english)
  const api = new core.TessBaseAPI()
  assert.equal(api.Init(null, 'eng', 1), 0)
  core.FS.unlink('/eng.traineddata')
  api.SetVariable('tessedit_do_invert', '0')
  return { core, api }
}

test('OCR assets are local and a blank screenshot has no candidate rows', async () => {
  for (const path of OCR_ASSETS) {
    assert.match(path, /^\.\/ocr\/[\w./-]+$/)
    assert.ok((await file(path)).length > 0)
  }
  assert.deepEqual(locate({ w: 500, h: 300, rgba: new Uint8Array(500 * 300 * 4) }).rows, [])
})

test('list numbers and bullets stay outside the word box in a two-tone list', () => {
  const w = 320, h = 300
  const rgba = new Uint8Array(w * h * 4).fill(255)
  function rect(x, y, width, height, level = 0) {
    for (let j = y; j < y + height; j++) {
      for (let i = x; i < x + width; i++) {
        const k = (j * w + i) * 4
        rgba.fill(level, k, k + 3)
      }
    }
  }
  for (const y of [20, 80, 140, 200, 260]) {
    const start = y === 140 ? 101 : 78
    for (let x = start; x < 140; x += 16) {
      rect(x, y, 4, 20)
      rect(x, y, 12, 4)
      rect(x, y + 8, 10, 4)
    }
  }
  // Faint two-digit prefixes with a period and a closing bracket.
  for (const y of [80, 260]) {
    rect(28, y, 4, 20, 120)
    rect(38, y, 14, 20, 120)
    rect(42, y + 4, 6, 12, 255)
  }
  rect(58, 96, 4, 4, 120)
  rect(55, 260, 7, 3, 120)
  rect(59, 263, 3, 14, 120)
  rect(55, 277, 7, 3, 120)
  // A faint hollow first letter stays in the phrase.
  rect(78, 145, 14, 14, 120)
  rect(82, 149, 6, 6, 255)
  // A similarly sized solid bullet is outside the phrase.
  for (let y = -6; y <= 6; y++) {
    for (let x = -6; x <= 6; x++) {
      if (x * x + y * y <= 39) rect(62 + x, 210 + y, 1, 1, 120)
    }
  }
  const { rows } = locate({ w, h, rgba })
  assert.deepEqual(rows.map(row => [row.x, row.y]), [20, 80, 140, 200, 260].map(y => [78, y]))
})

test('invalid or cancelled requests stop before a worker starts', async () => {
  const blob = new Blob(['test'])
  await assert.rejects(recognize(new Blob()), { name: 'EncodingError' })
  await assert.rejects(recognize(blob, { signal: AbortSignal.abort() }), { name: 'AbortError' })
  await assert.rejects(recognize(blob, {
    region: { x: 0, y: 0, width: 0, height: 42 }
  }), { name: 'IndexSizeError' })
})

test('the queue isolates cancellation, ignores stale results and recovers after disposal', async t => {
  const previous = globalThis.Worker
  const workers = []
  globalThis.Worker = class {
    messages = []
    constructor() { workers.push(this) }
    postMessage(message) { this.messages.push(message) }
    terminate() { this.stopped = true }
  }
  t.after(() => {
    dispose()
    if (previous === undefined) delete globalThis.Worker
    else globalThis.Worker = previous
  })

  const image = new Blob(['queue fixture'])
  const a = new AbortController(), b = new AbortController()
  const first = recognize(image, { signal: a.signal })
  const second = recognize(image, { signal: b.signal })
  const third = recognize(image, { thumbnail: true })
  assert.equal(workers[0].messages.length, 1)
  b.abort()
  await assert.rejects(second, { name: 'AbortError' })
  assert.ok(!workers[0].stopped)
  a.abort()
  await assert.rejects(first, { name: 'AbortError' })
  assert.ok(workers[0].stopped)
  assert.equal(workers[1].messages[0].options.thumbnail, true)

  workers[0].onmessage({ data: { result: { stale: true } } })
  const result = { width: 100, height: 200, rows: [], thumbnail: null }
  workers[1].onmessage({ data: { result } })
  assert.deepEqual(await third, result)
  const active = recognize(image), queued = recognize(image)
  dispose()
  await Promise.all([active, queued].map(p => assert.rejects(p, { name: 'AbortError' })))
  assert.ok(workers[1].stopped)

  const fresh = recognize(image)
  workers[2].onmessage({ data: { result } })
  assert.deepEqual(await fresh, result)
})

test('bundled model reads both demo screenshots and keeps the first occurrence', async t => {
  const ocr = await engine()
  t.after(() => ocr.api.End())
  const pages = []
  for (const [name, expected] of [
    ['dawn', ['sunlight', 'glimpse', 'gather', 'an array of', 'breeze', 'meadow']],
    ['dusk', ['meadow', 'look up', 'horizon', 'reflection', 'take a break', 'starlight']]
  ]) {
    const frame = await demo(name)
    const rows = read(ocr, locate(frame), frame.view, () => {})
    assert.deepEqual(rows.map(row => row.text), expected)
    for (const { box, confidence } of rows) {
      assert.ok(confidence >= 0 && confidence <= 1)
      assert.ok(box.x >= 0 && box.x + box.width <= frame.w)
      assert.ok(box.y >= 0 && box.y + box.height <= frame.h)
    }
    const selected = locate({ ...frame, focus: rows[3].box }, 'line')
    const reread = read(ocr, selected, frame.view, () => {})
    assert.deepEqual(reread.map(row => row.text), [expected[3]])
    pages.push({ rows })
  }
  const { entries, hidden } = collect(pages, defaultPrefs)
  assert.equal(hidden.length, 1)
  assert.equal(entries.length, 11)
  assert.match(format(entries, defaultPrefs, '今日{n}词：'), /^今日11词：\n\n1\. sunlight[\s\S]*\n11\. starlight$/u)
})

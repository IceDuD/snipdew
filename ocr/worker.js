import { pixels } from './pixels.js';
import { locate } from './layout.js';
import { read } from './reader.js';
import TesseractCore from './vendor/tesseract-core-simd-lstm.js';

let engine;
function progress(value) {
  self.postMessage({ progress: value });
}

async function resource(name, expected, notify) {
  const url = new URL('./vendor/' + name, import.meta.url);
  let blob;
  try {
    const response = await fetch(url, { mode: 'same-origin' });
    if (!response.ok) throw new Error(String(response.status));
    const reader = response.body?.getReader();
    if (reader) {
      const chunks = [];
      let total = 0;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > expected) throw new DOMException('Oversize OCR asset', 'DataError');
        chunks.push(value);
        notify(total);
      }
      blob = new Blob(chunks);
    } else {
      blob = await response.blob();
    }
  } catch (error) {
    if (error?.name === 'DataError') throw error;
    throw new DOMException('OCR resources unavailable', 'NetworkError');
  }
  // An HTTP server may already have unwrapped gzip via Content-Encoding.
  const bytes = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  const gzip = bytes[0] === 31 && bytes[1] === 139;
  if (gzip && typeof DecompressionStream === 'undefined') {
    throw new DOMException('Gzip decompression unavailable', 'NotSupportedError');
  }
  let buffer;
  try {
    buffer = gzip
      ? await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
      : await blob.arrayBuffer();
  } catch {
    throw new DOMException('Damaged OCR asset', 'DataError');
  }
  if (buffer.byteLength !== expected) throw new DOMException('Incomplete OCR asset', 'DataError');
  return new Uint8Array(buffer);
}

async function load() {
  let last = .21;
  const received = [0, 0];
  const track = (index, packedSize) => (count) => {
    received[index] = Math.min(1, count / packedSize);
    const value = .21 + .1 * received[0] + .2 * received[1];
    if (value - last >= .01) progress(last = value);
  };
  const [wasmBinary, english] = await Promise.all([
    resource('tesseract-core-simd-lstm.wasm.gz', 2871377, track(0, 1010021)),
    resource('eng.traineddata.gz', 4113088, track(1, 1916822))
  ]);
  progress(.53);
  if (typeof WebAssembly === 'undefined' || !WebAssembly.validate(wasmBinary)) {
    throw new DOMException('WebAssembly SIMD unavailable', 'NotSupportedError');
  }
  const core = await TesseractCore({ wasmBinary });
  core.FS.writeFile('/eng.traineddata', english);
  const api = new core.TessBaseAPI();
  if (api.Init(null, 'eng', 1) !== 0) throw new Error('OCR initialization failed');
  core.FS.unlink('/eng.traineddata');
  api.SetVariable('tessedit_do_invert', '0');
  return { core, api };
}

async function decode(file, options) {
  if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') {
    return null;
  }
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
    return await pixels(bitmap, bitmap.width, bitmap.height, new OffscreenCanvas(1, 1), options);
  } catch (error) {
    if (error?.name === 'IndexSizeError') throw error;
    return null;
  } finally {
    bitmap?.close();
  }
}

self.onmessage = async ({ data }) => {
  try {
    if (data.file) progress(.03);
    const frame = data.frame ?? await decode(data.file, data.options);
    if (!frame) {
      self.postMessage({ decode: true });
      return;
    }
    const { width, height } = frame;
    progress(engine ? .18 : .09);
    const page = locate(frame, data.options.mode);
    frame.rgba = null;
    const initial = engine ? .36 : .68;
    let rows = [];
    if (page.rows.length) {
      if (!engine) {
        progress(.21);
        engine = await load();
      }
      progress(initial);
      rows = read(engine, page, frame.view, (fraction) => {
        progress(initial + fraction * (.98 - initial));
      });
    }
    progress(1);
    const result = { rows, width, height };
    if (data.options.thumbnail) result.thumbnail = frame.thumbnail;
    self.postMessage({ result });
  } catch (error) {
    self.postMessage({ error: {
      name: error?.name || 'Error', message: error?.message || 'OCR failed'
    } });
  }
};

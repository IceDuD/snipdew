// An idle worker can be reused across a batch without keeping its WASM heap
// resident for the rest of a long editing session.
const IDLE_MS = 90_000;
const STALL_MS = 120_000;
const queue = [];
let worker, active, idleTimer, stallTimer;
let decoderRetries = 0;

function stopWorker() {
  clearTimeout(idleTimer);
  clearTimeout(stallTimer);
  worker?.terminate();
  worker = null;
}

function abortError() {
  return new DOMException('Recognition cancelled', 'AbortError');
}

function rejectQueued(job) {
  job.signal?.removeEventListener('abort', job.cancel);
  job.reject(abortError());
}

function finish(job, result, error) {
  if (job !== active) return;
  clearTimeout(stallTimer);
  job.signal?.removeEventListener('abort', job.cancel);
  job.release?.();
  active = null;
  if (error) {
    stopWorker();
    job.reject(error);
  } else {
    idleTimer = setTimeout(stopWorker, IDLE_MS);
    job.resolve(result);
  }
  queueMicrotask(next);
}

function watch(job) {
  clearTimeout(stallTimer);
  stallTimer = setTimeout(() => {
    finish(job, null, new DOMException('OCR timed out', 'TimeoutError'));
  }, STALL_MS);
}

// Fallback for WebKit builds without worker-side bitmap decoding.
async function decodeInDocument(job) {
  // This dependency is normally loaded only inside the worker. Do not
  // persist a failed module import across retries in the same document.
  const suffix = decoderRetries ? '?retry=' + decoderRetries : '';
  const { pixels } = await import('./pixels.js' + suffix).catch(() => {
    decoderRetries++;
    throw new DOMException('Image decoder unavailable', 'NetworkError');
  });
  if (active !== job) return;
  const img = new Image();
  const url = URL.createObjectURL(job.file);
  job.release = () => {
    img.removeAttribute('src');
    URL.revokeObjectURL(url);
    job.release = null;
  };
  try {
    img.src = url;
    await img.decode();
    if (active !== job) return;
    const frame = await pixels(img, img.naturalWidth, img.naturalHeight,
      document.createElement('canvas'), job.options);
    if (active !== job) return;
    worker.postMessage({ frame, options: job.options }, [frame.rgba.buffer]);
  } finally {
    job.release?.();
  }
}

function next() {
  if (active || !queue.length) return;
  const job = active = queue.shift();
  clearTimeout(idleTimer);
  watch(job);
  try {
    worker ??= new Worker(new URL('./worker.js', import.meta.url), {
      type: 'module', name: 'Snipdew OCR'
    });
    worker.onerror = (event) => {
      event.preventDefault();
      finish(job, null, new DOMException('OCR worker unavailable', 'NetworkError'));
    };
    worker.onmessageerror = () => finish(job, null, new Error('OCR response unavailable'));
    worker.onmessage = ({ data }) => {
      if (active !== job) return;
      watch(job);
      if (data.decode) {
        decodeInDocument(job).catch((error) => {
          finish(job, null, error?.name === 'IndexSizeError' || error?.name === 'NetworkError'
            ? error : new DOMException('Unreadable image', 'EncodingError'));
        });
      } else if (data.error) {
        finish(job, null, new DOMException(data.error.message, data.error.name));
      } else if (data.result) {
        finish(job, data.result);
      } else if (typeof data.progress === 'number') {
        try {
          job.onProgress?.(data.progress);
        } catch (error) {
          finish(job, null, error);
        }
      }
    };
    worker.postMessage({ file: job.file, options: job.options });
  } catch (error) {
    finish(job, null, error);
  }
}

/**
 * Recognize one local screenshot. Work is serialized to bound memory even
 * when the caller submits multiple files at once. Boxes use source pixels.
 * @param {Blob} file
 * In column mode every visible line in the selection is considered. In line
 * mode the nearest single line is read with additional sampling passes.
 * @param {{signal?: AbortSignal, onProgress?: (value:number) => void,
 *   thumbnail?: boolean, mode?: 'auto'|'line'|'column',
 *   region?: {x:number,y:number,width:number,height:number}}} options
 * @returns {Promise<{width:number, height:number, thumbnail?:Blob|null,
 *   rows:Array<{text:string,confidence:number,box:{x:number,y:number,width:number,height:number}}>}>}
 */
export function recognize(file, {
  signal, onProgress, thumbnail = false, region, mode = region ? 'column' : 'auto'
} = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    if (!(file instanceof Blob) || !file.size || file.type === 'image/svg+xml') {
      return reject(new DOMException('A raster image is required', 'EncodingError'));
    }
    if (!['auto', 'line', 'column'].includes(mode)) {
      return reject(new TypeError('Unknown OCR mode'));
    }
    const options = { mode, thumbnail: !!thumbnail };
    if (region) {
      const { x, y, width, height } = region;
      if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) {
        return reject(new DOMException('Invalid OCR selection', 'IndexSizeError'));
      }
      options.region = { x, y, width, height };
    }
    const job = { file, signal, onProgress, options, resolve, reject };
    job.cancel = () => {
      if (active === job) finish(job, null, abortError());
      else {
        const index = queue.indexOf(job);
        if (index !== -1) rejectQueued(queue.splice(index, 1)[0]);
      }
    };
    signal?.addEventListener('abort', job.cancel, { once: true });
    queue.push(job);
    next();
  });
}

/** Cancel all pending work and release the OCR worker and its memory. */
export function dispose() {
  for (const job of queue.splice(0)) rejectQueued(job);
  if (active) finish(active, null, abortError());
  else stopWorker();
}

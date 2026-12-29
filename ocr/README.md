# Local screenshot recognition

Snipdew reads one English vocabulary column from a raster screenshot. It works best with crisp, left-aligned rows on a relatively plain background. Use the original screenshot when available. Heavy messaging-app compression, clipped words, very small type, textured photos and overlapping translations can all change the result.

## Browser API

```js
import { recognize, dispose } from './ocr/index.js';

const controller = new AbortController();
const page = await recognize(file, {
  signal: controller.signal,
  thumbnail: true,
  onProgress: value => console.log(Math.round(100 * value))
});

if (page.rows.length) {
  const first = page.rows[0];
  const reread = await recognize(file, { mode: 'line', region: first.box });
  console.log(first.text, reread.rows[0]?.text);
}

dispose();
```

The input is a local `File` or `Blob`. PNG and JPEG are good defaults. Other formats depend on the browser's image decoders. Use a secure web origin or localhost for development.

| Option | Behavior |
| --- | --- |
| `mode: 'auto'` | Finds the strongest repeated column and filters status bars, navigation and right-hand review labels. Default for a whole image. |
| `mode: 'column'` | Reads each visible row in the selection, including uneven indents. Default when a region is supplied. |
| `mode: 'line'` | Rereads the line nearest the vertical center of the selection at several scales. Returns at most one row. |
| `region` | A rectangle `{x,y,width,height}` in the displayed image's original pixels after EXIF orientation. The top-left corner is the origin. |
| `thumbnail: true` | Also returns a preview of the whole image as a `Blob` limited to 144 × 168 pixels, or `null` if preview encoding fails. |
| `signal` | An `AbortSignal` cancels the individual request, even during recognition. |
| `onProgress` | Receives numbers from 0 to 1 for the current image. |

The result contains full-image `width`, `height` and top-to-bottom `rows`. Every row has `text`, a `box` in the same original coordinates as `region` and `confidence` between 0 and 1. Empty results use `rows: []`. A selection never offsets returned boxes to a new origin.

Confidence guides review. It combines OCR confidence with conservative limits for visually ambiguous or poorly resolved characters. It is not a calibrated probability. Check names, single letters, punctuation and faint text against the image. Repeated words stay in the output so the caller can decide how to merge pages.

## Processing and memory

1. Decode the image once in a module worker where supported. If worker decoding is unavailable, load the fallback decoder on demand, use a temporary image and canvas in the document and transfer the pixels to the worker. The analysis canvas targets at most five megapixels and 8,192 pixels on either side. Original decoding still depends on available device memory.
2. Estimate background brightness in small tiles, group contrasting pixels into lines and score aligned columns. Automatic mode favors a main word on the left with a separate review label on the right. It checks for solid bullets and punctuation after faint numbered labels so that a dim first word can stay in a phrase. A manual crop can isolate a different column.
3. Place up to 20 detected rows at a time on a compact grayscale page. Run the bundled English LSTM model and map its word positions back to the original image. Retry uncertain lines separately. An empty page can skip loading the model.
4. Process incoming requests in submission order. One worker handles the batch and shuts down after 90 seconds of inactivity. `dispose()` cancels all pending work and releases the worker immediately. A subsequent request can create a new worker.

The OCR module sends no image or text to a server and writes no image to persistent storage. Its only explicit fetches retrieve two same-origin static files. The app may cache the code and model for offline use. The caller owns any object URLs created for returned thumbnails.

## Hosting and diagnostics

Serve the JavaScript files as ES modules. The worker and its imports resolve relative to this directory, including under a GitHub Pages project path. A restrictive content security policy must allow same-origin workers and resource requests, WebAssembly compilation and local `blob:` image URLs for the fallback decoder.

The runtime uses WebAssembly SIMD and `DecompressionStream('gzip')` for packed assets. Both raw gzip responses and responses already decoded by the browser through HTTP `Content-Encoding` are supported. Safari users should use a current release with [WebKit compression streams](https://webkit.org/blog/13966/webkit-features-in-safari-16-4/).

| Error | What to check |
| --- | --- |
| `AbortError` | The caller cancelled the request or disposed of the queue. |
| `EncodingError` | Check that the image is readable and the device has space to decode it. |
| `IndexSizeError` | Choose a positive rectangle that intersects the image. |
| `NetworkError` | Check the worker, site permissions and offline asset availability. |
| `DataError` | Check for incomplete or incorrectly served assets. |
| `NotSupportedError` | Check WebAssembly SIMD and gzip decompression in the browser. |
| `TimeoutError` | A job went 120 seconds without a worker response. Retry with a smaller crop. |

From the repository root, `node --test test/ocr.test.mjs` runs the bundled model on the two illustrated demo pages, checks the packaged resources and exercises validation without downloading dependencies. Refresh the app's offline manifest with `node scripts/cache.mjs` after changing runtime files.

[Vendor notices](./vendor/NOTICE.txt) record upstream versions, licenses and SHA-256 hashes of the original files. The two binaries are gzip-packed with Zopfli using 24 iterations. Their unpacked bytes match the originals. If replacing a model or runtime, update the byte counts in `worker.js`, the manifest in `assets.js`, the notices and the smoke tests together.

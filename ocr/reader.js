import { clamp, median } from './layout.js';

// At small sizes, enlarge only clear word gaps to avoid fusing phrases.
function wordGaps({ ink, w }, { x, y, width, height, peak }, scale) {
  const gaps = [];
  if (height > 11) return gaps;
  let last = -1;
  for (let u = 0; u < width; u++) {
    let top = 0;
    for (let j = y; j < y + height; j++) top = Math.max(top, ink[j * w + x + u]);
    if (top < peak * .32) continue;
    const gap = u - last - 1;
    if (last >= 0 && gap >= Math.max(3, height * .30) && gap < height * .60) {
      gaps.push(Math.round((u - gap / 2) * scale));
    }
    last = u;
  }
  return gaps;
}

function drawLine(input, row, sheet, offsetY, scale, threshold, gaps) {
  const { ink, w, h } = input;
  const { x, y, width, height, peak } = row;
  const lines = Math.round(height * scale), columns = Math.round(width * scale);
  const left = 22, top = Math.round(offsetY - lines / 2);
  // Bilinear sampling keeps stems intact in compressed, low-resolution shots.
  for (let v = -2; v < lines + 2; v++) {
    const iy = y + ((v + .5) / scale) - .5;
    if (iy < 0 || iy >= h) continue;
    const iy0 = Math.floor(iy), iy1 = Math.min(iy0 + 1, h - 1), fy = iy - iy0;
    let index = (top + v) * sheet.width + left - 2;
    let gap = 0;
    for (let u = -2; u < columns + 2; u++, index++) {
      if (gaps[gap] === u) {
        index += Math.ceil(lines * .16);
        gap++;
      }
      const ix = x + ((u + .5) / scale) - .5;
      if (ix < 0 || ix >= w) continue;
      const ix0 = Math.floor(ix), ix1 = Math.min(ix0 + 1, w - 1), fx = ix - ix0;
      const upper = ink[iy0 * w + ix0] * (1 - fx) + ink[iy0 * w + ix1] * fx;
      const lower = ink[iy1 * w + ix0] * (1 - fx) + ink[iy1 * w + ix1] * fx;
      const level = ((1 - fy) * upper + fy * lower) / peak;
      sheet.data[index] = threshold === 'dark' ? clamp(265 - level * 367, 0, 255)
        : threshold ? (level < threshold ? 255 : 0) : clamp(292 - level * 318, 0, 255);
    }
  }
}

// Repack only the word regions into a compact, regular page. Mapping text
// back by vertical position preserves input order even if OCR skips a line.
function compose(input, rows, target = 27, threshold = 0) {
  let scale = clamp(target / median(rows.map(r => r.height)), .32, 6);
  if (scale >= .84 && scale <= 1.16) scale = 1;
  const maxWidth = Math.max(...rows.map(row => row.width));
  const maxHeight = Math.max(...rows.map(row => row.height));
  scale = Math.min(scale, 2200 / maxWidth, 76 / maxHeight);
  const pitch = Math.ceil(maxHeight * scale) + 26;
  const gaps = rows.map(row => wordGaps(input, row, scale));
  const width = 44 + Math.max(...rows.map((row, i) =>
    Math.ceil(row.width * scale) + gaps[i].length * Math.ceil(Math.round(row.height * scale) * .16)));
  const height = rows.length * pitch;
  const sheet = { pitch, width, height, data: new Uint8Array(width * height).fill(255) };
  rows.forEach((row, i) => drawLine(input, row, sheet, pitch * (i + .5), scale, threshold, gaps[i]));
  return sheet;
}

function sanitize(raw) {
  return raw
    .normalize('NFKC')
    .replace(/([a-z]\.?)\s*([’‘ʼ'])\s+(?=(?:s|d|ve|ll|re|t|m)\b)/gi, '$1$2')
    .replace(/([a-zA-Z][’'])\s+[Il]{2}\b/g, '$1ll')
    .replace(/[‐‑–—]/g, '-')
    .replace(/^\s*(?:[•·▪◦]|[\[(]?\d+[.)\]]|\d+\s)\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function interpret(tsv, pitch, count) {
  const lines = Array.from({ length: count }, () => []);
  for (const line of tsv.split('\n')) {
    if (!line.startsWith('5\t')) continue;
    const parts = line.split('\t');
    const y = Number(parts[7]) + Number(parts[9]) / 2;
    const row = lines[Math.floor(y / pitch)];
    const text = parts[11]?.trim();
    if (text && row) {
      row.push({ text, x: Number(parts[6]), confidence: clamp(Number(parts[10]) / 100 || 0, 0, 1) });
    }
  }
  return lines.map(words => {
    words.sort((a, b) => a.x - b.x);
    const text = sanitize(words.map(w => w.text).join(' '));
    const confidence = words.length ? words.reduce((sum, w) => sum + w.confidence, 0) / words.length : 0;
    const valid = /[A-Za-z]/.test(text) && /^[a-zA-Z0-9À-ÿ .,'’‘ʼ&()/?!+\-]+$/.test(text);
    return { text, confidence, valid };
  });
}

function scan(engine, input, rows, options = {}) {
  const { core, api } = engine;
  const { data, width, height, pitch } = compose(input, rows, options.target, options.threshold);
  const ptr = core._malloc(data.length);
  if (!ptr) throw new Error('OCR memory exhausted');
  try {
    core.HEAPU8.set(data, ptr);
    api.SetPageSegMode(options.mode ?? (rows.length === 1 ? 7 : 6));
    api.SetImage(ptr, width, height, 1, width);
    api.SetSourceResolution(180);
    if (api.Recognize(null) !== 0) throw new Error('OCR recognition failed');
    return interpret(api.GetTSVText(0), pitch, rows.length);
  } finally {
    api.Clear();
    core._free(ptr);
  }
}

function choose(readings) {
  const valid = readings.filter(result => result.valid);
  if (!valid.length) return null;
  const rank = result => result.confidence + .14 * valid.filter(r => r.text === result.text).length;
  return valid.sort((a, b) => rank(b) - rank(a))[0];
}

// For isolated marks, the pixels distinguish a raised curly apostrophe
// from a vertical tick and a baseline period from a missing character.
function refineMarks({ ink, w }, { x, y, width, height, peak }, text) {
  const tick = (text.match(/'/g) || []).length === 1;
  const abbreviation = /^[a-z.]{1,8}$/i.test(text);
  if ((!tick && !abbreviation) || height < 12) return text;
  const marks = [];
  for (let j = x; j < x + width; j++) {
    let top = height, bottom = 0;
    for (let v = 0; v < height; v++) {
      if (ink[(y + v) * w + j] < peak * .4) continue;
      top = Math.min(v, top);
      bottom = v + 1;
    }
    if (!bottom || (tick && bottom > .56 * height)) continue;
    const prev = marks[marks.length - 1];
    if (prev && prev.end === j) {
      prev.end++;
      prev.top = Math.min(prev.top, top);
      prev.bottom = Math.max(prev.bottom, bottom);
    } else marks.push({ start: j, end: j + 1, top, bottom });
  }
  if (tick) {
    for (const raised of marks) {
      const size = raised.bottom - raised.top;
      if (size < 5 || raised.top >= .3 * height || raised.end - raised.start > size ||
          raised.start === x || raised.end === x + width) continue;
      // Sloped shoulders and crossbars stay attached to a letter.
      let attached = false;
      for (let j = raised.top; j < raised.bottom; j++) {
        const base = (y + j) * w;
        const touches = i => Math.min(ink[base + i - 1], ink[base + i]) >= .4 * peak;
        if (touches(raised.start) || touches(raised.end)) attached = true;
      }
      if (attached) continue;
      const mass = (first) => {
        let sum = 0, count = 0;
        const lines = Math.ceil(size * .3);
        const begin = y + (first ? raised.top : raised.bottom - lines);
        for (let row = begin; row < begin + lines; row++) {
          for (let j = raised.start; j < raised.end; j++) {
            const weight = Math.max(0, ink[row * w + j] / peak - .15);
            count += weight;
            sum += (j - raised.start) * weight;
          }
        }
        return count ? sum / count : 0;
      };
      if (mass(true) - mass(false) > .08 * size) return text.replace("'", '’');
    }
  }
  if (abbreviation && marks.length > text.length) {
    const letters = text.replace(/\./g, '');
    let i = 0, rebuilt = '';
    for (const mark of marks) {
      const dx = mark.end - mark.start, dy = mark.bottom - mark.top;
      const dot = mark.top >= .56 * height && mark.bottom >= .75 * height &&
        dx >= 2 && dy >= 2 && dx < .34 * height && dy < .34 * height &&
        dx >= .6 * dy && dy >= .6 * dx;
      if (dot && i > 0) rebuilt += '.';
      else if (dy > height * .43 && i < letters.length) rebuilt += letters[i++];
      else return text;
    }
    if (i === letters.length) return rebuilt;
  }
  return text;
}

// Dense square glyphs in translated lists can yield plausible-looking
// Latin fragments. Use stroke density only to reject weak OCR guesses.
function denseGlyphs({ ink, w }, { x, y, width, height, peak }) {
  if (width < 1.92 * height && height < 120) return false;
  const threshold = peak * .45;
  let horizontal = 0, vertical = 0;
  for (let row = y; row < y + height; row++) {
    for (let col = x; col < x + width; col++) {
      const i = row * w + col;
      if (ink[i] < threshold) continue;
      if (col === x || ink[i - 1] < threshold) horizontal++;
      if (row === y || ink[i - w] < threshold) vertical++;
    }
  }
  return vertical > 1.64 * width && horizontal + vertical > 3.52 * width;
}

function readChunk(engine, input, rows) {
  const tiny = median(rows.map(r => r.height)) <= 8;
  const first = scan(engine, input, rows, { target: tiny ? 20 : 27 });
  return rows.map((row, i) => {
    const item = first[i];
    if (item.valid && item.confidence > .89 && input.mode !== 'line') return item;
    if (input.mode !== 'line' && denseGlyphs(input, row)) return null;
    const readings = [item];
    readings.push(scan(engine, input, [row], { target: 37, mode: 7 })[0]);
    if (input.mode === 'line' || !readings[1].valid || readings[1].confidence < .82 || readings[1].text !== item.text) {
      readings.push(scan(engine, input, [row], row.height <= 9
        ? { target: 28, mode: 7, threshold: 'dark' }
        : { target: 23, mode: 7, threshold: .5 })[0]);
    }
    const choice = choose(readings);
    if ((!choice || choice.text === 'l') && row.width < .38 * row.height &&
        row.fill > .78 && (rows.length > 1 || readings.some(r => /^[lI|]$/.test(r.text)))) {
      // A single sans-serif stem is ambiguous. Keep it flagged for review.
      return { text: 'I', confidence: .6 };
    }
    return choice;
  });
}

export function read(engine, input, source, notify) {
  const { rows, w, h } = input;
  const fx = source.width / w, fy = source.height / h;
  const results = [];
  const chunkSize = 20;
  for (let start = 0; start < rows.length; start += chunkSize) {
    const chunk = rows.slice(start, start + chunkSize);
    const words = readChunk(engine, input, chunk);
    words.forEach((word, i) => {
      if (!word) return;
      const region = chunk[i];
      const x = Math.floor(region.x * fx), y = Math.floor(region.y * fy);
      const width = Math.min(source.width, Math.ceil((region.x + region.width) * fx)) - x;
      const height = Math.min(source.height, Math.ceil((region.y + region.height) * fy)) - y;
      const ambiguous = /^[A-Z]+l$/.test(word.text);
      const tiny = region.height <= 7 || (region.height < 10 && word.confidence < .94);
      const confidence = tiny || ambiguous ? Math.min(word.confidence, .86) : word.confidence;
      results.push({
        text: refineMarks(input, region, word.text), confidence,
        box: { x: source.x + x, y: source.y + y, width, height }
      });
    });
    notify((start + chunk.length) / rows.length);
  }
  // An entire column of weak, wide guesses often comes from a different
  // script. Manual selections always retain the user's best candidate.
  if (input.mode === 'auto' && rows.length >= 3 &&
      rows.every(row => row.width > 1.9 * row.height) &&
      results.every(item => item.confidence < .55)) return [];
  return results;
}

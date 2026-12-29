// Locate the vocabulary column before running OCR. Measurements are relative
// to line height and screen geometry, independent of language and theme.
export const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
export function median(values) {
  return values.slice().sort((a, b) => a - b)[values.length >>> 1];
}

// Estimate a local paper color per tile. The most populated luminance bin
// works on dark and pale screens, gradients and JPEGs with ringing alike.
function contrastMap({ rgba, w, h }) {
  const ink = new Uint8Array(w * h);
  const tile = clamp(Math.round(Math.min(w, h) * .065), 40, 120);
  const histogram = new Uint32Array(32);
  const levels = new Uint32Array(32);
  for (let i = 0, j = 0; i < ink.length; i++, j += 4) {
    ink[i] = (77 * rgba[j] + 150 * rgba[j + 1] + 29 * rgba[j + 2]) >>> 8;
  }
  const tilesX = Math.max(1, Math.round(w / tile));
  const tilesY = Math.max(1, Math.round(h / tile));
  for (let v = 0; v < tilesY; v++) {
    for (let u = 0; u < tilesX; u++) {
      histogram.fill(0);
      levels.fill(0);
      const x = Math.round(u * w / tilesX), y = Math.round(v * h / tilesY);
      const bottom = Math.round((v + 1) * h / tilesY);
      const right = Math.round((u + 1) * w / tilesX);
      let mode = 0;
      for (let row = y; row < bottom; row++) {
        for (let i = row * w + x, end = row * w + right; i < end; i++) {
          const value = ink[i], bin = value >>> 3;
          levels[bin] += value;
          if (++histogram[bin] > histogram[mode]) mode = bin;
        }
      }
      const paper = Math.round(levels[mode] / histogram[mode]);
      for (let row = y; row < bottom; row++) {
        for (let i = row * w + x, end = row * w + right; i < end; i++) {
          ink[i] = Math.abs(ink[i] - paper);
        }
      }
    }
  }
  return ink;
}

// Return half-open intervals of ink with short holes bridged.
function spans(counts, gap) {
  const segments = [];
  let start = -1, last = -1;
  for (let i = 0; i < counts.length; i++) {
    if (!counts[i]) continue;
    if (start < 0) start = i;
    else if (i - last > gap + 1) {
      segments.push([start, last + 1]);
      start = i;
    }
    last = i;
  }
  if (start >= 0) segments.push([start, last + 1]);
  return segments;
}

const EDGE = 48;

// A detached dot above an i or j can form its own narrow band. Bridge
// that gap without also joining a compact translation to the main word.
function lineSpans(rows) {
  const result = [];
  for (const [top, bottom] of spans(rows, 0)) {
    const previous = result[result.length - 1];
    const height = bottom - top;
    if (previous && previous[1] - previous[0] <= Math.max(2, height * .38) &&
        top - previous[1] <= Math.max(2, height * .43)) {
      previous[1] = bottom;
    } else {
      result.push([top, bottom]);
    }
  }
  return result;
}

function markerExtent({ height, ink, w, top }, left, right) {
  let first = height, bottom = 0;
  for (let y = 0; y < height; y++) {
    for (let u = left; u <= right; u++) {
      if (ink[(top + y) * w + u] < EDGE) continue;
      first = Math.min(first, y);
      bottom = y + 1;
    }
  }
  return { first, size: bottom - first };
}

// Look for a dense circle with a solid center. This keeps the enclosed
// space in a lowercase a or o from being mistaken for a bullet.
function roundMarker(band, start, end, area) {
  const { height, ink, w, top } = band;
  const dx = end - start + 1;
  if (dx > height * .72) return false;
  const { first, size: dy } = markerExtent(band, start, end);
  if (dy > height * .72 || Math.abs(dx - dy) > dy * .22 || area <= dx * dy * .66) return false;
  const px = Math.floor(dx * .28), py = Math.floor(dy * .28);
  for (let y = first + py; y < first + dy - py; y++) {
    for (let x = start + px; x <= end - px; x++) {
      if (ink[(top + y) * w + x] < EDGE) return false;
    }
  }
  return true;
}

// Faint text can be part of a color-coded phrase. Before trimming a
// suspected number, check for a final period or closing bracket.
function numberEnding(band, start, end) {
  const { columns, height, ink, w, top } = band;
  let left = end;
  // A digit and a bracket can share adjacent columns without touching.
  while (left > start && columns[left - 1] && end - left < height * .43) {
    let connected = false;
    for (let y = top; y < top + height && !connected; y++) {
      const i = y * w + left;
      connected = ink[i - 1] >= EDGE && ink[i] >= EDGE;
    }
    if (!connected) break;
    left--;
  }
  const dx = end - left + 1;
  if (left === start || dx > height * .43) return false;
  const { first, size: dy } = markerExtent(band, left, end);
  if (first >= height * .43 && dy <= height * .42) return true;
  if (dx < 3 || dy <= height * .6) return false;
  // A right bracket meets the left edge at its two tips only.
  let upper = false, lower = false;
  for (let y = 0; y < dy; y++) {
    for (let x = 0; x < dx * .24; x++) {
      if (ink[(top + first + y) * w + left + x] < EDGE) continue;
      if (y < dy * .32) upper = true;
      else if (y > dy * .68) lower = true;
      else return false;
    }
  }
  return upper && lower;
}

function skipMarker(band, start, end) {
  const { columns, levels, height } = band;
  const limit = Math.min(end, start + 3.1 * height);
  let last = start, peak = 0, area = 0;
  for (let x = start; x < limit; x++) {
    if (!columns[x]) continue;
    if (x - last > .36 * height && last - start < 2.25 * height) {
      if (roundMarker(band, start, last, area)) return x;
      let nextPeak = 0;
      for (let j = x; j < end && j < x + .35 * height; j++) {
        nextPeak = Math.max(nextPeak, levels[j]);
      }
      if (peak < .76 * nextPeak && numberEnding(band, start, last)) return x;
    }
    last = x;
    peak = Math.max(peak, levels[x]);
    area += columns[x];
  }
  return start;
}

// A typographic apostrophe in some CJK fonts occupies an entire cell.
// Only bridge a wider-than-normal gap after an isolated raised mark.
function textSpans({ columns, ink, w, top, bottom, height }) {
  const pieces = spans(columns, Math.max(4, Math.round(height * .84)));
  const result = [];
  for (const interval of pieces) {
    const previous = result[result.length - 1];
    let join = false;
    if (previous && interval[0] - previous[1] <= height * 1.16) {
      let x = previous[1];
      while (x > previous[0] && columns[x - 1]) x--;
      join = previous[1] - x < height * .42;
      for (let y = top + Math.ceil(height * .52); join && y < bottom; y++) {
        for (let i = y * w + x; i < y * w + previous[1]; i++) {
          if (ink[i] >= EDGE) join = false;
        }
      }
    }
    if (join) previous[1] = interval[1];
    else result.push(interval);
  }
  return result;
}

function bandsFromInk(ink, w, h) {
  const rows = new Uint16Array(h);
  const columns = new Uint16Array(w);
  const levels = new Uint8Array(w);
  const bands = [];
  for (let y = 0; y < h; y++) {
    let count = 0;
    for (let i = y * w, end = i + w; i < end; i++) {
      if (ink[i] >= EDGE) count++;
    }
    // Ignore hairline dividers, single-pixel noise and filled strips.
    if (count >= (w < 560 ? 1 : 2) && count < w * .78) rows[y] = count;
  }
  for (const [top, bottom] of lineSpans(rows)) {
    const height = bottom - top;
    if (height < 3) continue;
    columns.fill(0);
    levels.fill(0);
    for (let y = top; y < bottom; y++) {
      if (!rows[y]) continue;
      for (let x = 0, i = y * w; x < w; x++, i++) {
        if (ink[i] >= EDGE) {
          columns[x]++;
          levels[x] = Math.max(levels[x], ink[i]);
        }
      }
    }
    const pieces = [];
    const band = { columns, levels, height, ink, w, top, bottom };
    for (const [start, end] of textSpans(band)) {
      const x = skipMarker(band, start, end);
      let y0 = bottom, y1 = top, peak = 0, count = 0;
      for (let y = top; y < bottom; y++) {
        if (!rows[y]) continue;
        for (let i = y * w + x, stop = y * w + end; i < stop; i++) {
          const value = ink[i];
          if (value < EDGE) continue;
          y0 = Math.min(y0, y);
          y1 = y + 1;
          peak = Math.max(value, peak);
          count++;
        }
      }
      const width = end - x, size = y1 - y0;
      if (size < 3 || count < 5) continue;
      pieces.push({
        x, y: y0, width, height: size, peak, center: (x + end) / (2 * w),
        fill: count / (width * size)
      });
    }
    if (pieces.length) bands.push({ center: (top + bottom) / (2 * h), pieces });
  }
  return bands;
}

function contentBands(bands, w) {
  let start = 0, end = bands.length;
  for (let i = 0; i < bands.length; i++) {
    const { center, pieces } = bands[i];
    const left = pieces[0], right = pieces[pieces.length - 1];
    const centered = pieces.some(p => Math.abs(p.center - .5) < .065);
    const separated = left.center < .18 && right.center > .79;
    // Navigation arrows and a centered title, or status symbols along the top.
    if (center < .165 && separated && centered && left.width < 1.2 * left.height) {
      start = i + 1;
    } else if (center < .045 && separated && right.center > .92 && pieces.length >= 3) {
      start = i + 1;
    }
    if (center < .75) continue;
    const caption = centered && left.x > w * .16 && pieces.length === 1;
    const controls = center > .82 && left.x > w * .105 && right.x + right.width < w * .925 &&
      left.center > .16 && left.center < .42 && right.center > .6 &&
      Math.abs(left.center + right.center - 1) < .105;
    if (caption || controls) end = Math.min(end, i);
  }
  return bands.slice(start, end);
}

function selectColumn(bands, w) {
  const candidates = [];
  for (const [line, { pieces }] of bands.entries()) {
    for (const piece of pieces) {
      const { x, width, height, fill } = piece;
      const aspect = width / height;
      if (x > w * .53 || aspect < .08 || aspect > 45 || height < 4 || fill < .06) continue;
      if (fill > .93 && aspect > .38) continue;
      // A corresponding review label on the right is strong evidence, but
      // also accept crops without any of the surrounding application UI.
      const paired = pieces.some(p => p.x > w * .57 && p.height >= height * .42);
      const score = .5 + Math.min(1.4, aspect * .4) + (paired ? 1.2 : 0)
        + (x < w * .22 ? .5 : 0) + piece.peak / 255;
      candidates.push({ ...piece, score, line });
    }
  }
  if (!candidates.length || candidates.length > 1000) return [];

  let best = [], bestScore = -1;
  for (const anchor of candidates) {
    const column = [];
    for (const p of candidates) {
      const distance = Math.max(3, w * .012, Math.min(anchor.height, p.height) * .42);
      if (Math.abs(p.x - anchor.x) > distance ||
          p.height <= anchor.height * .52 || p.height >= anchor.height * 1.92) continue;
      const prior = column[column.length - 1];
      if (prior?.line !== p.line) column.push(p);
      else if (p.score > prior.score) column[column.length - 1] = p;
    }
    const score = column.reduce((s, p) => s + p.score, 0);
    if (score > bestScore) {
      bestScore = score;
      best = column;
    }
  }
  // A dim caption below a word is often a translation or phonetic cue.
  return best.filter((p, i) => {
    const previous = best[i - 1];
    if (!previous) return true;
    const spacing = (p.y - previous.y) / Math.max(previous.height, p.height);
    if (p.peak < previous.peak * .7) return spacing > 1.8;
    return spacing > 1.6 || p.height > previous.height * .91 || p.peak > previous.peak * .8;
  });
}

// A user-selected column may contain a single short word or lines with
// different indent levels, so it must not depend on repeated alignment.
function selectedRows(bands, frame, oneLine) {
  const { w, h, width, height, view, focus } = frame;
  const tall = !oneLine && focus.height > .5 * height;
  const middle = (focus.y + focus.height / 2 - view.y) / view.height;
  const rows = [];
  for (const { pieces, center } of bands) {
    const usable = pieces.filter(p => {
      if (p.height < 4 || p.width / p.height > 45) return false;
      const x = view.x + p.x * view.width / w;
      const y = view.y + (p.y + p.height / 2) * view.height / h;
      if (y < focus.y || y > focus.y + focus.height) return false;
      const cx = view.x + p.center * view.width;
      if (cx < focus.x || cx > focus.x + focus.width) return false;
      if (tall && (y / height < .105 || y / height > .765) &&
          x > width * .18 && Math.abs(cx / width - .5) < .09) return false;
      return true;
    });
    if (!usable.length) continue;
    let row = usable[0];
    if (usable.length > 1) {
      const strongest = usable.filter(p => p.x < w * .53)
        .sort((a, b) => b.width * b.height - a.width * a.height)[0];
      if (strongest) row = strongest;
    }
    rows.push({ ...row, center });
  }
  if (oneLine) {
    rows.sort((a, b) => Math.abs(a.center - middle) - Math.abs(b.center - middle));
    return rows.slice(0, 1);
  }
  return rows;
}

export function locate(frame, mode = 'auto') {
  const { w, h } = frame;
  const ink = contrastMap(frame);
  if (mode === 'line') {
    const { view, focus } = frame;
    const left = Math.floor((focus.x - view.x) * w / view.width);
    const right = Math.ceil((focus.x + focus.width - view.x) * w / view.width);
    for (let y = 0; y < h; y++) {
      ink.fill(0, y * w, y * w + left);
      ink.fill(0, y * w + right, (y + 1) * w);
    }
  }
  const bands = bandsFromInk(ink, w, h);
  const rows = mode === 'auto'
    ? selectColumn(contentBands(bands, w), w)
    : selectedRows(bands, frame, mode === 'line');
  return { ink, w, h, rows, mode };
}

function crop(width, height, region) {
  if (!region) return { x: 0, y: 0, width, height };
  const x = Math.max(0, Math.floor(region.x));
  const y = Math.max(0, Math.floor(region.y));
  const right = Math.min(width, Math.ceil(region.x + region.width));
  const bottom = Math.min(height, Math.ceil(region.y + region.height));
  if (right <= x || bottom <= y) {
    throw new DOMException('Selection outside the image', 'IndexSizeError');
  }
  return { x, y, width: right - x, height: bottom - y };
}

async function preview(source, width, height, canvas) {
  const scale = Math.min(1, 144 / width, 168 / height);
  const w = canvas.width = Math.max(1, Math.round(width * scale));
  const h = canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, w, h);
  if (canvas.convertToBlob) return canvas.convertToBlob({ type: 'image/jpeg', quality: .82 });
  return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .82));
}

// Keep iPad screenshots at their native resolution without allocating
// unbounded canvas buffers for panoramas and high-resolution photos.
export async function pixels(source, width, height, canvas, options) {
  if (!width || !height) throw new DOMException('Invalid image', 'EncodingError');
  const focus = crop(width, height, options.region);
  // A tight ink box can contain more foreground than background. Sample
  // some surrounding paper, then admit only text inside the requested box.
  const pad = Math.max(6, Math.min(96, Math.ceil(focus.height * .55)));
  const side = options.mode === 'line' ? pad : 0;
  const view = options.region && options.mode !== 'auto' ? crop(width, height, {
    x: focus.x - side, y: focus.y - pad,
    width: focus.width + 2 * side, height: focus.height + 2 * pad
  }) : focus;
  const maxSide = Math.max(view.width, view.height);
  const scale = Math.min(1, 8192 / maxSide, Math.sqrt(5e6 / (view.width * view.height)));
  const w = canvas.width = Math.max(1, Math.round(view.width * scale));
  const h = canvas.height = Math.max(1, Math.round(view.height * scale));
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new DOMException('Image canvas unavailable', 'EncodingError');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, w, h);
    // The nine-argument form applies source crops before EXIF orientation
    // on some WebKit builds. Clip the displayed image in canvas space.
    const sx = w / view.width, sy = h / view.height;
    ctx.drawImage(source, -view.x * sx, -view.y * sy, width * sx, height * sy);
    const rgba = ctx.getImageData(0, 0, w, h).data;
    const frame = { rgba, w, h, width, height, view, focus };
    if (options.thumbnail) {
      frame.thumbnail = await preview(source, width, height, canvas).catch(() => null);
    }
    return frame;
  } finally {
    canvas.width = canvas.height = 1;
  }
}

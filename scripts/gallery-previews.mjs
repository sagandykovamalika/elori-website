import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';

const logo = readFileSync(new URL('../assets/elori-wordmark.svg', import.meta.url));

async function download(source) {
  const url = new URL(source);
  if (url.protocol !== 'https:' || ![
    'firebasestorage.googleapis.com', 'storage.googleapis.com',
  ].includes(url.hostname)) throw new Error('Unexpected gallery image origin');

  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(30000), redirect: 'error' });
      if ([403, 404].includes(response.status)) return null;
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      if (attempt === 2) throw error;
      await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
    }
  }
}

export async function makePreview(source, paid) {
  const size = paid ? 640 : 960;
  const original = await download(source);
  if (!original) return null;
  const input = sharp(original);
  const { width, height } = await input.metadata();
  const { data, info } = await input
    .autoOrient()
    .resize(size, size, { fit: 'inside', withoutEnlargement: true })
    .png().toBuffer({ resolveWithObject: true });
  const image = sharp(data);
  if (paid) {
    // Apply the mark to the pixels while keeping transparent cutouts transparent.
    const width = Math.max(1, Math.round(Math.min(info.width * 0.32, info.height * 0.72)));
    const { data: mark, info: bounds } = await sharp(logo).resize(width).png().toBuffer({ resolveWithObject: true });
    // Favor the center, moving onto visible artwork for hollow frames and stickers.
    const alpha = await sharp(data).ensureAlpha().extractChannel('alpha')
      .resize(21, 21, { fit: 'fill' }).raw().toBuffer();
    let best = -Infinity;
    let position;
    for (let y = 0; y < 21; y++) {
      for (let x = 0; x < 21; x++) {
        const score = alpha[y * 21 + x] - Math.hypot(x - 10, y - 10);
        if (score > best) {
          best = score;
          position = {
            left: Math.min(info.width - width, Math.max(0, Math.round(info.width * (x + 0.5) / 21 - width / 2))),
            top: Math.min(info.height - bounds.height, Math.max(0, Math.round(info.height * (y + 0.5) / 21 - bounds.height / 2))),
          };
        }
      }
    }
    image.composite([{ input: mark, blend: 'atop', ...position }]);
  }
  const bytes = await image.webp({ quality: 82 }).toBuffer();
  const filename = createHash('sha256').update(bytes).digest('hex').slice(0, 24) + '.webp';
  return { filename, bytes, imageSize: { width, height } };
}

export async function preparePreviews(entries) {
  const sources = new Map();
  for (const { image, isPaid } of entries) {
    if (image) sources.set(image, Boolean(isPaid || sources.get(image)));
  }
  const queue = sources.entries();
  const previews = new Map();
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (const [source, paid] of queue) {
      const preview = await makePreview(source, paid);
      if (preview) previews.set(source, preview);
      else console.warn('Unavailable gallery image:', new URL(source).pathname);
    }
  }));
  if (sources.size && !previews.size) throw new Error('No gallery images available');
  return previews;
}

// Adds the "after" screenshots from the app's pull requests to changelog entries that have none.
// Uses the last column of the Before/After tables in pull requests merged since the previous entry.
// Pull requests with the most screenshots come first, then the newest.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { STORES } from './update-changelog.mjs';

const API = 'https://api.github.com/repos/sagandykovamalika/elori';
const ROOT = new URL('../', import.meta.url);
const WIDTH = 720;

const page = (locale) => new URL(`${locale === 'en' ? '' : `${locale}/`}changelog/index.html`, ROOT);

// iPhone screen outline: 62pt continuous corners, as iOS draws them, on a 402pt wide display.
function screenPath(width, height) {
  const r = (width * 62) / 402;
  const curve = [
    [1.52866483, 0], [1.08849323, 0], [0.86840689, 0], [0.66993427, 0.065496], [0.63149399, 0.074911],
    [0.37282392, 0.16905899], [0.16906013, 0.37282401], [0.07491176, 0.63149399],
    [0, 0.86840701], [0, 1.08849299], [0, 1.52866483],
  ];
  const mirrored = curve.map(([a, b]) => [b, a]);
  const corner = (points, right, bottom) => {
    const p = points.map(([x, y]) => `${right ? width - x * r : x * r},${bottom ? height - y * r : y * r}`);
    return `L${p[0]}C${p.slice(1, 4).join(' ')}L${p[4]}C${p.slice(5, 11).join(' ')}`;
  };
  return `M${width / 2},0${corner(curve, true, false)}${corner(mirrored, true, true)}${corner(curve, false, true)}${corner(mirrored, false, false)}Z`;
}

export async function prepare(image) {
  const { data, info } = await sharp(image).resize({ width: WIDTH }).png().toBuffer({ resolveWithObject: true });
  const { height } = info;
  const layers = [];
  // Only full iPhone screenshots get the screen shape.
  if (Math.abs(WIDTH / height - 402 / 874) < 0.01) {
    const svg = (attributes) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}"><path d="${screenPath(WIDTH, height)}" ${attributes}/></svg>`);
    layers.push(
      { input: svg('fill="none" stroke="#ecdfcc" stroke-opacity="0.18" stroke-width="6"') },
      { input: svg('fill="#fff"'), blend: 'dest-in' },
    );
  }
  return { height, data: await sharp(data).ensureAlpha().composite(layers).webp({ quality: 82 }).toBuffer() };
}

async function github(path, accept = 'application/vnd.github+json') {
  const response = await fetch(`${API}${path}`, { headers: { Accept: accept, Authorization: `Bearer ${process.env.ELORI_REPO_TOKEN}` } });
  if (!response.ok) throw Object.assign(new Error(`GitHub request failed (${response.status}): ${path}`), { status: response.status });
  return response;
}

async function mergedPulls(from) {
  const pulls = [];
  for (let page = 1; ; page += 1) {
    const batch = await (await github(`/pulls?state=closed&base=main&sort=updated&direction=desc&per_page=100&page=${page}`)).json();
    pulls.push(...batch.filter((pull) => pull.merged_at >= from));
    if (batch.length < 100 || batch.at(-1).updated_at < from) return pulls;
  }
}

// Branch names can contain slashes, so try each place where the branch could end.
async function download(blobPath) {
  const parts = blobPath.split('/');
  for (let i = 1; i < parts.length; i += 1) {
    try {
      const response = await github(`/contents/${parts.slice(i).join('/')}?ref=${parts.slice(0, i).join('/')}`, 'application/vnd.github.raw+json');
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      if (error.status !== 404) throw error;
    }
  }
  throw new Error(`Screenshot not found: ${blobPath}`);
}

function screenshots(body) {
  return (body ?? '').split('\n').map((line) => line.trim()).filter((line) => line.startsWith('|')).flatMap((line) => {
    const cell = line.replace(/\|$/, '').split('|').at(-1);
    const path = cell.match(/github\.com\/sagandykovamalika\/elori\/blob\/([^\s"')?]+\.(?:png|jpe?g|webp))/i)?.[1];
    if (!path) return [];
    const written = cell.match(/alt="([^"]+)"|!\[([^\]]+)\]/);
    const name = decodeURIComponent(path.split('/').at(-1)).match(/after-\d*-?([a-z].*)\.\w+$/i)?.[1].replaceAll('-', ' ');
    return [{ path, description: (written?.[1] ?? written?.[2] ?? name)?.replace(/^after( the change)?[\s,:]*/i, '') }];
  });
}

async function addScreenshots(version, pulls) {
  const images = [];
  for (const { number, shots } of pulls) {
    for (const [index, { path, description }] of shots.entries()) {
      const { data, height } = await prepare(await download(path));
      const src = `assets/changelog/${version}-${number}-${index + 1}.webp`;
      await writeFile(new URL(src, ROOT), data);
      const alt = `Elori ${version}${description ? `: ${description}` : ''}`.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
      images.push(`<a href="/${src}"><img src="/${src}" alt="${alt}" width="${WIDTH}" height="${height}" loading="lazy" /></a>`);
    }
  }
  if (!images.length) return;
  for (const locale of Object.keys(STORES)) {
    const html = await readFile(page(locale), 'utf8');
    const start = html.indexOf(`<section id="v${version}">`);
    if (start < 0) continue;
    const end = html.indexOf('        </section>', start);
    await writeFile(page(locale), `${html.slice(0, end)}        <div class="release-shots">${images.join('')}</div>\n${html.slice(end)}`);
  }
  console.log(`Added ${images.length} screenshots to ${version}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const entries = (await readFile(page('en'), 'utf8')).split('<section id="v').slice(1).map((section) => ({
    version: section.split('"')[0],
    day: section.match(/datetime="([^"]+)"/)[1],
    done: section.includes('class="release-shots"'),
  }));
  if (!process.env.ELORI_REPO_TOKEN) console.log('::warning::ELORI_REPO_TOKEN is not set, so no screenshots were added');
  else {
    await mkdir(new URL('assets/changelog/', ROOT), { recursive: true });
    const pulls = (await mergedPulls(entries.at(-1).day))
      .map((pull) => ({ number: pull.number, merged: pull.merged_at, shots: screenshots(pull.body) }))
      .sort((a, b) => b.shots.length - a.shots.length || b.number - a.number);
    for (const [index, { version, day, done }] of entries.slice(0, -1).entries()) {
      if (!done) await addScreenshots(version, pulls.filter(({ merged }) => merged >= entries[index + 1].day && merged < day));
    }
  }
}

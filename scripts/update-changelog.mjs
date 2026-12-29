// Adds the live App Store version to changelog/index.html if it isn't there yet.
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const PAGE = new URL('../changelog/index.html', import.meta.url);
const LOOKUP = 'https://itunes.apple.com/lookup?id=6759309696&country=us';
const MARKER = '        <!-- releases -->\n';

const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function renderNotes(notes) {
  const blocks = [];
  for (const line of notes.split('\n').map((item) => item.trim()).filter(Boolean)) {
    const bullet = line.match(/^[•·*-]\s*(.+)/);
    if (!bullet) blocks.push(`        <p>${escape(line)}</p>\n`);
    else {
      const item = `          <li>${escape(bullet[1])}</li>\n`;
      const last = blocks.at(-1);
      if (last?.startsWith('        <ul>')) blocks[blocks.length - 1] = last.replace('        </ul>\n', () => `${item}        </ul>\n`);
      else blocks.push(`        <ul>\n${item}        </ul>\n`);
    }
  }
  return blocks.join('');
}

export function addRelease(page, { version, date, notes }) {
  if (!version || !date || !notes?.trim()) throw new Error('App Store release is missing its version, date or notes');
  const [head, releases] = page.split(MARKER);
  if (releases === undefined) throw new Error('Changelog page is missing the releases marker');
  if (releases.includes(`id="v${version}"`)) return page;

  // Small follow-up releases often reuse the previous notes; don't list them twice.
  const body = renderNotes(notes);
  const latest = releases.split('        <section ')[1] ?? '';
  if (latest.includes(`</time></div>\n${body}        </section>`)) return page;

  const day = new Date(date);
  const label = day.toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
  return `${head}${MARKER}        <section id="v${version}">
        <div class="release-heading"><h2>${version}</h2><time datetime="${day.toISOString().slice(0, 10)}">${label}</time></div>
${body}        </section>
${releases}`;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const response = await fetch(LOOKUP);
  if (!response.ok) throw new Error(`App Store lookup failed: ${response.status}`);
  const app = (await response.json()).results[0];
  if (!app) throw new Error('App Store lookup returned no app');

  const page = await readFile(PAGE, 'utf8');
  const updated = addRelease(page, { version: app.version, date: app.currentVersionReleaseDate, notes: app.releaseNotes });
  if (updated !== page) await writeFile(PAGE, updated);
  console.log(updated === page ? `No new notes (live version: ${app.version})` : `Added version ${app.version}`);
}

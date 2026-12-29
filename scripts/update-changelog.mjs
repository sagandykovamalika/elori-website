// Adds the live App Store version to each language's changelog page if it isn't there yet.
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

// The App Store country, plus a language where needed, that returns each locale's release notes.
export const STORES = {
  en: 'us',
  ar: 'us&lang=ar_sa',
  de: 'de',
  es: 'es',
  fr: 'fr',
  ja: 'jp',
  ko: 'kr',
  'pt-BR': 'br',
  ru: 'ru',
  'zh-Hans': 'cn',
};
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

export function addRelease(page, { version, date, notes }, locale = 'en') {
  if (!version || !date || !notes?.trim()) throw new Error('App Store release is missing its version, date or notes');
  const [head, releases] = page.split(MARKER);
  if (releases === undefined) throw new Error('Changelog page is missing the releases marker');
  if (releases.includes(`id="v${version}"`)) return page;

  // Small follow-up releases often reuse the previous notes; don't list them twice.
  const body = renderNotes(notes);
  // Screenshots are added separately, so leave them out of the comparison.
  const latest = (releases.split('        <section ')[1] ?? '').replace(/ *<div class="release-shots">.*\n/, '');
  if (latest.includes(`</time></div>\n${body}        </section>`)) return page;

  const day = new Date(date);
  const label = day.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return `${head}${MARKER}        <section id="v${version}">
        <div class="release-heading"><h2>${version}</h2><time datetime="${day.toISOString().slice(0, 10)}">${label}</time></div>
${body}        </section>
${releases}`;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [locale, store] of Object.entries(STORES)) {
    const response = await fetch(`https://itunes.apple.com/lookup?id=6759309696&country=${store}`);
    if (!response.ok) throw new Error(`App Store lookup failed for ${locale}: ${response.status}`);
    const app = (await response.json()).results[0];
    if (!app) throw new Error(`App Store lookup returned no app for ${locale}`);

    const file = new URL(`../${locale === 'en' ? '' : `${locale}/`}changelog/index.html`, import.meta.url);
    const page = await readFile(file, 'utf8');
    const updated = addRelease(page, { version: app.version, date: app.currentVersionReleaseDate, notes: app.releaseNotes }, locale);
    if (updated !== page) await writeFile(file, updated);
    console.log(`${locale}: ${updated === page ? `no new notes (live version: ${app.version})` : `added version ${app.version}`}`);
  }
}

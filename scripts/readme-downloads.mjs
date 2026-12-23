// Rewrites the Download section of README.md (between the downloads:start and downloads:end markers) from
// the latest GitHub release: version, date and an installer per computer with its size. Run by
// .github/workflows/readme-downloads.yml after every release, so the repository's front page always
// names the newest version.
//   node scripts/readme-downloads.mjs release.json   (release.json: GET /repos/ryanbarnal/uma-farm/releases/latest)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const README = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'README.md');
const rel = JSON.parse(fs.readFileSync(process.argv[2] || 0, 'utf8'));
const version = String(rel.tag_name || '').replace(/^v/, '');
if (!/^\d+\.\d+\.\d+/.test(version)) throw new Error(`Not a release: ${rel.tag_name}`);
const date = new Date(rel.published_at || Date.now()).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const mb = (b) => `${Math.round(b / 1048576)} MB`;
// Installers only (update files such as latest.yml, .blockmap and the Mac .zip are left out). First match wins.
const SYSTEMS = [
  [/win.*\.exe$/i, 'Windows 10 and 11 (64-bit)'],
  [/mac.*arm64\.dmg$/i, 'Mac with Apple silicon (M1 and later)'],
  [/mac.*x64\.dmg$/i, 'Mac with Intel'],
  [/\.appimage$/i, 'Linux, any distribution (AppImage)'],
  [/\.deb$/i, 'Ubuntu, Debian (.deb)'],
  [/\.rpm$/i, 'Fedora, RHEL (.rpm)'],
];
const rows = SYSTEMS.flatMap(([re, label]) => (rel.assets || []).filter((a) => re.test(a.name)).slice(0, 1).map((a) => [label, a]));
const base = 'https://github.com/ryanbarnal/uma-farm/releases';

const block = `<!-- downloads:start (written by scripts/readme-downloads.mjs after each release; edits here are replaced) -->
## Download

**Latest version: ${version}**, released ${date}. [What's new](${base}/tag/${rel.tag_name}) · [All versions](${base})

| Computer | Installer | Size |
| --- | --- | --- |
${rows.map(([label, a]) => `| ${label} | [${a.name}](${a.browser_download_url}) | ${mb(a.size)} |`).join('\n')}

Or use the free web app, no installation: [ryanbarnal.com/uma-farm/app](https://ryanbarnal.com/uma-farm/app/).
The installers aren't code-signed yet: on Windows choose **More info → Run anyway**; on a Mac, right-click the
app and choose **Open** the first time.
<!-- downloads:end -->`;

const text = fs.readFileSync(README, 'utf8');
const re = /<!-- downloads:start[\s\S]*?<!-- downloads:end -->/;
// The first time, the section goes after the opening summary, before "## Features".
const out = re.test(text) ? text.replace(re, block) : text.replace(/\n## Features\n/, `\n${block}\n\n## Features\n`);
if (out === text && !re.test(text)) throw new Error('No place for the Download section in README.md');
fs.writeFileSync(README, out);
console.log(`README: Uma Farm ${version}, ${rows.length} installers`);

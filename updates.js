// Looks for a newer release on GitHub. The app never downloads or runs an update itself: the browser does the download.
const REPO = 'https://github.com/joaoecmachado/markdown-desk';
const LATEST = 'https://api.github.com/repos/joaoecmachado/markdown-desk/releases/latest';
const DAY = 86_400_000;

const numbers = (v) => v.split('.').map(Number);
function newer(a, b) {
  const [x, y] = [numbers(a), numbers(b)];
  const i = x.findIndex((n, i) => n !== y[i]);
  return i >= 0 && x[i] > y[i];
}

/** The release file that replaces this copy of the app, by the names in package.json. */
function fileFor(version, { platform, arch, env }) {
  if (platform === 'win32') return `Markdown-Desk-${env.PORTABLE_EXECUTABLE_FILE ? 'Portable' : 'Setup'}-${version}.exe`;
  if (platform === 'darwin' && arch === 'arm64') return `Markdown.Desk-${version}-arm64.dmg`;
  if (platform === 'linux' && arch === 'x64') return env.APPIMAGE ? `Markdown.Desk-${version}.AppImage` : `markdown-desk_${version}_amd64.deb`;
  return null;
}

/** The newest release if it is newer than this one, or null. The address is made here, never taken from the answer. */
async function findUpdate(fetch, current, system) {
  let answer;
  try {
    answer = await fetch(LATEST, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Markdown-Desk' }, // GitHub wants a name; nothing else is sent
      credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(15_000),
    });
  } catch { throw new Error('EOFFLINE: no answer'); }
  if (!answer.ok) throw new Error('EREFUSED: ' + answer.status);
  const release = await answer.json().catch(() => null);
  const version = /^v(\d{1,5}\.\d{1,5}\.\d{1,5})$/.exec(release?.tag_name)?.[1];
  if (!version) throw new Error('EREFUSED: not a release');
  if (!newer(version, current)) return null;
  const name = fileFor(version, system);
  // The installers are added a few minutes after a release is published.
  const there = Array.isArray(release.assets) && release.assets.some((a) => a?.name === name);
  return { version, file: there, url: there ? `${REPO}/releases/download/v${version}/${name}` : `${REPO}/releases/tag/v${version}` };
}

/** Whether the app may look on its own now: once a day, unless it is turned off. */
const isDue = (settings, now) => settings.updates !== false && !(Math.abs(now - settings.updatesChecked) < DAY);

module.exports = { newer, fileFor, findUpdate, isDue };

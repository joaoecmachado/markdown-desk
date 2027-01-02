# Markdown Desk

Three-column Markdown editor for local files, built with Electron. Public repo: `github.com/joaoecmachado/markdown-desk` (MIT, owner João Machado, personal account).

Columns, left to right: **Files** (other `.md` / `.markdown` / `.mdx` files in the same folder, subfolders below), **Source** (editor), **Preview** (live render). All three are resizable and can be hidden.

## Commands

```
npm install
npm start                      # build the page if stale, then run
npm start -- "C:\path\file.md" # open a file or folder straight away
npm run dev                    # Vite + Electron with hot reload
npm test                       # unit tests (Vitest)
npm run build                  # type-check and build the page into renderer/
npm run test:smoke             # drives the built app; on Linux without a display use xvfb-run -a
npm run dist                   # installers for the current OS, into dist/
npm run build:web              # the web version (PWA), into dist-web/; dev:web for hot reload
npm run test:web               # drives the built web version in Chrome
npm run icons                  # redraws every icon from the drawings in build/
```

Releases: push a `v*` tag; `.github/workflows/release.yml` builds Windows, macOS and Linux and attaches them to a draft release. After each release, update the version in the README download table, and submit the Store package from the `ci.yml` run as an update to the [Store listing](https://apps.microsoft.com/detail/9nxr58hdrtnn) (texts and pictures in four languages). Publishing a new release with a new `v*` tag on github.com works too: the installers are added to it when the build ends. `ci.yml` tests on Windows and Linux and packages on Windows for every PR and push to `main`.

## Architecture (v2)

```
main.js             window, native menu, theme, all file operations (main process)
updates.js          looks for a newer release on GitHub; src/updates.ts asks the person
preload.js          contextBridge: the only API the page gets (window.mdDesk)
src/mdDesk.d.ts     types for the bridge
src/store.ts        state (Zustand) and all file logic: open, save, drafts, disk changes, menu actions
src/editor.ts       the one CodeMirror 6 view, kept outside React so undo survives
src/preview.ts      marked -> DOMPurify -> shadow root; links, images, headings
src/print.ts        printing and PDF: a light copy of the preview in #print, shown only on paper
src/lib/            path, text, formatting and heading helpers, drafts.ts (recovery), Shiki highlighting (tokens, never HTML), Mermaid (pictures), markdown.ts (maths and footnotes for marked), KaTeX
src/components/     app UI; src/components/ui/ is stock shadcn/ui (new-york, neutral; primary is yellow)
renderer/           build output, not committed
```

`tests/lib.test.ts` covers the helpers; `tests/smoke.mjs` walks the acceptance list below. The page never sets a dark class: `setTheme` sets Electron's `nativeTheme`, and the CSS follows `prefers-color-scheme`. All npm packages are devDependencies because Vite bundles the page.

### Web version (PWA)

`src/web/bridge.ts` implements the same `window.mdDesk` API on the File System Access API (Edge and Chrome only), so the rest of `src/` is shared. `src/web/main.ts` installs it before the app loads; `src/web/sw.js` keeps every file for offline use; `web/` holds the manifest and icons. A change to `MdDesk` needs both bridges.

- Paths are made up: `/Notes/a.md` is in the picked folder "Notes", which is a root (no parent). Things only one version has are behind `desk.web`.
- The last folder's handle is in IndexedDB. After a restart the browser may want a click first: that is the Reopen button.
- A file opened on its own comes without its folder, so it is listed under the made-up "/Opened files". "Show its folder" opens the picker there; folders shown before are kept in IndexedDB, and files in them open in place. `settle` moves an open file to its real path.
- Recent files and folders are saved as paths. So that `/Notes` means the same folder after a restart, `folders` and `files` in IndexedDB keep the last 20 handles with their names, and `allow` asks the browser for one again.
- A new version downloads in the background and waits; "Update ready" in the status bar (`src/web/update.ts`) switches to it. An update whose page and files come from different versions is refused. The previous version's files stay stored for other open windows.
- A fixed theme is applied by switching the `prefers-color-scheme` rules on or off, not with a class.
- The installed app draws its own title bar (Window Controls Overlay, `src/web/title-bar.css`) once the person turns it on with the arrow in the title bar.
- `.github/workflows/pages.yml` publishes to GitHub Pages, only from `main` and only by hand. Pages of the owner's other repositories share the same origin and could read this app's storage, so don't host untrusted code there.
- Browsers notice a new icon by its file name, so rename `web/m-arrow-*.png` when the logo changes.
- `tests/web.mjs` replaces the native folder picker, so check real folders by hand.

## Design

The colours, sizes and type are in `src/index.css` and `src/preview.css`. The brand rules that affect the code:

- The interface is grey with one accent, the logo's yellow (`--highlight`, #fdc700). It marks where you are and what to do next: the main button, the current file and line, search matches and `<mark>`. Text on it is `--highlight-foreground`. It is never a text colour, a link, a focus ring or the unsaved dot: on white it is only 1.5:1. `destructive` is for errors only.
- The mark is an M whose middle leg is the Markdown arrow, made from the Markdown mark (Dustin Curtis, CC0). The arrow is always yellow. The app icon is the white mark on a dark tile, in both themes. Windows' icons without a tile are the mark alone, white on dark and black on light. The web app's icon is the black mark without a tile, by the owner's choice; its browser tab icon (`web/favicon.svg`) turns white in the dark theme. `docs/logo.svg` is for light grounds, `docs/logo-on-dark.svg` for dark ones. In the window, `src/components/logo.tsx` draws the mark. Don't redraw, recolour or tilt it.
- Text is 14 px, or 12 px for small text; weights 400, 500 and 600. Buttons are 36, 32 or 24 px high, icons 16 px, or 12 px in the smallest buttons.
- Lucide icons. An icon-only button has a tooltip with the same words as its label. Sentence case, no exclamation marks, British spelling.
- On Windows and Linux the desktop's top bar is the window's title bar: `titleBarStyle: 'hidden'` in `main.js`, `header[data-title-bar]` in `src/index.css`, and window buttons drawn like the other buttons (`src/components/window-buttons.tsx`), by the owner's choice. The menus open from the Menu button (F10): `src/components/app-menu.tsx` draws the entries of the native menu in `main.js` (`getMenu`, `runMenu`) so that they follow the theme, and the native menu's shortcuts work without a menu bar. At 1000 px and less, most buttons are entries of the ⋮ menu instead (`merged`), and at 740 px and less the bar has two rows; Portuguese needs the most room. macOS keeps its own title bar. Anything clickable in the bar needs `no-drag`.
- `docs/screenshot.png` and the window inside `web/social-preview.png` show the real app: retake them when the window changes.

## Rules that must keep holding

- **Security:** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. The page never touches Node or the file system directly; add a named operation to `preload.js` + `main.js` instead. Keep a strict CSP and no remote code.
- **Offline:** nothing is fetched at run time, except remote images in a document and the update check (`updates.js`: one request to GitHub's API, at most once a day, off in Settings, never in the Store version). Chromium's spell-check download is turned off in `main.js`. Libraries and fonts are bundled.
- **Preview is sanitized:** Markdown → HTML goes through DOMPurify (no `style`, forms, iframes; task-list checkboxes kept but disabled). Never render file content unsanitized.
- **Diagrams are pictures:** `src/lib/diagram.ts` turns a `mermaid` block into an SVG that is only ever put in an `<img>`, where it can't run scripts or load anything. Never insert it into the page. It is drawn once for each theme; `--in-light` and `--in-dark` choose which one shows, and paper takes the light one.
- **Formulas are the one exception on styles:** KaTeX needs inline styles, so `sanitizeMath` in `src/preview.ts` allows them, for KaTeX's own output only. Keep `trust: false`, which refuses links, pictures and styles inside a formula. A wrong formula shows as it was typed.
- **Don't damage files:** line endings are preserved (a CRLF file is saved as CRLF); the editor works on `\n` internally. Files that are not UTF-8 are refused, because saving would corrupt them. A save never silently replaces a version changed on disk.
- **Unsaved work:** per-file drafts survive switching files; a dot marks dirty files; closing with dirty files shows Save all / Don't save / Cancel (native dialog in `main.js`). `src/lib/drafts.ts` also copies unsaved edits to IndexedDB within half a second. Each window owns its copies through a Web Lock, and a starting window only takes over those of windows that are gone. Saving, discarding and Don't save delete them.
- **External changes:** on window focus the folder list refreshes; an open file changed on disk reloads if clean, or offers "Reload from disk" if dirty.
- **Paths:** Windows is the primary platform. Path helpers handle `C:\`, UNC roots and `/`; compare paths case-insensitively on win32.
- **A document must never make the app open a path on another computer**: Windows would sign in to it. Every path that comes from a document goes through `paths.mayLead()`, the desktop CSP has no `'self'` for images (there it means every `file:` address), and `main.js` cancels `file:` requests outside `renderer/`. Keep all three. `tests/files/Network paths.md` covers them.
- The bridge writes Markdown files and pictures only.
- **Updates:** the app says that there is one and opens the download in the browser. It never downloads or runs an installer itself, and builds the address itself instead of taking it from GitHub's answer. The file names in `updates.js` must match what electron-builder makes. The Store version only opens the Store's updates page: Windows updates it, and GitHub can be ahead of certification. `UPDATE_CHECK=1` turns the daily check on in an unpackaged app, for the tests.
- Workflows: actions are pinned to commits, and a job that installs npm packages gets no right to change the repository (`installers.yml` builds, then uploads in a job of its own). To build every installer without releasing, run the Release workflow by hand.
- **Builds are unsigned** on purpose (no certificates). Do not add signing config. The owner plans to apply to the SignPath Foundation; until it says yes, the "Code signing policy" in the README must keep saying that the downloads are not signed. A change to what the app sends or loads from the network must also go in "Privacy" in the README. The Microsoft Store package (`dist/*.appx`) is unsigned too: Microsoft signs it after review. It can't be installed directly, so it is a CI artifact (`markdown-desk-store`) and not part of GitHub releases. Its identity in `package.json` (`build.appx`) comes from Partner Center and must not change; every Store update needs a higher version.

## Behaviour to preserve (acceptance list)

1. Open folder (Ctrl+O), open file (Ctrl+Shift+O), command-line path, "Open with", second instance, drag-and-drop of a file or folder.
2. Files column: filter box, folder path (breadcrumb; the pencil turns it into a field + Go), parent-folder button, refresh, new file (Ctrl+N, adds `.md`, refuses duplicates and illegal characters), subfolders navigable. A blank file (top bar, welcome screen, or Ctrl+N with no folder) starts without a name and asks for a place at the first save; until then it is listed under "Not saved yet". Close folder (Home button in the top bar, File menu) returns to the welcome screen, which lists files with unsaved edits; the next start then opens there too. The welcome screen also lists the last five folders and files (`src/components/recent.tsx`): a folder counts when it was opened as such, not when it was browsed to. An entry that no longer exists says so and leaves the list.
3. Source: line numbers, Markdown highlighting, list continuation on Enter, Tab / Shift+Tab indent, wrap toggle (Alt+Z).
4. Preview: GFM tables, task lists, fenced code, Mermaid diagrams (one that can't be drawn stays as code, with the reason), GitHub alerts, footnotes, maths (`$…$`, `$$…$$`, `math` blocks; `$5 and $10` stays text), emoji names, front matter shown as a block, heading anchors, `[x](other.md)` opens that file in the app, a link to a folder opens the folder, a link to another kind of file says so and offers Show in folder (the app never runs it), web links open in the default browser, local images via the bridge (8 MB cap), remote images allowed.
5. Proportional scroll sync between source and preview.
6. Save (Ctrl+S), Save all (Ctrl+Alt+S), status feedback, window title `● name - Markdown Desk` when dirty.
7. Column widths, hidden columns, wrap setting, theme, last folder and file, and window size persist between runs.
8. Ctrl+1/2/3 toggle columns; at least one column always stays open; Ctrl+P quick open; double-click a divider resets it; dividers work from the keyboard.
9. Help (question mark in the top bar, native Help menu): Check for updates always answers; on its own the app asks once for each new version, and Not now skips that version. What's new opens the releases page; Report a bug and Suggest an idea open the forms in `.github/ISSUE_TEMPLATE` with only the app version and system filled in, never file names or text. The field ids in `bug.yml` must match `src/lib/links.ts`.
10. Find and replace (Ctrl+F, Ctrl+H; F3 and Shift+F3), Go to heading (Ctrl+G), bold, italic and link (Ctrl+B, Ctrl+I, Ctrl+K in the source), Print, Save as PDF (desktop; browsers do it in the print window) and Discard changes, which undo takes back. "This file" in the top bar has the ones without a place of their own.
11. The home screen's top bar has only Theme and Help; the column switch, file tools and Save appear once something is open.
12. A pasted image is saved beside the file as `name-image-1.png`, never over another file, and linked at the cursor. A file without a folder is refused with the reason.
13. Open file, drop and "Open with" also take .docx, .txt and .pdf (`src/lib/convert.ts`, loaded only then). The result is a new unsaved file; the original is only read. Pictures of a Word file stay in `Doc.images` until the first save writes them beside it, under free names. PDF structure is guessed from text sizes and positions; PDF pictures are left out.
14. The interface is in English, Spanish, French and Portuguese (Portugal), following the system unless chosen in Settings or View > Language. **Every text goes through `t()` from `src/lib/i18n.ts`**: the English text is the key, and `src/locales/*.ts` need it in all three languages (type-checked). Native menus and dialogs use `main-text.js`. Use European Portuguese ("ficheiro", "guardar", "ecrã"). Never find elements by a translated label in CSS or code.

## History

v1 used plain JS and CodeMirror 5. Its source was never pushed. v2's file logic was ported from the earlier web version of Markdown Desk; `main.js` and `preload.js` were rewritten from this document.

Not in 2.0, by decision: rename and Move to Recycle Bin (they need new bridge operations), an expandable folder tree, Kibo UI, BoardUI, affectUI, React Bits, Animate UI.

## Conventions

- Plain, specific UI wording; errors say what failed and why.
- Commits from this machine must use the owner's personal git identity, not a work address: check `git config user.email` before the first commit.

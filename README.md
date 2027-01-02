<h1>
  <img src="web/social-preview.png" alt="Markdown Desk: files, source, preview. A three-column Markdown editor for the files on your computer." width="1280">
</h1>

Markdown Desk shows a folder's Markdown files, the source and a live preview side by side. It works offline, keeps your files where they are and uploads nothing. It is free and open source. Windows is the main platform; macOS and Linux builds are also made.

- Start with a blank file and choose where to keep it when you save.
- Open a Word (.docx), PDF or text file: it is converted on your computer into a new Markdown file, and the original stays as it is.
- Use it in English, Spanish, French or Portuguese (Portugal). It follows your system, or choose one in Settings.
- Go back to a recent folder or file from the home screen.
- Resize or hide any column. Widths, the last folder and the last file come back next time.
- Unsaved drafts stay when you switch files, and closing asks before anything is lost. After a crash or a power cut they come back at the next start.
- Find and replace in a file, and jump to any heading.
- Paste an image: it is saved beside the file and linked.
- Draw Mermaid diagrams, such as flowcharts and sequence diagrams.
- Show what GitHub shows: notes and warnings (`> [!NOTE]`), footnotes, maths (`$E = mc^2$`) and emoji names (`:tada:`).
- Print the preview or save it as a PDF.
- Line endings are kept: a CRLF file is saved as CRLF.
- If another program changes the open file, it reloads, or you are asked when you have edits of your own.
- Works offline. The app only goes online for images your own Markdown links to, and to look for a new version.
- Look for updates from the Help menu. The versions from the releases page also ask GitHub once a day and tell you when there is a new one; you can turn that off in Settings. Your files are never sent (see [Privacy](#privacy)). The Microsoft Store updates its version by itself.

![Markdown Desk with the files, source and preview columns](docs/screenshot.png)

## Use it in the browser

Open **[joaoecmachado.github.io/markdown-desk](https://joaoecmachado.github.io/markdown-desk/)** in Microsoft Edge or Google Chrome on a computer. Nothing to download. Your files stay on your computer, and it works offline after the first visit. To keep it as an app, use the install icon in the address bar.

It differs from the desktop app in a few ways: New file is Alt+N, you can't go above the folder you picked, a file opened on its own needs one click to show its folder, the browser may ask for access to the folder again after a restart, and unsaved edits are kept on your computer even if you choose to leave the page: open the app again to save or discard them. Firefox and Safari can't open folders for a web page.

## Install

**On Windows, get it from the [Microsoft Store](https://apps.microsoft.com/detail/9nxr58hdrtnn).** Microsoft signs that version, so there is no warning about an unknown publisher, and it updates itself. A new version can reach the Store a few days after it appears here.

Or download it from GitHub:

| System | Download version 2.5.0 |
| --- | --- |
| Windows, installs the app | [Markdown-Desk-Setup-2.5.0.exe](https://github.com/joaoecmachado/markdown-desk/releases/download/v2.5.0/Markdown-Desk-Setup-2.5.0.exe) |
| Windows, runs without installing | [Markdown-Desk-Portable-2.5.0.exe](https://github.com/joaoecmachado/markdown-desk/releases/download/v2.5.0/Markdown-Desk-Portable-2.5.0.exe) |
| Linux | [Markdown.Desk-2.5.0.AppImage](https://github.com/joaoecmachado/markdown-desk/releases/download/v2.5.0/Markdown.Desk-2.5.0.AppImage) |
| Linux (Debian, Ubuntu) | [markdown-desk_2.5.0_amd64.deb](https://github.com/joaoecmachado/markdown-desk/releases/download/v2.5.0/markdown-desk_2.5.0_amd64.deb) |
| macOS (Apple silicon), not tested | [Markdown.Desk-2.5.0-arm64.dmg](https://github.com/joaoecmachado/markdown-desk/releases/download/v2.5.0/Markdown.Desk-2.5.0-arm64.dmg) |

These files are also on the [release page](https://github.com/joaoecmachado/markdown-desk/releases/latest), under **Assets**. The "Source code" files there contain the code, not the app.

These downloads are not signed, so Windows SmartScreen warns about an unknown publisher. Choose **More info**, then **Run anyway**. If that button is missing, right-click the file, choose **Properties**, tick **Unblock** and run it again. On a work computer, ask IT first.

If you would rather not run an unsigned download, use the Microsoft Store version or run the app from source (below).

## Support the project

Markdown Desk is free and open source, with no ads and no tracking. If it is useful to you, you can buy me a coffee. It helps me to keep working on fixes and new features. Thank you.

<a href="https://buymeacoffee.com/joaoecmachado"><img src="docs/coffee.svg" alt="Buy me a coffee" width="420"></a>

## Shortcuts

On macOS, use Cmd in place of Ctrl.

| Keys | What happens |
| --- | --- |
| Ctrl+O, Ctrl+Shift+O | Open a folder, open a file |
| Ctrl+P | Quick open: find a file in this folder |
| Ctrl+N | New file in this folder, or a blank file when no folder is open |
| Ctrl+S, Ctrl+Alt+S | Save, save all |
| Ctrl+1, Ctrl+2, Ctrl+3 | Show or hide Files, Source, Preview |
| Ctrl+F, Ctrl+H | Find, replace in this file |
| F3, Shift+F3 | Next, previous match |
| Ctrl+G | Go to a heading |
| Ctrl+B, Ctrl+I, Ctrl+K | Bold, italic, link |
| F10 | Open the menus (Windows and Linux desktop) |
| Alt+Z | Wrap long lines |
| Tab, Shift+Tab | Indent, outdent |
| Arrow keys on a divider | Resize; double-click resets |

## Feedback

[Report a bug](https://github.com/joaoecmachado/markdown-desk/issues/new?template=bug.yml) or [suggest an idea](https://github.com/joaoecmachado/markdown-desk/issues/new?template=idea.yml). Both need a free GitHub account, and what you send is public. In the web version, the links are also under the question mark in the top bar.

## Privacy

Markdown Desk has no account, no ads and no tracking, and it never uploads your files. Settings, recent files and copies of unsaved edits stay on your computer.

It goes online only for these things:

- **Images on the web.** If a Markdown file links to an image on a website, the preview loads it from there. That website sees what any website sees when you visit it: your IP address, language and type of system.
- **Updates.** The versions from the releases page ask GitHub once a day whether there is a new version, and when you choose Check for updates. GitHub sees your IP address, the name of the app and your system's language, and nothing about your files. To turn the daily check off, open Settings and clear "Look for updates once a day". The Microsoft Store version never asks GitHub.
- **The web version.** It is a page on GitHub Pages, so your browser loads it, and its updates, from GitHub.

Links you choose, such as What's new or Report a bug, open in your browser. GitHub's own [privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) covers what it does with visits.

## Code signing policy

The Windows downloads on GitHub are **not signed yet**. We plan to apply to the [SignPath Foundation](https://signpath.org), which signs open source software for free. This is how signing will work if the project is accepted:

- Only installers built by GitHub Actions from the code in this repository will be signed, never a file built on someone's computer.
- Committer, reviewer and approver: [joaoecmachado](https://github.com/joaoecmachado), who approves each release by hand.
- What the app sends over the network is described under [Privacy](#privacy).

The Microsoft Store version is signed by Microsoft.

## Run from source

Needs Node.js 22 or later.

```
npm install
npm start                       # builds the page if needed, then opens the app
npm start -- "C:\path\file.md"  # open a file or folder straight away
npm run dev                     # with hot reload
npm test                        # unit tests
npm run build                   # needed before the smoke test
npm run test:smoke              # drives the real app
npm run dist                    # installers for this system, into dist/
npm run build:web               # the web version for Edge and Chrome, into dist-web/
npm run test:web                # drives the web version in Chrome
```

## Credits

MIT licensed. Built with Electron, React, [shadcn/ui](https://ui.shadcn.com) (MIT, components copied into `src/components/ui`), Radix UI, CodeMirror 6, marked, DOMPurify, Shiki, Mermaid, KaTeX, gemoji, Sonner, NumberFlow and Lucide. The Geist fonts are under the SIL Open Font License. The licences of everything bundled are in `renderer/licenses.md` after a build.

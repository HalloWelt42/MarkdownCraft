# MarkdownCraft

A wiki made of plain Markdown files, with handwriting. On the iPad you write with the pen right on the page: fountain
pen, pencil, marker, eraser, lasso and shapes are in the bar above the sheet, and your hand may rest on the screen.

![Handwritten note on the iPad with the pen](docs/bilder/en/01-ipad-handschrift.png)

| | |
|---|---|
| ![A page with headings, lists and a table on the iPad](docs/bilder/en/02-ipad-text.png) | ![The same kind of page on a computer in dark mode](docs/bilder/en/03-rechner-dunkel.png) |

[Deutsch](README.de.md)

MarkdownCraft comes in two editions:

- **MarkdownCraft Basic** runs entirely in the browser, with nothing to install:
  [hallowelt42.github.io/MarkdownCraft](https://hallowelt42.github.io/MarkdownCraft/)
- **MarkdownCraft Pro** adds a sync service on your own server and an app for the Mac. This repository holds the source
  of both.

## Features

- **Writing:** headings, lists, tasks, tables, quotes, callouts, code with highlighting, formulas, diagrams and images,
  all saved as plain Markdown that any other program can read
- **Wiki:** pages with subpages, wiki links between pages, terms that redirect links in one place, tags and properties
- **Handwriting:** notes written with the pen, sheets and stacks, notebooks with pages, handwriting inside pages; the
  hand may rest on the screen while you write
- **Painting and drawing:** a canvas with brushes, layers, masks, shapes, guides and grids, with separate handling for
  pen and mouse; the German handbook "Malen und Konstruieren" (652 pages) is built into the help and
  [free to download](https://hallowelt42.github.io/en/buecher/) as PDF and EPUB
- **Storage:** workspaces in the browser or in a folder on your computer, single documents without a workspace
- **Offline:** once opened, the app starts and saves without a network
- **Export:** PDF, PNG, HTML, Markdown and ZIP, or hand a page to another app through the system's share sheet
- **Help built in:** every feature is explained in the app, mostly with an example you can try on the spot
- **Display:** light, dark or following the system, adjustable text size, German and English

![Start page](docs/bilder/en/04-startseite.png)

## MarkdownCraft Pro

Pro keeps every workspace on your own server. Each change reaches all open devices within seconds, and switching
between devices never ends in a conflict, because the sync service is the only one that writes and merges changes line
by line. Workspaces live in a folder on the server, for example a folder on a NAS. The app for the Mac uses the same
workspaces and works without a network as well.

## Getting started

Basic in the browser, for development:

```bash
git clone https://github.com/HalloWelt42/MarkdownCraft.git
cd MarkdownCraft
npm ci
tools/zeichnung-holen.sh            # fetches the bundled drawing app at a fixed version
npm run dev:web                     # Basic at http://localhost:1474/MarkdownCraft/
```

Pro with Docker (web app and sync service, built from this source):

```bash
cp dienst/.env.beispiel dienst/.env   # fill in
docker compose up -d --build          # then at http://<server>:8597
```

Put a proxy with HTTPS and a login in front of it before you reach it from outside your network.

The app for the Mac, as an app and a DMG in `src-tauri/target/release/bundle/`:

```bash
npm run paket
```

Checks: `npm run check`, `npm test`, and `pytest` in `dienst/`. The file format is described in
[docs/FORMAT.md](docs/FORMAT.md).

---

## License

**Non-commercial use** - See [LICENSE](LICENSE)

Allowed: private use, installation, personal modifications, sharing with attribution

Not allowed: commercial use, selling, inclusion in commercial products

---

## Support

MarkdownCraft is a private hobby project. No tracking, no ads, no compromises.

If you like the project, you can give it a star on GitHub - or support it directly here:

[![Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/HalloWelt42)

**Crypto:**

| Coin | Address |
|------|---------|
| BTC | `bc1qnd599khdkv3v3npmj9ufxzf6h4fzanny2acwqr` |
| DOGE | `DL7tuiYCqm3xQjMDXChdxeQxqUGMACn1ZV` |
| ETH | `0x8A28fc47bFFFA03C8f685fa0836E2dBe1CA14F27` |

Copyright (c) 2025-2026 HalloWelt42

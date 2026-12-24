# Page Turner

A novel served as a realistic book with pages you can turn. Static site, no backend.

The chapters are placeholder text for now, so that the reader can be built and tested before the novel is written.

## Run

Needs Node 20.19 or newer.

```
npm install
npm run dev
```

Then open the address it prints (normally http://localhost:5173).

## Read

| Action | How |
| --- | --- |
| Turn a page | Click a page edge, drag or swipe, or use the left and right arrow keys, Page Up/Down or Space |
| Jump | Contents page, chapter list (`C`), or the progress slider; `Home` and `End` go to the covers |
| Text size | The two A buttons, or `+` and `-` |
| Night mode | Moon button, or `N` |
| Page-turn sound | Speaker button, or `S` (off by default) |

Your place and settings are saved in the browser. If your system asks for reduced motion, pages fade instead of flipping.

## Edit the book

No code needed. With `npm run dev` running, saved changes show up straight away.

- `content/chapters/01.md`, `02.md`, ... hold one chapter each, in file-name order. Add or remove files freely.
- `content/book.json` holds the title, author, blurb and the notes in the front of the book.

Each chapter starts with `# Chapter title`, followed by paragraphs separated by blank lines. Also supported: `*italic*`, `**bold**`, `> quotation` for letters and notes, `## Subheading`, and `***` on its own line for a scene break. Write `\*` for a literal asterisk. Other markdown, such as lists, links and images, is shown as plain text.

`npm run words` counts the words.

## Build and deploy

```
npm run build
npm run preview
```

Every push to `main` is published to GitHub Pages by `.github/workflows/deploy.yml`.

To host it elsewhere: the site is written to `dist/`. Upload that folder to any static host (GitHub Pages, Netlify, Cloudflare Pages, an ordinary web server). It uses relative URLs, so a sub-folder works too. It has to be served over HTTP; opening `index.html` from disk does not work.

## Test

```
npx playwright install chromium
npm test
```

The tests build the site and check it at 1440x900, 1024x768 and 390x844: the text on the pages matches the chapter files exactly, nothing overflows at any text size, and turning, jumping, resizing and reloading work. Failure messages do not quote the story.

## How it works

- `src/content.ts` reads the markdown.
- `src/pages.ts` fills pages by measuring the rendered text.
- `src/flip.ts` bends and turns the pages with CSS 3D transforms.
- `src/input.ts`, `src/controls.ts` and `src/layout.ts` handle input, the toolbar and page geometry.

The font is EB Garamond (SIL Open Font License), bundled from the `@fontsource/eb-garamond` package.

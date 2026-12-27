import { emblem } from './art';
import { book, chapters, strings, type Block } from './content';
import { h } from './dom';
import type { Layout } from './layout';
import type { Position } from './store';

/** Sections before and after the chapters, which are numbered 0, 1, 2, ... */
export const SECTION = { cover: -10, title: -9, colophon: -8, contents: -7, end: 9000, back: 9001 };

export interface Page {
  kind: 'cover' | 'endpaper' | 'title' | 'colophon' | 'contents' | 'text' | 'blank' | 'back';
  /** Where this page starts, or null for pages without content of their own. */
  position: Position | null;
  /** Printed page number, for chapter pages only. */
  number: number | null;
  /** Covers are stiff boards; everything else bends. */
  hard: boolean;
  el: HTMLElement;
}

export interface Pagination {
  pages: Page[];
  /** Number of numbered pages. */
  total: number;
}

const makePage = (
  kind: Page['kind'],
  position: Position | null,
  ...children: (Node | false)[]
): Page => ({
  kind,
  position,
  number: null,
  hard: kind === 'cover' || kind === 'back' || kind === 'endpaper',
  el: h('div', `page page-${kind}`, {}, ...children),
});

/** Renders characters [from, to) of a block. */
function renderPiece(block: Block, id: string, from: number, to: number): HTMLElement {
  const el = h(block.kind === 'heading' ? 'h3' : 'p', `b-${block.kind}`, {
    'data-block': id,
    'data-from': String(from),
  });
  if (from > 0) el.classList.add('is-continued');
  if (to < block.text.length) el.classList.add('continues');
  let at = 0;
  for (const run of block.runs) {
    const text = run.text.slice(Math.max(0, from - at), Math.max(0, to - at));
    at += run.text.length;
    if (!text) continue;
    let node: Node = document.createTextNode(text);
    if (run.em) node = h('em', '', {}, node);
    if (run.strong) node = h('strong', '', {}, node);
    el.append(node);
  }
  return el;
}

/** Offsets at which a block may be broken across pages: the start of each word. */
function wordStarts(text: string): number[] {
  const starts: number[] = [];
  for (const match of text.matchAll(/\s+(?=\S)/g)) starts.push(match.index + match[0].length);
  return starts;
}

/** Largest index for which test() holds, or -1. Assumes true values come first. */
function lastWhere(count: number, test: (i: number) => boolean): number {
  let low = -1;
  let high = count;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (test(mid)) low = mid;
    else high = mid;
  }
  return low;
}

/** Lays content out in a hidden page and moves on to a new page whenever it is full. */
class Flow {
  readonly pages: Page[] = [];
  private flow!: HTMLElement;

  constructor(
    private host: HTMLElement,
    private kind: 'contents' | 'text',
    private section: number,
  ) {
    this.next(0);
  }

  private next(offset: number): void {
    this.flow = h('div', 'flow');
    const page = makePage(this.kind, [this.section, offset], this.flow);
    page.el.classList.add('is-right');
    this.pages.push(page);
    this.host.replaceChildren(page.el);
  }

  private get lineHeight(): number {
    return parseFloat(getComputedStyle(this.flow).lineHeight);
  }

  private fits(): boolean {
    const { flow } = this;
    const last = flow.lastElementChild;
    if (!last) return true;
    const overhang = last.getBoundingClientRect().bottom - flow.getBoundingClientRect().bottom;
    return overhang < 0.5 && flow.scrollHeight <= flow.clientHeight;
  }

  /** True when the page holds something other than a chapter opening. */
  private get hasText(): boolean {
    return !!this.flow.querySelector(':scope > :not(.opening, .contents-title)');
  }

  addWhole(el: HTMLElement, offset: number): void {
    this.flow.append(el);
    if (this.fits() || !this.hasText || this.flow.childElementCount === 1) return;
    el.remove();
    this.next(offset);
    this.flow.append(el);
  }

  addBlock(block: Block, id: string): void {
    const end = block.text.length;
    const starts = wordStarts(block.text);
    let from = 0;
    for (;;) {
      let piece = renderPiece(block, id, from, end);
      this.flow.append(piece);
      if (this.fits()) return;

      const attempt = (to: number, maxHeight = Infinity) => {
        const candidate = renderPiece(block, id, from, to);
        piece.replaceWith(candidate);
        piece = candidate;
        return this.fits() && piece.clientHeight <= maxHeight + 0.5;
      };
      const line = this.lineHeight;
      let cuts = starts.filter((s) => s > from);
      let best = lastWhere(cuts.length, (i) => attempt(cuts[i]));

      // Avoid leaving a single line of a paragraph alone on either page.
      if (best >= 0 && this.hasText) {
        attempt(cuts[best]);
        // clientHeight leaves out the half-line gap around quotations.
        const lines = Math.round(piece.clientHeight / line);
        const rest = renderPiece(block, id, cuts[best], end);
        piece.replaceWith(rest);
        piece = rest;
        const restLines = Math.round(rest.clientHeight / line);
        if (restLines === 1 && lines >= 3) {
          best = lastWhere(best, (i) => attempt(cuts[i], (lines - 1) * line));
        } else if ((lines === 1 || restLines === 1) && this.flow.childElementCount > 1) {
          best = -1;
        }
      }

      if (best < 0 && this.flow.childElementCount > 1) {
        piece.remove();
        this.next(block.start + from);
        continue;
      }
      if (best < 0) {
        // A single "word" longer than a page: break it between characters.
        cuts = [];
        for (let i = from + 1; i < end; i++) cuts.push(i);
        best = Math.max(0, lastWhere(cuts.length, (i) => attempt(cuts[i])));
      }
      attempt(cuts[best]);
      from = cuts[best];
      this.next(block.start + from);
    }
  }
}

function chapterPages(host: HTMLElement, index: number): Page[] {
  const chapter = chapters[index];
  const flow = new Flow(host, 'text', index);
  flow.addWhole(
    h(
      'header',
      'opening',
      {},
      h('p', 'opening-label', {}, strings.chapter(index)),
      h('h2', 'opening-title', { 'data-chapter-title': String(index) }, chapter.title),
    ),
    0,
  );
  chapter.blocks.forEach((block, i) => {
    const id = `${index}:${i}`;
    if (block.kind === 'break') {
      // A page that opens with a break is remembered by the words after it, because
      // at another text size the break itself may sit at the foot of the page before.
      flow.addWhole(h('div', 'b-break', { role: 'separator' }), block.start + 1);
    } else if (block.kind === 'heading') {
      flow.addWhole(renderPiece(block, id, 0, block.text.length), block.start);
    } else {
      flow.addBlock(block, id);
    }
  });
  return flow.pages;
}

function contentsPages(host: HTMLElement): Page[] {
  const flow = new Flow(host, 'contents', SECTION.contents);
  flow.addWhole(h('h2', 'contents-title', {}, strings.contents), 0);
  chapters.forEach((chapter, i) => {
    flow.addWhole(
      h(
        'button',
        'contents-entry',
        { type: 'button', 'data-goto': String(i) },
        h('span', 'contents-number', {}, String(i + 1)),
        h('span', 'contents-name', {}, chapter.title),
        // Three digits hold the space until the real number is known.
        h('span', 'contents-page', {}, '000'),
      ),
      i + 1,
    );
  });
  return flow.pages;
}

/** Shrinks the text of a fixed page until all of it fits. */
function shrinkToFit(host: HTMLElement, page: Page): Page {
  page.el.classList.add('is-right');
  host.replaceChildren(page.el);
  const box = page.el.querySelector<HTMLElement>('.fit')!;
  for (let scale = 1; scale > 0.3; scale -= 0.04) {
    box.style.setProperty('--fit', scale.toFixed(2));
    if (box.scrollHeight <= box.clientHeight && box.scrollWidth <= box.clientWidth) break;
  }
  return page;
}

const paragraphs = (texts: string[]) => texts.map((text) => h('p', '', {}, text));

function coverPage(): Page {
  return makePage(
    'cover',
    [SECTION.cover, 0],
    h(
      'div',
      'cover-art fit',
      {},
      emblem('cover-emblem'),
      h('h1', 'cover-title', {}, book.title),
      h('p', 'cover-author', {}, book.author),
    ),
  );
}

function titlePage(): Page {
  return makePage(
    'title',
    [SECTION.title, 0],
    h(
      'div',
      'title-block fit',
      {},
      h('h1', 'title-name', {}, book.title),
      h('p', 'title-kicker', {}, book.kicker),
      emblem('title-emblem', false),
      h('p', 'title-author', {}, book.author),
    ),
  );
}

function colophonPage(): Page {
  return makePage(
    'colophon',
    [SECTION.colophon, 0],
    h(
      'div',
      'colophon fit',
      {},
      !!book.epigraph && h('p', 'epigraph', {}, book.epigraph),
      h('div', 'colophon-notes', {}, ...paragraphs(book.colophon)),
    ),
  );
}

function backCoverPage(): Page {
  return makePage(
    'back',
    [SECTION.back, 0],
    h(
      'div',
      'back-art fit',
      {},
      h('p', 'back-title', {}, book.title),
      h('div', 'back-blurb', {}, ...paragraphs(book.blurb)),
      emblem('back-emblem', false),
    ),
  );
}

/** Builds every page of the book for the current layout. */
export function paginate(host: HTMLElement, layout: Layout): Pagination {
  const fixed = (page: Page) => shrinkToFit(host, page);
  const contents = contentsPages(host);
  const pages: Page[] = [fixed(coverPage())];
  if (layout.double) pages.push(makePage('endpaper', null));
  pages.push(fixed(titlePage()), fixed(colophonPage()), ...contents);

  const firstPage: number[] = [];
  let number = 0;
  chapters.forEach((chapter, index) => {
    firstPage.push(number + 1);
    chapterPages(host, index).forEach((page, i) => {
      page.number = ++number;
      page.el.append(h('p', 'folio', {}, String(number)));
      if (i > 0) {
        page.el.append(
          h('p', 'running running-book', {}, book.title),
          h('p', 'running running-chapter', {}, chapter.title),
        );
      }
      pages.push(page);
    });
  });
  for (const page of contents) {
    page.el.querySelectorAll<HTMLElement>('[data-goto]').forEach((entry) => {
      const first = firstPage[Number(entry.dataset.goto)];
      entry.querySelector('.contents-page')!.textContent = String(first);
    });
  }

  if (layout.double) {
    // Sheets have two sides, so the endpaper must land on a right-hand page.
    if (pages.length % 2) pages.push(makePage('blank', [SECTION.end, 0]));
    pages.push(makePage('endpaper', null));
  }
  pages.push(fixed(backCoverPage()));
  host.replaceChildren();

  if (layout.double) {
    pages.forEach((page, i) => {
      page.el.classList.remove('is-right');
      page.el.classList.add(i % 2 ? 'is-left' : 'is-right');
    });
  }
  return { pages, total: number };
}

export const comparePositions = (a: Position, b: Position) => a[0] - b[0] || a[1] - b[1];

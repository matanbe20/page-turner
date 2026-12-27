import enMeta from '../content/book.json';
import heMeta from '../content/he/book.json';
import { STRINGS, type Lang, type Strings } from './i18n';
import type { Position } from './store';

export interface Run {
  text: string;
  em: boolean;
  strong: boolean;
}

export interface Block {
  kind: 'p' | 'quote' | 'heading' | 'break';
  runs: Run[];
  /** Plain text of all runs joined together. */
  text: string;
  /** Position of this block inside its chapter, in characters. */
  start: number;
}

export interface Chapter {
  title: string;
  blocks: Block[];
  length: number;
}

export interface BookMeta {
  title: string;
  author: string;
  kicker: string;
  epigraph: string;
  colophon: string[];
  blurb: string[];
}

type Files = Record<string, string>;

const enFiles: Files = import.meta.glob('/content/chapters/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const heFiles: Files = import.meta.glob('/content/he/chapters/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** Parses *emphasis*, **strong** (also with underscores) and \-escapes. */
function parseInline(source: string): Run[] {
  const runs: Run[] = [];
  let em = false;
  let strong = false;
  let buffer = '';
  const flush = () => {
    if (buffer) runs.push({ text: buffer, em, strong });
    buffer = '';
  };
  const isWord = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);
  const isSpace = (c: string | undefined) => !c || /\s/.test(c);

  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === '\\' && /[\\*_#>`-]/.test(source[i + 1] ?? '')) {
      buffer += source[++i];
      continue;
    }
    if (c === '*' || c === '_') {
      const size = source[i + 1] === c ? 2 : 1;
      const before = source[i - 1];
      const after = source[i + size];
      const isOpen = size === 2 ? strong : em;
      const insideWord = c === '_' && isWord(before) && isWord(after);
      const canToggle = isOpen
        ? !isSpace(before)
        : !isSpace(after) && source.indexOf(c.repeat(size), i + size) !== -1;
      if (canToggle && !insideWord) {
        flush();
        if (size === 2) strong = !strong;
        else em = !em;
        i += size - 1;
        continue;
      }
      buffer += c.repeat(size);
      i += size - 1;
      continue;
    }
    buffer += c;
  }
  flush();
  return runs;
}

function parseChapter(source: string, index: number): Chapter {
  let title = `Chapter ${index + 1}`;
  let titled = false;
  let start = 0;
  const blocks: Block[] = [];
  const add = (kind: Block['kind'], markdown: string) => {
    const runs = kind === 'break' ? [] : parseInline(markdown.replace(/\s+/g, ' ').trim());
    const text = runs.map((r) => r.text).join('');
    if (kind !== 'break' && !text) return;
    blocks.push({ kind, runs, text, start });
    start += text.length + 1;
  };

  const chunks = source
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*\n+/);
  for (const raw of chunks) {
    let chunk = raw.trim();
    if (!chunk) continue;
    const heading = /^(#{1,6})[ \t]+(.+?)[ \t]*(?:\n|$)/.exec(chunk);
    if (heading) {
      if (!titled && heading[1].length === 1) {
        title = parseInline(heading[2]).map((r) => r.text).join('');
        titled = true;
      } else {
        add('heading', heading[2]);
      }
      chunk = chunk.slice(heading[0].length).trim();
      if (!chunk) continue;
    }
    if (/^([*_-])(?:[ \t]*\1){2,}$/.test(chunk)) add('break', '');
    else if (/^>/.test(chunk)) {
      const inner = chunk.replace(/^>[ \t]?/gm, '');
      for (const part of inner.split(/\n[ \t]*\n+/)) add('quote', part);
    } else add('p', chunk);
  }
  return { title, blocks, length: start };
}

interface Edition {
  book: BookMeta;
  chapters: Chapter[];
}

const edition = (book: BookMeta, files: Files): Edition => ({
  book,
  chapters: Object.keys(files)
    .sort()
    .map((path, i) => parseChapter(files[path], i)),
});

export const EDITIONS: Record<Lang, Edition> = {
  en: edition(enMeta, enFiles),
  he: edition(heMeta, heFiles),
};

/** The edition being read. These change together, through useLanguage(). */
export let { book, chapters } = EDITIONS.en;
export let strings: Strings = STRINGS.en;

export function useLanguage(lang: Lang): void {
  ({ book, chapters } = EDITIONS[lang]);
  strings = STRINGS[lang];
}

/**
 * The same place in another edition. Translations match paragraph for paragraph,
 * so this finds the same paragraph, and the same share of the way through it.
 */
export function samePlace([section, offset]: Position, from: Lang, to: Lang): Position {
  const source = EDITIONS[from].chapters[section]?.blocks;
  const target = EDITIONS[to].chapters[section]?.blocks;
  if (!source?.length || !target?.length) return [section, offset];
  let index = 0;
  while (index + 1 < source.length && source[index + 1].start <= offset) index++;
  const { start, text } = source[index];
  const match = target[Math.min(index, target.length - 1)];
  const share = (offset - start) / (text.length + 1);
  return [section, match.start + Math.floor(share * (match.text.length + 1))];
}

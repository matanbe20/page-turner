import '@fontsource/eb-garamond/400.css';
import '@fontsource/eb-garamond/400-italic.css';
import '@fontsource/eb-garamond/600.css';
import '@fontsource/eb-garamond/600-italic.css';
import './style.css';
import { book, chapters } from './content';
import { Controls } from './controls';
import { BookView } from './flip';
import { attachInput } from './input';
import { computeLayout, TEXT_SCALES, type Layout } from './layout';
import { comparePositions, paginate, SECTION, type Pagination } from './pages';
import { playPageTurn } from './sound';
import { loadSettings, saveSettings, type Position } from './store';

const root = document.documentElement;
const stage = document.querySelector<HTMLElement>('#stage')!;
const live = document.querySelector<HTMLElement>('#live')!;

const settings = loadSettings();
settings.size = Math.max(0, Math.min(settings.size, TEXT_SCALES.length - 1));

let layout: Layout;
let pagination: Pagination = { pages: [], total: 0 };

const view = new BookView({
  onTurn: () => settings.sound && playPageTurn(),
  onChange: () => {
    settings.position = positionOf(view.current) ?? settings.position;
    saveSettings(settings);
    describe(true);
  },
});
stage.append(view.el);

function positionOf(index: number): Position | undefined {
  return view.pagesIn(index).find((page) => page.position)?.position ?? undefined;
}

/** The page that contains a position: the last one that starts at or before it. */
function pageAt(position: Position): number {
  let found = 0;
  pagination.pages.forEach((page, i) => {
    if (page.position && comparePositions(page.position, position) <= 0) found = i;
  });
  return found;
}

function goToPosition(position: Position): void {
  view.goTo(view.viewOfPage(pageAt(position)));
}

/** Lays the whole book out again. The reader's place is kept as a position in the text. */
function rebuild(): void {
  layout = computeLayout(settings.size, root);
  pagination = paginate(view.measure, layout);
  view.setPages(pagination.pages, layout, pageAt(settings.position));
  describe(false);
}

function describe(announce: boolean): void {
  const pages = view.pagesIn(view.current);
  const numbers = pages.flatMap((page) => page.number ?? []);
  const position = positionOf(view.current) ?? settings.position;
  const chapter = chapters[position[0]];
  let place: string;
  if (numbers.length) {
    place = `${numbers.join('–')} of ${pagination.total}`;
  } else {
    const names: Partial<Record<string, string>> = {
      cover: 'Cover',
      title: 'Title page',
      colophon: 'Title page',
      contents: 'Contents',
      back: 'Back cover',
    };
    place = pages.map((page) => names[page.kind]).filter(Boolean).pop() ?? '';
  }
  const lastNumber = numbers[numbers.length - 1] ?? (position[0] >= SECTION.end ? pagination.total : 0);
  controls.update({
    settings,
    place,
    chapter: chapter ? position[0] : -1,
    percent: pagination.total ? Math.round((100 * lastNumber) / pagination.total) : 0,
    view: view.current,
    lastView: view.lastView,
  });
  if (announce) live.textContent = chapter ? `${chapter.title}, page ${place}` : place;
}

function setSize(size: number): void {
  const next = Math.max(0, Math.min(size, TEXT_SCALES.length - 1));
  if (next === settings.size) return;
  settings.size = next;
  saveSettings(settings);
  rebuild();
}

function applyTheme(): void {
  root.dataset.theme = settings.theme;
  document
    .querySelector('meta[name="theme-color"]')!
    .setAttribute('content', settings.theme === 'night' ? '#101514' : '#a9b3ae');
}

const actions = {
  next: () => void view.step(1),
  previous: () => void view.step(-1),
  first: () => view.goTo(0),
  last: () => view.goTo(view.lastView),
  goToView: (index: number) => view.goTo(index),
  goToChapter: (index: number) => goToPosition([index, 0]),
  larger: () => setSize(settings.size + 1),
  smaller: () => setSize(settings.size - 1),
  toggleTheme: () => {
    settings.theme = settings.theme === 'night' ? 'day' : 'night';
    applyTheme();
    saveSettings(settings);
    describe(false);
  },
  toggleSound: () => {
    settings.sound = !settings.sound;
    saveSettings(settings);
    if (settings.sound) playPageTurn();
    describe(false);
  },
  toggleChapters: () => controls.toggleChapters(),
};
export type Actions = typeof actions;

const controls = new Controls(document.querySelector<HTMLElement>('#toolbar')!, actions);

async function start(): Promise<void> {
  document.title = book.title;
  applyTheme();
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  view.reducedMotion = motion.matches;
  motion.addEventListener('change', () => {
    view.finish();
    view.reducedMotion = motion.matches;
  });

  // Text must be measured in the real font. Asking for the actual text loads
  // exactly the character sets that the book uses.
  const sample = [
    ...new Set(JSON.stringify(book) + chapters.map((c) => c.title + c.blocks.map((b) => b.text).join('')).join('')),
  ].join('');
  await Promise.all(
    ['400', 'italic 400', '600', 'italic 600'].map((style) =>
      document.fonts.load(`${style} 20px "EB Garamond"`, sample).catch(() => []),
    ),
  );

  rebuild();
  attachInput(stage, view, () => layout, actions);
  root.classList.add('is-ready');

  let timer = 0;
  let size = `${root.clientWidth}x${root.clientHeight}`;
  addEventListener('resize', () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      const now = `${root.clientWidth}x${root.clientHeight}`;
      if (now === size) return;
      size = now;
      rebuild();
    }, 120);
  });
}

void start();

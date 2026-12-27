import { chapters, strings } from './content';
import { fromHtml, h } from './dom';
import type { Strings } from './i18n';
import { TEXT_SCALES } from './layout';
import type { Actions } from './main';
import type { Settings } from './store';

const ICONS = {
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4l1.4-1.4M17 7l1.4-1.4"/>',
  sound: '<path d="M4 10v4h3.5L12 18V6L7.5 10zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>',
  mute: '<path d="M4 10v4h3.5L12 18V6L7.5 10zM16 10l4 4M20 10l-4 4"/>',
  left: '<path d="M14.5 5 8 12l6.5 7"/>',
  right: '<path d="M9.5 5 16 12l-6.5 7"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
};

const icon = (name: keyof typeof ICONS) =>
  fromHtml(
    `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`,
  );

/** Names of the strings that are plain text. */
type Label = { [K in keyof Strings]: Strings[K] extends string ? K : never }[keyof Strings];


export interface State {
  settings: Settings;
  place: string;
  /** Index of the current chapter, or -1 outside the chapters. */
  chapter: number;
  percent: number;
  view: number;
  lastView: number;
}

export class Controls {
  private place = h('span', 'place');
  private slider = h('input', 'slider', { type: 'range', min: '0', step: '1' });
  private smaller: HTMLButtonElement;
  private larger: HTMLButtonElement;
  private theme: HTMLButtonElement;
  private sound: HTMLButtonElement;
  private previous: HTMLButtonElement;
  private next: HTMLButtonElement;
  private language = h('span', 'language');
  private panel = h('dialog', 'panel');
  private panelTitle = h('h2');
  private list = h('div', 'panel-list');
  private entries: HTMLButtonElement[] = [];
  private labels: [el: HTMLElement, label: Label][] = [];

  constructor(
    private host: HTMLElement,
    private actions: Actions,
  ) {
    const button = (className: string, label: Label, onClick: () => void, ...content: Node[]) => {
      const el = h('button', className, { type: 'button' }, ...content);
      el.addEventListener('click', onClick);
      this.labels.push([el, label]);
      return el;
    };
    this.smaller = button('tool', 'smaller', actions.smaller, h('span', 'letter small-a'));
    this.larger = button('tool', 'larger', actions.larger, h('span', 'letter large-a'));
    this.theme = button('tool', 'night', actions.toggleTheme);
    this.sound = button('tool', 'sound', actions.toggleSound);
    this.previous = button('arrow arrow-previous', 'previous', actions.previous, icon('left'));
    this.next = button('arrow arrow-next', 'next', actions.next, icon('right'));
    this.slider.addEventListener('change', () => actions.goToView(Number(this.slider.value)));

    this.panel.append(
      h(
        'div',
        'panel-head',
        {},
        this.panelTitle,
        button('tool', 'close', () => this.panel.close(), icon('close')),
      ),
      this.list,
    );
    this.panel.addEventListener('click', (event) => {
      if (event.target === this.panel) this.panel.close();
    });

    host.setAttribute('role', 'toolbar');
    host.append(
      button('tool tool-chapters', 'chapters', actions.toggleChapters, icon('list')),
      h('div', 'progress', {}, this.slider, this.place),
      this.smaller,
      this.larger,
      this.theme,
      this.sound,
      button('tool', 'otherLanguage', actions.toggleLanguage, this.language),
    );
    document.body.append(this.previous, this.next, this.panel);
    this.translate();
  }

  /** Puts every label into the current language. */
  translate(): void {
    for (const [el, label] of this.labels) {
      el.setAttribute('aria-label', strings[label]);
      el.title = strings[label];
    }
    this.host.setAttribute('aria-label', strings.toolbar);
    this.slider.setAttribute('aria-label', strings.slider);
    this.panel.setAttribute('aria-label', strings.chapters);
    this.panelTitle.textContent = strings.chapters;
    this.language.textContent = strings.otherLanguageShort;
    this.host.querySelectorAll('.letter').forEach((el) => (el.textContent = strings.letter));

    this.entries = chapters.map((chapter, i) => {
      const entry = h(
        'button',
        'panel-entry',
        { type: 'button', 'data-chapter': String(i) },
        h('span', 'panel-number', {}, String(i + 1)),
        h('span', 'panel-name', {}, chapter.title),
      );
      entry.addEventListener('click', () => {
        this.panel.close();
        this.actions.goToChapter(i);
      });
      return entry;
    });
    this.list.replaceChildren(...this.entries);
  }

  toggleChapters(): void {
    if (this.panel.open) {
      this.panel.close();
      return;
    }
    this.panel.showModal();
    const current = this.entries.find((entry) => entry.hasAttribute('aria-current'));
    (current ?? this.entries[0])?.focus();
  }

  update(state: State): void {
    const { settings, place, chapter, percent, view, lastView } = state;
    this.place.textContent = place + (chapter >= 0 ? ` · ${percent}%` : '');
    this.slider.max = String(lastView);
    this.slider.value = String(view);
    this.slider.setAttribute(
      'aria-valuetext',
      chapter >= 0 ? strings.spoken(strings.chapter(chapter), place) : place,
    );
    this.slider.style.setProperty('--done', `${(100 * view) / Math.max(1, lastView)}%`);
    this.smaller.disabled = settings.size === 0;
    this.larger.disabled = settings.size === TEXT_SCALES.length - 1;
    this.previous.disabled = view === 0;
    this.next.disabled = view === lastView;
    const night = settings.theme === 'night';
    this.theme.replaceChildren(icon(night ? 'sun' : 'moon'));
    this.theme.setAttribute('aria-pressed', String(night));
    this.sound.replaceChildren(icon(settings.sound ? 'sound' : 'mute'));
    this.sound.setAttribute('aria-pressed', String(settings.sound));
    this.entries.forEach((entry, i) => entry.toggleAttribute('aria-current', i === chapter));
  }
}

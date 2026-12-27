import type { Lang } from './i18n';

/** A place in the book: [section, characters into that section]. */
export type Position = [section: number, offset: number];

export interface Settings {
  lang: Lang;
  size: number;
  theme: 'day' | 'night';
  sound: boolean;
  position: Position;
}

const KEY = 'page-turner:v1';

const defaults = (): Settings => ({
  lang: 'en',
  size: 1,
  theme: matchMedia('(prefers-color-scheme: dark)').matches ? 'night' : 'day',
  sound: false,
  position: [-10, 0],
});

export function loadSettings(): Settings {
  const settings = defaults();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
    if (saved.lang === 'en' || saved.lang === 'he') settings.lang = saved.lang;
    if (Number.isInteger(saved.size)) settings.size = saved.size;
    if (saved.theme === 'day' || saved.theme === 'night') settings.theme = saved.theme;
    if (typeof saved.sound === 'boolean') settings.sound = saved.sound;
    const p = saved.position;
    if (Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])) {
      settings.position = [p[0], p[1]];
    }
  } catch {
    // Unreadable or blocked storage: start from the defaults.
  }
  return settings;
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Private mode or full storage: reading still works, it just is not saved.
  }
}

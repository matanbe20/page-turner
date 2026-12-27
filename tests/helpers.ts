import { readdirSync, readFileSync } from 'node:fs';
import { expect, test as base, type Page } from '@playwright/test';

export type Lang = 'en' | 'he';

const DIRS: Record<Lang, string> = { en: 'content/chapters', he: 'content/he/chapters' };

export interface SourceChapter {
  title: string;
  paragraphs: string[];
  /** Paragraphs, quotations and scene breaks in order, one letter each. */
  shape: string;
}

/**
 * Reads the chapters straight from disk with its own tiny markdown stripper,
 * so that a mistake in the app's parser cannot hide itself.
 */
export function readSource(lang: Lang = 'en'): SourceChapter[] {
  const dir = DIRS[lang];
  return readdirSync(dir)
    .filter((name) => name.endsWith('.md'))
    .sort()
    .map((name) => {
      const chunks = readFileSync(`${dir}/${name}`, 'utf8').replace(/\r\n/g, '\n').split(/\n\s*\n|\n(?=>\s*\n)/);
      const paragraphs = chunks
        .filter((chunk) => !/^\s*(\*[ \t]*){3,}\s*$|^\s*-{3,}\s*$/.test(chunk))
        .map((chunk) =>
          chunk
            .replace(/^>[ \t]?/gm, '')
            .replace(/\*\*(.+?)\*\*/gs, '$1')
            .replace(/\*(\S(?:.*?\S)?)\*/gs, '$1')
            .replace(/\s+/g, ' ')
            .trim(),
        )
        .filter(Boolean);
      const title = paragraphs.shift()!.replace(/^# /, '');
      const shape = chunks
        .map((chunk) => chunk.trim())
        .filter((chunk) => chunk && chunk !== '>')
        .map((chunk) => (/^[*\s]+$/.test(chunk) ? 'b' : chunk.startsWith('>') ? 'q' : chunk.startsWith('#') ? 'h' : 'p'))
        .join('');
      return { title, paragraphs, shape };
    });
}

/** Fails any test during which the page logs an error or warning. */
export const test = base.extend<{ problems: string[] }>({
  problems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('console', (message) => {
        if (['error', 'warning'].includes(message.type())) problems.push(message.text());
      });
      page.on('pageerror', (error) => problems.push(String(error)));
      page.on('requestfailed', (request) => problems.push(`failed: ${request.url()}`));
      await use(problems);
      expect(problems, 'console problems').toEqual([]);
    },
    { auto: true },
  ],
});

export async function open(page: Page): Promise<void> {
  await page.goto('./');
  await page.waitForSelector('html.is-ready');
}

/** Waits until no sheet is moving. */
export async function settle(page: Page): Promise<void> {
  await page.waitForFunction(() => !document.querySelector('.leaf, .ghost'));
}

export const place = (page: Page) => page.locator('.place').innerText();

/** Text of the still pages: what the reader can see. */
export const visibleText = (page: Page) =>
  page.locator('.book > .slot').evaluateAll((slots) =>
    slots.map((slot) => slot.querySelector('.flow, .fit')?.textContent ?? '').join(' | '),
  );

/** Position in the text of the first visible piece, as [chapter, block, character]. */
export const firstPiece = (page: Page) =>
  page.evaluate(() => {
    const piece = document.querySelector<HTMLElement>('.book > .slot [data-block]')!;
    return [...piece.dataset.block!.split(':').map(Number), Number(piece.dataset.from)];
  });

export async function goToChapter(page: Page, index: number): Promise<void> {
  await page.getByRole('button', { name: 'Chapters', exact: true }).click();
  await page.locator('.panel-entry').nth(index).click();
  await settle(page);
}

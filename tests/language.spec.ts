import { expect, type Page } from '@playwright/test';
import { firstPiece, goToChapter, open, place, readSource, settle, test, visibleText } from './helpers';

const isPhone = (page: Page) => page.viewportSize()!.width < 600;
const he = readSource('he');

const inHebrew = (page: Page) =>
  page.addInitScript(() => {
    if (!localStorage.getItem('page-turner:v1')) localStorage.setItem('page-turner:v1', '{"lang":"he"}');
  });

const goToHebrewChapter = async (page: Page, index: number) => {
  await page.locator('.tool-chapters').click();
  await page.locator('.panel-entry').nth(index).click();
  await settle(page);
};

/** The visible page, in window coordinates. In Hebrew the later page of a spread is on the left. */
const sheet = async (page: Page, side: 'left' | 'right') =>
  (await page.locator(`.slot-${side} > .page`).boundingBox())!;

test('the translation matches the original paragraph for paragraph', () => {
  const shapes = he.map((chapter) => chapter.shape);
  expect(shapes).toEqual(readSource('en').map((chapter) => chapter.shape));
});

test('the language button switches the book and keeps the place', async ({ page }) => {
  await open(page);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await goToChapter(page, 4);
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await settle(page);
  const english = await visibleText(page);
  const [chapter, block] = await firstPiece(page);

  await page.getByRole('button', { name: 'קריאה בעברית' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'he');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  const shown = await page
    .locator('.book > .slot [data-block]')
    .evaluateAll((pieces) => pieces.map((piece) => (piece as HTMLElement).dataset.block));
  expect(shown).toContain(`${chapter}:${block}`);
  expect(await place(page)).toContain('מתוך');

  await page.reload();
  await page.waitForSelector('html.is-ready');
  await expect(page.locator('html')).toHaveAttribute('lang', 'he');

  await page.getByRole('button', { name: 'Read in English' }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  expect((await firstPiece(page))[0]).toBe(chapter);

  // Back and forth without turning a page ends exactly where it began.
  await goToChapter(page, 4);
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await settle(page);
  await page.keyboard.press('l');
  await expect(page.locator('html')).toHaveAttribute('lang', 'he');
  await page.keyboard.press('l');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  expect((await visibleText(page)) === english).toBe(true);
});

test('the Hebrew book opens from the right', async ({ page }) => {
  await inHebrew(page);
  await open(page);
  expect(await place(page)).toBe('כריכה');
  await goToHebrewChapter(page, 1);
  const start = await visibleText(page);

  // In a spread, the page that is read first lies on the right.
  if (!isPhone(page)) {
    const [first, second] = [await sheet(page, 'left'), await sheet(page, 'right')];
    expect(first.x).toBeGreaterThan(second.x);
  }

  // The left arrow key and the left edge go forward.
  await page.keyboard.press('ArrowLeft');
  await settle(page);
  const next = await visibleText(page);
  expect(next === start).toBe(false);
  await page.keyboard.press('ArrowRight');
  await settle(page);
  expect((await visibleText(page)) === start).toBe(true);

  const ahead = await sheet(page, 'right');
  const behind = isPhone(page) ? ahead : await sheet(page, 'left');
  const y = ahead.y + ahead.height / 2;
  await page.mouse.click(ahead.x + 12, y);
  await settle(page);
  expect((await visibleText(page)) === next).toBe(true);
  await page.mouse.click(behind.x + behind.width - 12, y);
  await settle(page);
  expect((await visibleText(page)) === start).toBe(true);

  // Dragging the left edge to the right turns the page.
  await page.mouse.move(ahead.x + 14, y);
  await page.mouse.down();
  await page.mouse.move(isPhone(page) ? 350 : ahead.x + ahead.width * 1.5, y, { steps: 8 });
  expect(await page.locator('.leaf').count()).toBe(1);
  await page.mouse.up();
  await settle(page);
  expect((await visibleText(page)) === next).toBe(true);
});

test('the Hebrew font is used and the toolbar fits', async ({ page }) => {
  await inHebrew(page);
  await open(page);
  await goToHebrewChapter(page, 11);
  const loaded = await page.evaluate(() =>
    [...document.fonts].filter((f) => f.status === 'loaded' && f.family.includes('Frank Ruhl')).length,
  );
  expect(loaded).toBeGreaterThan(0);
  await page.setViewportSize({ width: isPhone(page) ? 360 : page.viewportSize()!.width, height: 760 });
  await page.waitForTimeout(300);
  const overflow = await page.evaluate(() => {
    const bar = document.querySelector('#toolbar')!;
    const text = document.querySelector('.place')!;
    return [bar.scrollWidth - bar.clientWidth, text.scrollWidth - text.clientWidth];
  });
  expect(overflow).toEqual([0, 0]);
});

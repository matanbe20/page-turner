import { expect, type Page } from '@playwright/test';
import { firstPiece, goToChapter, open, place, readSource, settle, test, visibleText } from './helpers';

const isPhone = (page: Page) => page.viewportSize()!.width < 600;
const last = readSource().length - 1;

/** Visible page in the given slot, in window coordinates. */
const sheet = async (page: Page, side: 'left' | 'right') =>
  (await page.locator(`.slot-${side} > .page`).boundingBox())!;

test('the cover opens on a click and the first pages follow', async ({ page }) => {
  await open(page);
  expect(await place(page)).toBe('Cover');
  const cover = await sheet(page, 'right');
  await page.mouse.click(cover.x + cover.width / 2, cover.y + cover.height / 2);
  await settle(page);
  expect(await place(page)).toBe('Title page');
  await page.keyboard.press('ArrowRight');
  if (isPhone(page)) await page.keyboard.press('ArrowRight');
  await settle(page);
  expect(await place(page)).toBe('Contents');
});

test('page edges turn forward and back, the middle does nothing', async ({ page }) => {
  await open(page);
  await goToChapter(page, 1);
  const start = await visibleText(page);
  const right = await sheet(page, 'right');
  const left = isPhone(page) ? right : await sheet(page, 'left');
  const y = right.y + right.height / 2;
  await page.mouse.click(right.x + right.width - 12, y);
  await settle(page);
  const second = await visibleText(page);
  expect(second === start).toBe(false);
  await page.mouse.click(right.x + right.width * 0.5, y);
  await settle(page);
  expect((await visibleText(page)) === second).toBe(true);
  await page.mouse.click(left.x + 12, y);
  await settle(page);
  expect((await visibleText(page)) === start).toBe(true);
});

test('dragging turns the page or lets it fall back', async ({ page }) => {
  await open(page);
  await goToChapter(page, 1);
  const start = await visibleText(page);
  const right = await sheet(page, 'right');
  const y = right.y + right.height / 2;
  const from = right.x + right.width - 14;

  await page.mouse.move(from, y);
  await page.mouse.down();
  await page.mouse.move(from - 50, y, { steps: 5 });
  expect(await page.locator('.leaf').count()).toBe(1);
  await page.waitForTimeout(200);
  await page.mouse.up();
  await settle(page);
  expect((await visibleText(page)) === start).toBe(true);

  await page.mouse.move(from, y);
  await page.mouse.down();
  await page.mouse.move(isPhone(page) ? 40 : right.x - right.width / 2, y, { steps: 8 });
  // The next text is printed on the back of the moving sheet.
  const back = await page.locator('.leaf .slice-back .folio').first().textContent();
  await page.mouse.up();
  await settle(page);
  expect((await visibleText(page)) === start).toBe(false);
  expect((await place(page)).startsWith(back!)).toBe(true);
});

test('swiping turns pages on a touch screen', async ({ page, hasTouch }) => {
  test.skip(!hasTouch, 'touch only');
  await open(page);
  await goToChapter(page, 1);
  const start = await visibleText(page);
  const cdp = await page.context().newCDPSession(page);
  const swipe = async (from: number, to: number) => {
    const at = (x: number) => [{ x, y: 400 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from) });
    for (let i = 1; i <= 6; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(from + ((to - from) * i) / 6) });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await settle(page);
  };
  await swipe(320, 70);
  expect((await visibleText(page)) === start).toBe(false);
  await swipe(70, 320);
  expect((await visibleText(page)) === start).toBe(true);
});

test('fast repeated turns all count', async ({ page }) => {
  await open(page);
  await goToChapter(page, 2);
  const start = await visibleText(page);
  const slider = page.locator('.slider');
  const view = Number(await slider.inputValue());
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowRight');
  expect(Number(await slider.inputValue())).toBe(view + 12);
  // Change direction while sheets are still in the air.
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft');
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowRight');
  expect(Number(await slider.inputValue())).toBe(view + 9);
  await settle(page);
  const shown = await place(page);
  // The still pages agree with the counter.
  const folios = await page.locator('.book > .slot .folio').allTextContents();
  expect(shown.startsWith(folios.join('–'))).toBe(true);
  for (let i = 0; i < 9; i++) {
    await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(40);
  }
  await settle(page);
  expect((await visibleText(page)) === start).toBe(true);
});

test('turning cannot run past either cover', async ({ page }) => {
  await open(page);
  await page.keyboard.press('ArrowLeft');
  expect(await place(page)).toBe('Cover');
  await page.keyboard.press('End');
  await settle(page);
  expect(await place(page)).toBe('Back cover');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowLeft');
  await settle(page);
  expect(await place(page)).not.toBe('Back cover');
  await page.keyboard.press('Home');
  await settle(page);
  expect(await place(page)).toBe('Cover');
});

test('chapter jumps work from the contents page and the chapter list', async ({ page }) => {
  await open(page);
  while ((await place(page)) !== 'Contents') await page.keyboard.press('ArrowRight');
  await settle(page);
  const entry = page.locator('.book > .slot [data-goto="3"]');
  const printed = await entry.locator('.contents-page').textContent();
  await entry.click();
  await settle(page);
  const heading = page.locator('.book > .slot [data-chapter-title="3"]');
  await expect(heading).toBeVisible();
  await expect(page.locator('.book > .slot .page', { has: page.locator('[data-chapter-title="3"]') }).locator('.folio')).toHaveText(printed!);
  for (const index of [last, 0, 5]) {
    await goToChapter(page, index);
    await expect(page.locator(`.book > .slot [data-chapter-title="${index}"]`)).toBeVisible();
  }
  await page.keyboard.press('c');
  await expect(page.locator('.panel-entry[aria-current]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('.panel')).toBeHidden();
});

test('resizing and text size keep the place in the text', async ({ page }) => {
  await open(page);
  await goToChapter(page, 4);
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await settle(page);
  const start = await firstPiece(page);
  const text = await visibleText(page);
  const original = page.viewportSize()!;

  /** The anchor must be on screen: no page starting after it, none ending before it. */
  const holdsPlace = () =>
    page.evaluate(([chapter, block, from]) => {
      const pieces = [...document.querySelectorAll<HTMLElement>('.book > .slot [data-block]')];
      return pieces.some((piece) => {
        const [c, b] = piece.dataset.block!.split(':').map(Number);
        const f = Number(piece.dataset.from);
        return c === chapter && b === block && f <= from && from <= f + piece.textContent!.length;
      });
    }, start);

  for (const [width, height] of [[1280, 720], [820, 1180], [360, 640], [844, 390], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(350);
    expect(await holdsPlace(), `${width}x${height}`).toBe(true);
    const fits = await page
      .locator('.book > .slot .flow')
      .evaluateAll((flows) => flows.every((flow) => flow.scrollHeight <= flow.clientHeight));
    expect(fits, `${width}x${height} fits`).toBe(true);
  }
  await page.setViewportSize(original);
  await page.waitForTimeout(350);
  expect((await visibleText(page)) === text).toBe(true);

  await page.keyboard.press('+');
  await page.keyboard.press('+');
  expect(await holdsPlace()).toBe(true);
  for (let i = 0; i < 2; i++) await page.keyboard.press('-');
  expect((await visibleText(page)) === text).toBe(true);
});

test('resizing in the middle of a turn is safe', async ({ page }) => {
  await open(page);
  await goToChapter(page, 2);
  await page.keyboard.press('ArrowRight');
  await page.setViewportSize({ width: 1100, height: 700 });
  await page.waitForTimeout(400);
  await page.keyboard.press('ArrowRight');
  await settle(page);
  expect(await page.locator('.book > .slot .folio').count()).toBeGreaterThan(0);
});

test('reloading restores the place and the settings', async ({ page }) => {
  await open(page);
  await goToChapter(page, 6);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.getByRole('button', { name: 'Larger text' }).click();
  await page.getByRole('button', { name: 'Night mode' }).click();
  await page.getByRole('button', { name: 'Page-turn sound' }).click();
  await settle(page);
  const before = [await visibleText(page), await place(page)];
  await page.reload();
  await page.waitForSelector('html.is-ready');
  const after = [await visibleText(page), await place(page)];
  expect(after[1]).toBe(before[1]);
  expect(after[0] === before[0]).toBe(true);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
  await expect(page.getByRole('button', { name: 'Page-turn sound' })).toHaveAttribute('aria-pressed', 'true');
});

test('sound is off by default and damaged storage is ignored', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('page-turner:v1', '{"position":"?",'));
  await open(page);
  await expect(page.getByRole('button', { name: 'Page-turn sound' })).toHaveAttribute('aria-pressed', 'false');
  expect(await place(page)).toBe('Cover');
});

test('reduced motion fades instead of flipping', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await goToChapter(page, 1);
  await page.keyboard.press('ArrowRight');
  expect(await page.locator('.leaf').count()).toBe(0);
  expect(await page.locator('.ghost').count()).toBe(1);
  await settle(page);
});

test('the window never scrolls', async ({ page }) => {
  await open(page);
  await goToChapter(page, 1);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300);
  await page.mouse.wheel(300, 600);
  const scrolled = await page.evaluate(() => [scrollX, scrollY, document.body.scrollTop, document.body.scrollLeft]);
  expect(scrolled).toEqual([0, 0, 0, 0]);
});

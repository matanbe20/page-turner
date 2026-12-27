import { expect } from '@playwright/test';
import { open, readSource, test, type Lang } from './helpers';

const editions = (['en', 'he'] as Lang[]).flatMap((lang) => [0, 1, 2, 3, 4].map((size) => ({ lang, size })));

for (const { lang, size } of editions) {
  const source = readSource(lang);
  test(`${lang}, text size ${size}: complete text, no overflow`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript((value) => {
      localStorage.setItem('page-turner:v1', JSON.stringify(value));
    }, { lang, size });
    await open(page);

    const result = await page.evaluate(() => {
      const next = document.querySelector<HTMLButtonElement>('.arrow-next')!;
      const chapters: { title: string; blocks: string[] }[] = [];
      const faults: string[] = [];
      const folios: number[] = [];
      const kinds = new Set<string>();
      let lastBlock = '';
      let textPages = 0;

      const inside = (inner: DOMRect, outer: DOMRect, slack: number) =>
        inner.left >= outer.left - slack &&
        inner.right <= outer.right + slack &&
        inner.top >= outer.top - slack &&
        inner.bottom <= outer.bottom + slack;

      const inspect = (sheet: HTMLElement) => {
        const label = `${sheet.className} ${sheet.querySelector('.folio')?.textContent ?? ''}`;
        kinds.add(/page-(\w+)/.exec(sheet.className)![1]);
        const box = sheet.querySelector<HTMLElement>('.flow, .fit');
        if (!box) return;
        if (box.scrollHeight > box.clientHeight) faults.push(`${label}: too tall`);
        if (box.scrollWidth > box.clientWidth) faults.push(`${label}: too wide`);
        const frame = box.getBoundingClientRect();
        if (!inside(frame, sheet.getBoundingClientRect(), 0.5)) faults.push(`${label}: off the page`);

        // Every line of text must sit inside the text area.
        const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const range = document.createRange();
          range.selectNodeContents(walker.currentNode);
          for (const line of range.getClientRects()) {
            if (line.width && !inside(line, frame, 8)) {
              faults.push(`${label}: stray text "${walker.currentNode.textContent!.slice(0, 20)}"`);
              break;
            }
          }
        }
        const folio = sheet.querySelector('.folio');
        if (folio) {
          folios.push(Number(folio.textContent));
          if (folio.getBoundingClientRect().top < frame.bottom - 1) faults.push(`${label}: number hits text`);
        }
        for (const head of sheet.querySelectorAll<HTMLElement>('.running')) {
          if (head.scrollWidth > head.clientWidth + 1) faults.push(`${label}: heading cut off`);
        }
        if (!sheet.classList.contains('page-text')) return;
        textPages++;
        if (!box.childElementCount) faults.push(`${label}: empty`);

        for (const el of box.querySelectorAll<HTMLElement>('[data-chapter-title], [data-block]')) {
          if (el.dataset.chapterTitle) {
            chapters.push({ title: el.textContent!, blocks: [] });
            continue;
          }
          const { blocks } = chapters[chapters.length - 1];
          if (el.dataset.block === lastBlock) {
            // A continued paragraph must pick up at the exact character.
            if (Number(el.dataset.from) !== blocks[blocks.length - 1].length) faults.push(`${label}: bad split`);
            blocks[blocks.length - 1] += el.textContent;
          } else {
            if (el.dataset.from !== '0') faults.push(`${label}: paragraph starts late`);
            blocks.push(el.textContent!);
          }
          lastBlock = el.dataset.block!;
        }
      };

      for (let guard = 0; guard < 2000; guard++) {
        document.querySelectorAll<HTMLElement>('.book > .slot > .page').forEach(inspect);
        if (next.disabled) break;
        next.click();
      }
      return { chapters, faults, folios, textPages, kinds: [...kinds] };
    });

    expect(result.faults).toEqual([]);
    expect(result.folios).toEqual(result.folios.map((_, i) => i + 1));
    expect(result.textPages).toBeGreaterThan(source.length);
    expect(result.kinds).toEqual(expect.arrayContaining(['cover', 'title', 'contents', 'text', 'back']));
    // Compared without printing the text: a failure must not give the story away.
    expect(result.chapters.length).toBe(source.length);
    result.chapters.forEach((chapter, i) => {
      expect(chapter.title === source[i].title, `title of chapter ${i + 1}`).toBe(true);
      expect(chapter.blocks.length, `paragraphs in chapter ${i + 1}`).toBe(source[i].paragraphs.length);
      const wrong = chapter.blocks.findIndex((text, k) => text !== source[i].paragraphs[k]);
      expect(wrong, `first differing paragraph in chapter ${i + 1}`).toBe(-1);
    });
  });
}

test('the book font is bundled and loaded', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', (request) => {
    if (!/^(data:|http:\/\/localhost)/.test(request.url())) outside.push(request.url());
  });
  await open(page);
  expect(await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').length)).toBeGreaterThan(0);
  expect(outside).toEqual([]);
});

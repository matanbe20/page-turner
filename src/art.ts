import { fromHtml } from './dom';

/**
 * The emblem: two halves of the same set of rings, one half slipped by a single
 * step, so that the closed circles join up into one continuous line.
 */
export function emblem(className: string, detailed = true): Element {
  const cx = 300;
  const cy = 300;
  const step = 21;
  const rings = detailed ? 10 : 6;
  let left = '';
  let right = '';
  for (let i = 1; i <= rings; i++) {
    const r = i * step;
    const width = (i % 3 === 1 ? 3.4 : 1.7) * (detailed ? 1 : 2);
    left += `<path d="M${cx} ${cy - r}a${r} ${r} 0 0 0 0 ${2 * r}" stroke-width="${width}"/>`;
    right += `<path d="M${cx} ${cy + step - r}a${r} ${r} 0 0 1 0 ${2 * r}" stroke-width="${width}"/>`;
  }
  let ticks = '';
  if (detailed) {
    for (let i = 0; i < 60; i++) {
      if (i === 0 || i === 30) continue;
      const a = (i * Math.PI) / 30;
      const y = i < 30 ? cy + step : cy;
      const major = i % 5 === 0;
      const [r1, r2] = [228, major ? 252 : 238];
      const p = (r: number) => `${(cx + r * Math.sin(a)).toFixed(1)} ${(y - r * Math.cos(a)).toFixed(1)}`;
      ticks += `<path d="M${p(r1)}L${p(r2)}" stroke-width="${major ? 4 : 1.6}"/>`;
    }
  }
  return fromHtml(`
    <svg class="${className}" viewBox="0 0 600 621" aria-hidden="true">
      <g fill="none" stroke="currentColor" stroke-linecap="round">${left}${right}${ticks}
        ${detailed ? `<path d="M${cx} 18V603" stroke-width="1.2" stroke-dasharray="1 9"/>` : ''}
      </g>
      <circle class="emblem-dot" cx="${cx}" cy="${cy + step / 2}" r="${detailed ? 8 : 13}"/>
    </svg>`);
}

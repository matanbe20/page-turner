export interface Layout {
  /** Two facing pages, or one page at a time. */
  double: boolean;
  pageWidth: number;
  pageHeight: number;
}

/** Text sizes the reader can pick from, as multiples of the base size. */
export const TEXT_SCALES = [0.88, 1, 1.15, 1.32, 1.5];

const TOOLBAR = 48;
const BOARD = 12;

const clamp = (min: number, value: number, max: number) => Math.max(min, Math.min(value, max));

/** Works out the page geometry for the window and publishes it as CSS variables. */
export function computeLayout(size: number, root: HTMLElement): Layout {
  const width = document.documentElement.clientWidth;
  const height = document.documentElement.clientHeight;
  const double = width >= 880 && height >= 500 && width / height > 1.1;

  let pageWidth: number;
  let pageHeight: number;
  if (double) {
    pageHeight = Math.max(320, height - TOOLBAR - 56);
    pageWidth = Math.min(pageHeight * 0.72, (width - 2 * BOARD - 24) / 2);
    pageHeight = Math.min(pageHeight, pageWidth * 1.6);
  } else {
    pageHeight = Math.max(240, height - TOOLBAR - 16);
    pageWidth = Math.min(width - 16, height < 500 ? 640 : pageHeight * 0.8);
  }
  pageWidth = Math.floor(pageWidth);
  pageHeight = Math.floor(pageHeight);

  const fontSize = clamp(17, pageWidth * 0.0325, 20) * TEXT_SCALES[size];
  // A whole number of pixels per line keeps facing pages aligned to one grid.
  const lineHeight = Math.round(fontSize * 1.38);
  const inner = Math.round(double ? pageWidth * 0.115 : Math.max(22, pageWidth * 0.075));
  const outer = Math.round(double ? pageWidth * 0.125 : Math.max(22, pageWidth * 0.075));
  const top = Math.round(clamp(38, pageHeight * 0.09, 72));
  const bottom = Math.round(clamp(38, pageHeight * 0.095, 76));
  const lines = Math.max(4, Math.floor((pageHeight - top - bottom) / lineHeight));

  const vars: Record<string, string> = {
    '--pw': `${pageWidth}px`,
    '--ph': `${pageHeight}px`,
    '--fs': `${fontSize.toFixed(2)}px`,
    '--lh': `${lineHeight}px`,
    '--inner': `${inner}px`,
    '--outer': `${outer}px`,
    '--top': `${top}px`,
    '--flow-w': `${pageWidth - inner - outer}px`,
    '--flow-h': `${lines * lineHeight}px`,
    // Chapter openings start lower on the page when there is room for it.
    '--sink': `${lines >= 22 ? 3 : lines >= 15 ? 1 : 0}`,
    '--board': `${double ? BOARD : 0}px`,
  };
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
  root.dataset.mode = double ? 'double' : 'single';
  root.dataset.measure = (pageWidth - inner - outer) / fontSize > 19 ? 'wide' : 'narrow';
  return { double, pageWidth, pageHeight };
}

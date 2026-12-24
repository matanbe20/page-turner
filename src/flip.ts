import { h } from './dom';
import type { Layout } from './layout';
import type { Page } from './pages';

interface Strip {
  front: HTMLElement;
  back: HTMLElement;
  el: HTMLElement;
}

/** A sheet in motion. t runs from 0 (lying on the right) to 1 (lying on the left). */
interface Leaf {
  low: number;
  high: number;
  t: number;
  target: 0 | 1;
  from: number;
  startedAt: number;
  duration: number;
  held: boolean;
  hard: boolean;
  /** Single-page mode: the view follows the sheet, so its back ends up in front of the reader. */
  pans: boolean;
  el: HTMLElement;
  strips: Strip[];
}

const TURN_MS = 820;
const COVER_MS = 1050;
const MAX_LEAVES = 6;
/** How far the free edge of the sheet runs ahead of the part near the spine. */
const CURL = 0.42;

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => x * x * (3 - 2 * x);
const ease = (x: number) => 0.5 - Math.cos(Math.PI * x) / 2;

/** Angle in radians, 0 to PI, of the part of the sheet at distance u (0 to 1) from the spine. */
const angleAt = (t: number, u: number, curl: number) =>
  Math.PI * smooth(clamp01(t * (1 + curl) - curl * (1 - u)));

/** Horizontal position of the free edge, from 1 (flat right) to -1 (flat left). */
function edgeAt(t: number, curl: number): number {
  const steps = curl ? 12 : 1;
  let x = 0;
  for (let i = 0; i < steps; i++) x += Math.cos(angleAt(t, (i + 0.5) / steps, curl));
  return x / steps;
}

export interface BookViewEvents {
  /** The reader moved to another view. */
  onChange(view: number): void;
  onTurn(): void;
}

/**
 * Shows the book and animates its pages.
 *
 * A "view" is what the reader sees at rest. With facing pages, view v is the
 * spread after v sheets have been turned. In single-page mode it is page v.
 */
export class BookView {
  current = 0;
  reducedMotion = false;

  readonly el: HTMLElement;
  /** Hidden page of the same size and style, used for measuring. */
  readonly measure: HTMLElement;

  private pages: Page[] = [];
  private layout: Layout = { double: true, pageWidth: 1, pageHeight: 1 };
  private leaves: Leaf[] = [];
  private frame = 0;
  private slots: { left: HTMLElement; right: HTMLElement };
  private casts: { left: HTMLElement; right: HTMLElement };
  private boards: { left: HTMLElement; right: HTMLElement };
  private stacks: { left: HTMLElement; right: HTMLElement };
  private leafLayer: HTMLElement;
  private shown: { left?: Page; right?: Page } = {};

  constructor(private events: BookViewEvents) {
    const pair = (name: string) => ({
      left: h('div', `${name} ${name}-left`),
      right: h('div', `${name} ${name}-right`),
    });
    this.boards = pair('board');
    this.stacks = pair('stack');
    this.slots = pair('slot');
    this.casts = pair('cast');
    this.leafLayer = h('div', 'leaves', { 'aria-hidden': 'true' });
    this.measure = h('div', 'measure', { 'aria-hidden': 'true' });
    this.el = h(
      'div',
      'book',
      {},
      this.boards.left,
      this.boards.right,
      this.stacks.left,
      this.stacks.right,
      this.slots.left,
      this.slots.right,
      this.casts.left,
      this.casts.right,
      this.leafLayer,
      this.measure,
    );
  }

  get lastView(): number {
    return this.layout.double ? this.pages.length / 2 : this.pages.length - 1;
  }

  get turning(): boolean {
    return this.leaves.length > 0;
  }

  /** Replaces the content of the book and opens it at the given page. */
  setPages(pages: Page[], layout: Layout, pageIndex: number): void {
    this.clearLeaves();
    this.pages = pages;
    this.layout = layout;
    this.shown = {};
    this.current = this.viewOfPage(pageIndex);
    this.render();
  }

  viewOfPage(index: number): number {
    return this.layout.double ? Math.ceil(index / 2) : index;
  }

  pagesIn(view: number): Page[] {
    const { left, right } = this.facing(view);
    return [left, right].filter((page): page is Page => !!page);
  }

  private facing(view: number): { left?: Page; right?: Page } {
    if (!this.layout.double) return { right: this.pages[view] };
    return { left: this.pages[2 * view - 1], right: this.pages[2 * view] };
  }

  // ---- Turning -------------------------------------------------------------

  /** Turns one page forward (1) or back (-1). Safe to call while pages are moving. */
  step(direction: 1 | -1): boolean {
    const next = this.current + direction;
    if (next < 0 || next > this.lastView) return false;
    if (this.reducedMotion) return this.fadeTo(next);
    this.releaseHeld();
    if (!this.layout.double || this.leaves.length >= MAX_LEAVES) this.finish();

    // A sheet that is still moving the other way simply changes its mind.
    const moving = this.leaves.find((leaf) =>
      direction === 1 ? leaf.low === this.current : leaf.high === this.current,
    );
    if (moving) this.send(moving, direction === 1 ? 1 : 0);
    else if (direction === 1) this.send(this.addLeaf(this.current, next, 0), 1);
    else this.send(this.addLeaf(next, this.current, 1), 0);
    this.moveTo(next);
    return true;
  }

  /** Goes to any view, turning all the sheets in between as one. */
  goTo(view: number): void {
    const target = Math.max(0, Math.min(view, this.lastView));
    if (target === this.current) return;
    if (Math.abs(target - this.current) === 1) {
      this.step(target > this.current ? 1 : -1);
      return;
    }
    if (this.reducedMotion) {
      this.fadeTo(target);
      return;
    }
    this.finish();
    const stops = [this.current, target];
    if (this.layout.double) {
      // The covers always turn on their own.
      const [low, high] = [Math.min(...stops), Math.max(...stops)];
      const inner = [low === 0 ? 1 : low, high === this.lastView ? high - 1 : high];
      const path = [...new Set([low, ...inner, high])].sort((a, b) => a - b);
      stops.splice(0, 2, ...(target > this.current ? path : path.reverse()));
    }
    for (let i = 1; i < stops.length; i++) {
      const [a, b] = [stops[i - 1], stops[i]];
      const forward = b > a;
      const leaf = this.addLeaf(Math.min(a, b), Math.max(a, b), forward ? 0 : 1);
      this.send(leaf, forward ? 1 : 0, (i - 1) * 170);
    }
    this.moveTo(target);
  }

  /** Ends all animation immediately. */
  finish(): void {
    if (!this.leaves.length) return;
    this.clearLeaves();
    this.render();
  }

  private moveTo(view: number): void {
    this.current = view;
    this.events.onTurn();
    this.events.onChange(view);
    this.render();
  }

  private fadeTo(view: number): boolean {
    this.clearLeaves();
    this.el.querySelector('.ghost')?.remove();
    const ghost = h('div', 'ghost', { 'aria-hidden': 'true', inert: '' });
    const before = this.offsetOf(this.current);
    for (const part of [
      this.boards.left,
      this.boards.right,
      this.slots.left,
      this.slots.right,
    ]) {
      ghost.append(part.cloneNode(true));
    }
    this.moveTo(view);
    ghost.style.transform = `translateX(${before - this.offsetOf(view)}px)`;
    this.el.append(ghost);
    ghost.addEventListener('animationend', () => ghost.remove());
    return true;
  }

  // ---- Dragging ------------------------------------------------------------

  private heldLeaf?: { leaf: Leaf; direction: 1 | -1; startX: number };

  /** Picks up a page. x is measured from the spine, in pixels. */
  grab(direction: 1 | -1, x: number): boolean {
    const next = this.current + direction;
    if (this.reducedMotion || next < 0 || next > this.lastView) return false;
    this.finish();
    const leaf =
      direction === 1 ? this.addLeaf(this.current, next, 0) : this.addLeaf(next, this.current, 1);
    leaf.held = true;
    this.heldLeaf = { leaf, direction, startX: x };
    this.render();
    return true;
  }

  /** Moves the held page so that its free edge follows the pointer. */
  drag(x: number): void {
    if (!this.heldLeaf) return;
    const { leaf, direction, startX } = this.heldLeaf;
    const w = this.layout.pageWidth;
    const start = this.edgeOf(leaf, leaf.high === this.current ? 1 : 0);
    const span = this.edgeOf(leaf, 0) - this.edgeOf(leaf, 1);
    // The pointer has to travel to the far side of the book, or of the screen.
    const travel = this.layout.double
      ? 2 * Math.max(Math.abs(startX), w * 0.55)
      : Math.max(direction === 1 ? startX : w - startX, w * 0.55);
    const edge = start + ((x - startX) * span) / travel;
    let low = 0;
    let high = 1;
    for (let i = 0; i < 18; i++) {
      const mid = (low + high) / 2;
      if (this.edgeOf(leaf, mid) > edge) low = mid;
      else high = mid;
    }
    leaf.t = (low + high) / 2;
    this.render();
  }

  /** Lets go of the page: it either completes the turn or falls back. */
  drop(complete: boolean): void {
    if (!this.heldLeaf) return;
    const { leaf, direction } = this.heldLeaf;
    this.heldLeaf = undefined;
    leaf.held = false;
    const forward = direction === 1;
    this.send(leaf, complete === forward ? 1 : 0);
    if (complete) this.moveTo(forward ? leaf.high : leaf.low);
  }

  /** How far the held page has been turned, from 0 to 1. */
  get dragProgress(): number {
    if (!this.heldLeaf) return 0;
    const { leaf, direction } = this.heldLeaf;
    return direction === 1 ? leaf.t : 1 - leaf.t;
  }

  private releaseHeld(): void {
    if (this.heldLeaf) {
      this.drop(false);
      this.finish();
    }
  }

  private edgeOf(leaf: Leaf, t: number): number {
    const w = this.layout.pageWidth;
    return w * (edgeAt(t, leaf.hard ? 0 : CURL) + (leaf.pans ? t : 0));
  }

  // ---- Sheets in motion ----------------------------------------------------

  private addLeaf(low: number, high: number, t: 0 | 1): Leaf {
    const { double } = this.layout;
    const front = this.facing(low).right!;
    const coverSingle = !double && low === 0;
    const back = double ? this.facing(high).left! : coverSingle ? undefined : this.pages[high];
    const hard = double ? front.hard || !!back?.hard : coverSingle;
    // Fewer strips when several sheets move at once keeps everything fluid.
    const count = hard ? 1 : this.leaves.length > 1 ? 5 : 12;
    const el = h('div', `leaf${hard ? ' is-hard' : ''}`, { inert: '' });
    const strips: Strip[] = [];
    const width = this.layout.pageWidth / count;
    let parent = el;
    for (let i = 0; i < count; i++) {
      const slice = (side: 'front' | 'back', page: Page | undefined) => {
        const overlap = i < count - 1 ? 1 : 0;
        const content = page
          ? (page.el.cloneNode(true) as HTMLElement)
          : h('div', 'page page-endpaper is-left');
        const x =
          side === 'front' ? -i * width : -(this.layout.pageWidth - (i + 1) * width - overlap);
        content.style.left = `${x}px`;
        const box = h('div', `slice slice-${side}`, {}, content, h('div', 'shade'));
        box.style.width = `${width + overlap}px`;
        return box;
      };
      const strip = h('div', 'strip');
      strip.style.width = `${width}px`;
      strip.style.left = i ? `${width}px` : '0';
      const faces = { front: slice('front', front), back: slice('back', back) };
      strip.append(faces.front, faces.back);
      parent.append(strip);
      parent = strip;
      strips.push({ el: strip, ...faces });
    }
    const leaf: Leaf = {
      low,
      high,
      t,
      target: t,
      from: t,
      startedAt: 0,
      duration: 0,
      held: false,
      hard,
      pans: !double && !coverSingle,
      el,
      strips,
    };
    if (this.leaves.length && high === this.leaves[0].low) this.leaves.unshift(leaf);
    else this.leaves.push(leaf);
    this.leafLayer.append(el);
    return leaf;
  }

  private send(leaf: Leaf, target: 0 | 1, delay = 0): void {
    leaf.target = target;
    leaf.from = leaf.t;
    leaf.startedAt = performance.now() + delay;
    const full = (leaf.hard ? COVER_MS : TURN_MS) / (this.leaves.length > 2 ? 1.5 : 1);
    leaf.duration = Math.max(260, full * Math.abs(target - leaf.t));
    if (!this.frame) this.frame = requestAnimationFrame(this.tick);
  }

  private tick = (now: number): void => {
    this.frame = 0;
    for (const leaf of this.leaves) {
      if (leaf.held) continue;
      const progress = clamp01((now - leaf.startedAt) / leaf.duration);
      leaf.t = progress === 1 ? leaf.target : leaf.from + (leaf.target - leaf.from) * ease(progress);
    }
    // Sheets that have landed become part of the still pages underneath.
    const landed = (leaf: Leaf | undefined, side: 0 | 1) =>
      !!leaf && !leaf.held && leaf.target === side && leaf.t === side;
    while (landed(this.leaves[0], 1)) this.leaves.shift()!.el.remove();
    while (landed(this.leaves[this.leaves.length - 1], 0)) this.leaves.pop()!.el.remove();
    this.render();
    if (this.leaves.some((leaf) => !leaf.held)) this.frame = requestAnimationFrame(this.tick);
  };

  private clearLeaves(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.heldLeaf = undefined;
    for (const leaf of this.leaves) leaf.el.remove();
    this.leaves = [];
  }

  // ---- Drawing -------------------------------------------------------------

  /** Horizontal shift that centres a view: a closed book is only one page wide. */
  private offsetOf(view: number): number {
    const half = this.layout.pageWidth / 2;
    if (!this.layout.double || view === 0) return -half;
    return view === this.lastView ? half : 0;
  }

  private fill(side: 'left' | 'right', page: Page | undefined): void {
    if (this.shown[side] === page && this.slots[side].childElementCount === (page ? 1 : 0)) return;
    this.shown[side] = page;
    this.slots[side].replaceChildren(...(page ? [page.el.cloneNode(true)] : []));
  }

  private render(): void {
    if (!this.pages.length) return;
    const { leaves, layout } = this;
    const first = leaves[0];
    const last = leaves[leaves.length - 1];
    const w = layout.pageWidth;
    const low = first ? first.low : this.current;
    const high = last ? last.high : this.current;

    if (layout.double) {
      this.fill('left', this.facing(low).left);
      this.fill('right', this.facing(high).right);
    } else if (first) {
      this.fill('left', undefined);
      this.fill('right', this.pages[first.pans ? high + 1 : high]);
    } else {
      this.fill('left', undefined);
      this.fill('right', this.pages[this.current]);
    }
    const panned = !layout.double && first?.pans ? first.t : 0;
    this.slots.right.style.opacity = panned > 0.55 ? String(clamp01(1 - (panned - 0.55) / 0.35)) : '';

    // Boards and page edges.
    const total = this.lastView;
    const open = layout.double;
    this.boards.left.hidden = !open || low < 1;
    this.boards.right.hidden = !open || high >= total;
    this.stacks.left.hidden = !open || low < 2;
    this.stacks.right.hidden = !open || high >= total - 1;
    this.stacks.left.style.setProperty('--depth', `${2 + 7 * (low / total)}px`);
    this.stacks.right.style.setProperty('--depth', `${2 + 7 * (1 - high / total)}px`);

    let offset = this.offsetOf(low);
    let castLeft = 0;
    let castRight = 0;
    let reachLeft = 0;
    let reachRight = 0;
    leaves.forEach((leaf, i) => {
      if (layout.double) offset += leaf.t * (this.offsetOf(leaf.high) - this.offsetOf(leaf.low));
      else if (leaf.pans) offset += leaf.t * w;
      const { left, right } = this.drawLeaf(leaf, i);
      // The shadow is deepest while the sheet stands upright, and fades as it lands.
      const lift = Math.sin(Math.PI * leaf.t);
      if (right > 0) castRight = Math.max(castRight, lift);
      if (left > 0) castLeft = Math.max(castLeft, lift);
      reachRight = Math.max(reachRight, right);
      reachLeft = Math.max(reachLeft, left);
    });
    this.el.style.transform = `translateX(${offset.toFixed(2)}px)`;
    this.cast('left', this.shown.left && castLeft, reachLeft);
    this.cast('right', this.shown.right && castRight, reachRight);
    this.el.classList.toggle('is-turning', leaves.length > 0);
    this.el.classList.toggle('is-closed', !leaves.length && (low === 0 || (open && low === total)));
  }

  /** Shadow of the moving sheets on the still page below. */
  private cast(side: 'left' | 'right', strength: number | undefined, reach: number): void {
    const { style } = this.casts[side];
    style.opacity = String((strength ?? 0) * 0.9);
    style.setProperty('--reach', `${(reach * 100).toFixed(1)}%`);
  }

  /** Bends a sheet to its current angle. Returns how far it reaches over each page, 0 to 1. */
  private drawLeaf(leaf: Leaf, index: number): { left: number; right: number } {
    const curl = leaf.hard ? 0 : CURL;
    const count = leaf.strips.length;
    // On the right, earlier sheets lie on top. On the left, later ones do.
    leaf.el.style.zIndex = String(edgeAt(leaf.t, curl) > 0 ? 50 - index : 50 + index);
    let previous = 0;
    let x = 0;
    const reach = { left: 0, right: 0 };
    leaf.strips.forEach((strip, i) => {
      const angle = angleAt(leaf.t, (i + 0.5) / count, curl);
      const turn = angle - previous;
      previous = angle;
      x += Math.cos(angle) / count;
      reach.right = Math.max(reach.right, x);
      reach.left = Math.max(reach.left, -x);
      strip.el.style.transform = `rotateY(${((-turn * 180) / Math.PI).toFixed(3)}deg)`;
      const near = angleAt(leaf.t, i / count, curl);
      const far = angleAt(leaf.t, (i + 1) / count, curl);
      for (const [face, sign] of [[strip.front, 1], [strip.back, -1]] as const) {
        const dark = (a: number) => (0.34 * Math.sin(a) ** 1.4).toFixed(3);
        const [from, to] = sign === 1 ? [near, far] : [far, near];
        (face.lastElementChild as HTMLElement).style.background =
          `linear-gradient(90deg, rgb(var(--shade) / ${dark(from)}), rgb(var(--shade) / ${dark(to)}))`;
      }
    });
    return reach;
  }
}

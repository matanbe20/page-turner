import type { BookView } from './flip';
import type { Layout } from './layout';
import type { Actions } from './main';

/** Share of a page, measured from its outer side, that turns it when clicked. */
const EDGE = 0.24;

/** Mouse, touch and keyboard control of the book. */
export function attachInput(
  stage: HTMLElement,
  view: BookView,
  layout: () => Layout,
  actions: Actions,
): void {
  const isRtl = () => document.documentElement.dir === 'rtl';

  /** Horizontal pointer position, growing in the reading direction of the book. */
  const across = (event: MouseEvent) => (isRtl() ? -event.clientX : event.clientX);

  /** Pointer position relative to the spine (or to the inner edge of a single page). */
  const local = (event: MouseEvent) => {
    const spine = view.el.getBoundingClientRect().left + layout().pageWidth;
    return isRtl() ? spine - event.clientX : event.clientX - spine;
  };

  /** Which way a click at this point turns the page, if at all. */
  const edgeAt = (event: MouseEvent): 1 | -1 | 0 => {
    const { double, pageWidth: w } = layout();
    const x = local(event);
    if (view.current === 0) return x >= 0 && x <= w ? 1 : 0;
    if (view.current === view.lastView) {
      return double ? (x <= 0 && x >= -w ? -1 : 0) : x >= 0 && x <= w ? -1 : 0;
    }
    const zone = Math.max(44, w * EDGE);
    if (x > w - zone) return x < w + 60 ? 1 : 0;
    if (double ? x < -w + zone : x < zone) return x > (double ? -w - 60 : -60) ? -1 : 0;
    return 0;
  };

  let press: { id: number; x: number; y: number; at: number; edge: 1 | -1 | 0; start: number } | null = null;
  let dragging = false;
  let dragHandled = false;
  let lastX = 0;
  let lastAt = 0;
  let speed = 0;

  const isControl = (event: Event) => (event.target as Element).closest?.('button, a');

  stage.addEventListener('pointerdown', (event) => {
    if (press || (event.pointerType === 'mouse' && event.button !== 0)) return;
    dragHandled = false;
    press = {
      id: event.pointerId,
      x: across(event),
      y: event.clientY,
      at: event.timeStamp,
      edge: edgeAt(event),
      start: local(event),
    };
    lastX = across(event);
    lastAt = event.timeStamp;
    speed = 0;
  });

  // The middle of the page stays selectable with a mouse; the edges do not.
  stage.addEventListener('mousedown', (event) => {
    if (edgeAt(event) && !isControl(event)) event.preventDefault();
  });

  stage.addEventListener('pointermove', (event) => {
    if (!press) {
      if (event.pointerType === 'mouse') {
        const edge = isControl(event) ? 0 : edgeAt(event);
        stage.dataset.edge = edge === 1 ? 'next' : edge === -1 ? 'previous' : '';
      }
      return;
    }
    if (event.pointerId !== press.id) return;
    const dx = across(event) - press.x;
    const dy = event.clientY - press.y;
    if (!dragging && !dragHandled && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) {
      if (event.pointerType === 'mouse' && !press.edge) return;
      dragHandled = true;
      dragging = view.grab(dx < 0 ? 1 : -1, press.start);
      if (dragging) stage.setPointerCapture(event.pointerId);
    }
    if (dragging) {
      // Relative to where the drag began: the book itself moves while a page turns.
      view.drag(press.start + dx);
    }
    if (event.timeStamp > lastAt) {
      const now = (across(event) - lastX) / (event.timeStamp - lastAt);
      speed = speed * 0.4 + now * 0.6;
      lastX = across(event);
      lastAt = event.timeStamp;
    }
  });

  const release = (event: PointerEvent, cancelled: boolean) => {
    if (!press || event.pointerId !== press.id) return;
    const { x, y, at, edge } = press;
    press = null;
    const dx = across(event) - x;
    if (dragging) {
      dragging = false;
      if (event.timeStamp - lastAt > 120) speed = 0;
      const along = dx < 0 ? -speed : speed;
      const complete = !cancelled && (along > 0.35 || (view.dragProgress > 0.42 && along > -0.35));
      view.drop(complete);
      return;
    }
    if (cancelled) return;
    if (dragHandled) {
      // Reduced motion: a swipe turns the page without dragging it.
      if (view.reducedMotion && Math.abs(dx) > 40) (dx < 0 ? actions.next : actions.previous)();
      return;
    }
    const still = Math.abs(dx) < 8 && Math.abs(event.clientY - y) < 8;
    if (still && edge && event.timeStamp - at < 600 && !isControl(event)) {
      (edge === 1 ? actions.next : actions.previous)();
    }
  };
  stage.addEventListener('pointerup', (event) => release(event, false));
  stage.addEventListener('pointercancel', (event) => release(event, true));

  stage.addEventListener('click', (event) => {
    const entry = (event.target as Element).closest<HTMLElement>('[data-goto]');
    if (entry && !dragHandled) actions.goToChapter(Number(entry.dataset.goto));
  });

  addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target as Element;
    const onSlider = target.matches?.('input');
    const onButton = target.matches?.('button');
    if (document.querySelector('dialog[open]')) return;
    let action: (() => void) | undefined;
    switch (event.key) {
      case 'ArrowRight':
        action = onSlider ? undefined : isRtl() ? actions.previous : actions.next;
        break;
      case 'ArrowLeft':
        action = onSlider ? undefined : isRtl() ? actions.next : actions.previous;
        break;
      case 'PageDown':
        action = onSlider ? undefined : actions.next;
        break;
      case 'PageUp':
        action = onSlider ? undefined : actions.previous;
        break;
      case ' ':
        action = onButton || onSlider ? undefined : event.shiftKey ? actions.previous : actions.next;
        break;
      case 'Enter':
        action = !onButton && !onSlider && view.current === 0 ? actions.next : undefined;
        break;
      case 'Home':
        action = onSlider ? undefined : actions.first;
        break;
      case 'End':
        action = onSlider ? undefined : actions.last;
        break;
      case '+':
      case '=':
        action = actions.larger;
        break;
      case '-':
        action = actions.smaller;
        break;
      case 'n':
      case 'N':
        action = actions.toggleTheme;
        break;
      case 's':
      case 'S':
        action = actions.toggleSound;
        break;
      case 'c':
      case 'C':
        action = actions.toggleChapters;
        break;
      case 'l':
      case 'L':
        action = actions.toggleLanguage;
        break;
    }
    if (!action) return;
    event.preventDefault();
    action();
  });
}

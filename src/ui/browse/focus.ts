export const cardId = (id: string) => `card-${id}`;

const FRAMES = 4;

/** Brings the keyboard to a card once the grid has its new layout, or to the page when the card is not in view. */
export function focusCard(id: string | undefined): void {
  let left = FRAMES;
  function next(): void {
    if (left-- > 0) return void requestAnimationFrame(next);
    const card = id === undefined ? null : document.getElementById(cardId(id));
    (card ?? document.querySelector('main'))?.focus({ preventScroll: true });
  }
  next();
}

/** The element that had the focus is gone, so the browser has put it nowhere. */
export const isFocusLost = () => document.activeElement === document.body;

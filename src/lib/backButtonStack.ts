/**
 * Global LIFO stack for Android hardware / gesture Back button handlers.
 * Topmost open modal, preview, or lightbox closes before App navigates back.
 */
type BackHandler = () => boolean | void;

interface Entry {
  id: number;
  handler: BackHandler;
}

const stack: Entry[] = [];
let nextEntryId = 1;

export function pushBackHandler(handler: BackHandler): () => void {
  const id = nextEntryId++;
  stack.push({ id, handler });
  return () => {
    const idx = stack.findIndex((item) => item.id === id);
    if (idx !== -1) {
      stack.splice(idx, 1);
    }
  };
}

/**
 * Invokes the topmost registered Back handler.
 * Returns `true` if a modal/overlay consumed the Back event.
 */
export function dispatchTopBackHandler(): boolean {
  while (stack.length > 0) {
    const top = stack[stack.length - 1];
    const consumed = top.handler();
    if (consumed !== false) {
      return true;
    }
    // If handler explicitly returned false, let it fall through to the next entry
    stack.pop();
  }
  return false;
}

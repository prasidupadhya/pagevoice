import { useEffect, useState } from "react";

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export const moves = () => !still();

/** Runs an animation, unless the reader has asked for less motion. */
export function animate(element, frames, options) {
  if (still()) return;
  return element.animate?.(frames, {
    easing: "cubic-bezier(0.2, 0.7, 0.2, 1)",
    ...options,
  });
}

/** Slides the mark of a chosen option, a pseudo-element of it, over from where
 * the mark is now: at the option that was chosen before, or on its way there. */
export function slideMark(from, to, pseudoElement) {
  if (!from || from === to || !to.animate) return;
  const { transform } = getComputedStyle(from, pseudoElement),
    { a, e, f } = new DOMMatrix(transform);
  animate(
    to,
    {
      transform: [
        `translate(${from.offsetLeft - to.offsetLeft + e}px, ${from.offsetTop - to.offsetTop + f}px) scaleX(${(a * from.offsetWidth) / to.offsetWidth})`,
        "none",
      ],
    },
    { duration: 260, pseudoElement },
  );
}

/** When everything that moves in an element has come to rest. */
export const settled = (element) =>
  Promise.allSettled(
    (element?.getAnimations?.({ subtree: true }) || []).map((a) => a.finished),
  );

/** Whether to still show something that is closing, until it has left. */
export function useLeaving(open, ref) {
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);
  useEffect(() => {
    if (open || !shown) return;
    let waiting = true;
    settled(ref.current).then(() => waiting && setShown(false));
    return () => {
      waiting = false;
    };
  }, [open, shown]);
  return open || shown;
}

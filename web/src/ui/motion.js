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

/** Slides the mark of a chosen option, a pseudo-element of it, over from the
 * option that was chosen before. */
export function slideMark(from, to, pseudoElement) {
  if (!from || from === to) return;
  animate(
    to,
    {
      transform: [
        `translate(${from.offsetLeft - to.offsetLeft}px, ${from.offsetTop - to.offsetTop}px) scaleX(${from.offsetWidth / to.offsetWidth})`,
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

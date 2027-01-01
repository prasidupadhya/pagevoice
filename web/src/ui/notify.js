import { useEffect } from "react";
import { toast } from "sonner";

const LOOK = {
  toast: "toast",
  content: "toast-text",
  actionButton: "small primary",
  closeButton: "icon-button small",
};
let count = 0;

/** A message that can be acted on, with options of its own. */
export const offer = (message, options) =>
  toast(message, { classNames: LOOK, ...options });

/** A short message. The next one takes its place. */
export const notify = (message, action) =>
  toast.success(message, {
    id: "message",
    classNames: LOOK,
    action,
    closeButton: true,
    // Its time starts again only when this changes.
    duration: (action ? 8000 : 5000) + (count++ % 2),
  });

/** Keeps a card among the notices for as long as there is something to show. */
export function useCard(id, card, changes) {
  useEffect(() => {
    if (card)
      toast.custom(() => card, { id, duration: Infinity, dismissible: false });
    else toast.dismiss(id);
  }, changes);
}

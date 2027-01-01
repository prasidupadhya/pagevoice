import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { settled } from "./motion";

export default function Modal({
  title,
  children,
  onClose,
  closeLabel,
  className = "",
}) {
  const ref = useRef(null);
  useEffect(() => {
    const previous = document.activeElement,
      dialog = ref.current;
    dialog.showModal();
    return () => {
      dialog.close();
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  const leave = () => {
    ref.current.classList.add("is-leaving");
    settled(ref.current).then(onClose);
  };
  return (
    <dialog
      ref={ref}
      aria-labelledby="modal-title"
      className={`modal ${className}`}
      onCancel={(e) => {
        e.preventDefault();
        leave();
      }}
      onClick={(e) => {
        if (e.target === ref.current) leave();
      }}
    >
      <header>
        <h2 id="modal-title">{title}</h2>
        <button className="icon-button" onClick={leave} aria-label={closeLabel}>
          <X size={20} />
        </button>
      </header>
      {children}
    </dialog>
  );
}

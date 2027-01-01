import { useState } from "react";
import { bytes } from "../offline/format";
import Modal from "./Modal";

/** A book's title and author, what it stores, and the way to remove it. */
export default function BookDetails({
  book,
  t,
  locale,
  onSave,
  onRemove,
  onClose,
}) {
  const [title, setTitle] = useState(book.title),
    [author, setAuthor] = useState(book.author || "");
  const audio = Object.values(book.prepared).reduce((n, a) => n + a.bytes, 0);
  return (
    <Modal title={t("bookDetails")} closeLabel={t("close")} onClose={onClose}>
      <form
        id="details"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({ title: title.trim() || book.title, author: author.trim() });
        }}
      >
        <label>
          {t("title")}
          <input value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label>
          {t("authorSort")}
          <input value={author} onChange={(e) => setAuthor(e.target.value)} />
        </label>
      </form>
      <p className="muted">
        {[
          book.filename,
          bytes(book.sourceSize),
          audio && t("audioSize", { size: bytes(audio) }),
          t("addedOn", {
            date: new Date(book.created).toLocaleDateString(locale),
          }),
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <div className="button-row modal-actions">
        <button className="ghost danger" onClick={onRemove}>
          {t("remove")}
        </button>
        <button className="primary" form="details">
          {t("save")}
        </button>
      </div>
    </Modal>
  );
}

import { useState } from "react";
import { FileUp } from "lucide-react";
import { textFile } from "../offline/format";
import Modal from "./Modal";

/** Adds a file or a pasted text. `pasted` opens it with the text. */
export default function AddBook({
  t,
  pasted,
  sessionOnly,
  onFile,
  onText,
  onClose,
}) {
  const [text, setText] = useState(pasted),
    [title, setTitle] = useState(""),
    [keep, setKeep] = useState(!sessionOnly);
  return (
    <Modal title={t("add")} onClose={onClose} closeLabel={t("close")}>
      {text === null ? (
        <>
          <button className="drop-well" onClick={() => onFile(keep)}>
            <FileUp size={32} aria-hidden="true" />
            <strong>{t("choose")}</strong>
            <span>{t("dropHint")}</span>
            <small>{t("formats")}</small>
          </button>
          <button className="text-button" onClick={() => setText("")}>
            {t("pasteText")}
          </button>
        </>
      ) : (
        <form
          id="paste"
          onSubmit={(e) => {
            e.preventDefault();
            onText(textFile(text, title), keep);
          }}
        >
          <label>
            {t("pastedText")}
            <textarea
              autoFocus
              required
              rows="9"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t("pasteHint")}
            />
          </label>
          <label>
            {t("title")}
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t("titleHint")}
            />
          </label>
        </form>
      )}
      <label className="keep-choice">
        <input
          type="checkbox"
          checked={keep}
          disabled={sessionOnly}
          onChange={(e) => setKeep(e.target.checked)}
        />
        <span>
          <strong>{t(keep ? "keep" : "session")}</strong>
          <small>{t(keep ? "keepHelp" : "sessionHelp")}</small>
        </span>
      </label>
      {sessionOnly && <p className="notice">{t("storageUnavailable")}</p>}
      {text !== null && (
        <div className="button-row modal-actions">
          <button onClick={onClose}>{t("cancel")}</button>
          <button className="primary" form="paste" disabled={!text.trim()}>
            {t("addText")}
          </button>
        </div>
      )}
    </Modal>
  );
}

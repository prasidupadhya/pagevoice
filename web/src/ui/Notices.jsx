import { AlertCircle, Check, LoaderCircle, X } from "lucide-react";
import { Toaster } from "sonner";

/** Where everything that comes up by itself is shown. It lies over the page, so
 * that nothing moves. */
export function Notices({ inReader, raised, t }) {
  const offset = {
    top: "calc(var(--bar) + var(--space-3))",
    right: "var(--space-4)",
    bottom: `calc(${raised ? "72px + " : ""}var(--space-4) + env(safe-area-inset-bottom))`,
    left: "var(--space-4)",
  };
  return (
    <Toaster
      expand
      visibleToasts={4}
      gap={8}
      position={inReader ? "top-right" : "bottom-right"}
      offset={offset}
      mobileOffset={{ ...offset, top: "calc(2 * var(--bar))" }}
      style={{ "--width": "400px", fontFamily: "inherit" }}
      toastOptions={{
        unstyled: true,
        closeButtonAriaLabel: t("dismiss"),
      }}
      icons={{
        success: <Check size={16} aria-hidden="true" />,
        close: <X size={16} />,
      }}
      containerAriaLabel={t("notices")}
    />
  );
}

export function ErrorCard({ file, message, details, onRetry, onClose, t }) {
  return (
    <div className="banner error-banner" role="alert">
      <AlertCircle size={20} aria-hidden="true" />
      <div className="banner-body">
        <strong>{t("errorTitle")}</strong>
        <p>
          {file && <span className="error-file">{file}: </span>}
          {message}
        </p>
        {details && (
          <details>
            <summary>{t("details")}</summary>
            <code>{details}</code>
          </details>
        )}
        {onRetry && (
          <button className="small" onClick={onRetry}>
            {t("retry")}
          </button>
        )}
      </div>
      <button
        className="icon-button small"
        aria-label={t("dismiss")}
        onClick={onClose}
      >
        <X size={18} />
      </button>
    </div>
  );
}

export function ImportCard({ progress, text, onCancel, t }) {
  const title = t("importing", { name: progress.name });
  return (
    <section className="banner import-progress" aria-label={title}>
      <LoaderCircle className="spin" size={20} aria-hidden="true" />
      <div className="banner-body">
        <strong>
          {title}
          {progress.queue && (
            <span className="muted">
              {" "}
              · {t("importingQueue", progress.queue)}
            </span>
          )}
        </strong>
        <p aria-live="polite">{text}</p>
        <progress
          value={progress.current + (progress.fraction || 0)}
          max={progress.total}
          aria-label={text}
        />
        <small className="muted">
          {progress.large ? t("largeFile") : t("importLocal")}
        </small>
      </div>
      <button className="small" onClick={onCancel}>
        {t("cancel")}
      </button>
    </section>
  );
}

/** One of the free books on its way here. */
export const FetchCard = ({ title, t }) => (
  <div className="banner">
    <LoaderCircle className="spin" size={20} aria-hidden="true" />
    <strong className="banner-body">{t("fetchingBook", { title })}</strong>
  </div>
);

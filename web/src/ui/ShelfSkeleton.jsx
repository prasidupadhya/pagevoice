// Placeholder with the same grid as the real shelf, so content does not jump in.
export default function ShelfSkeleton({ t }) {
  return (
    <section className="skeleton" aria-busy="true">
      <p className="sr-only">{t("loadingLibrary")}</p>
      <div className="shelf-heading" />
      <div className="shelf-grid">
        {[0, 1, 2, 3].map((i) => (
          <span className="cover" key={i} />
        ))}
      </div>
    </section>
  );
}

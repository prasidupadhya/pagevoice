import { CHAPTER, END, PART, fold, isBookTitle, titleKind } from "./titles";

/** Honest, source-labelled structure classification; weak sections stay unknown. */
export function analyzeSections(book) {
  const chapters = book.chapters || [];
  const normalizedTitles = chapters.map((chapter) => fold(chapter.title));
  const firstExplicitChapter = chapters.findIndex((chapter) =>
    new RegExp(
      `^(?:${CHAPTER}) (?:1|i|one|uno|primero|premier|un|eins|primo|um|primeiro|первая|१|एक)${END}|^(?:erstes kapitel|первая глава|(?:पहला|पहिलो) (?:अध्याय|परिच्छेद))`,
      "u",
    ).test(fold(chapter.title)),
  );
  const wordsIn = (chapter) =>
    (chapter.sentences || []).reduce(
      (count, sentence) =>
        count + String(sentence).trim().split(/\s+/u).filter(Boolean).length,
      0,
    );
  // A paper or an article is read from its beginning.
  const isPaper =
    book.format !== "epub" &&
    firstExplicitChapter < 0 &&
    chapters.reduce((count, chapter) => count + wordsIn(chapter), 0) < 30000;
  // Whatever comes before a preface is not the story yet either.
  const lastPreface = chapters.findLastIndex(
    (chapter, index) =>
      index < firstExplicitChapter &&
      (chapter.role || titleKind(chapter.title)) === "front_matter",
  );
  const sections = chapters.map((chapter, index) => {
    const title = String(chapter.title || "");
    const role = chapter.role || "";
    const evidence = chapter.evidence || "spine";
    const semanticKind = [
      "chapter",
      "front_matter",
      "back_matter",
      "unclassified",
    ].includes(role)
      ? role
      : "";
    const keywordKind =
      isPaper && /^introdu/u.test(fold(title)) ? "" : titleKind(title);
    let kind = "unclassified";
    let confidence = "low";
    let source = chapter.source || "document";
    let reason = "unknown_boundary";

    const sentences = chapter.sentences || [],
      words = wordsIn(chapter);
    // A title page, a dedication or a list, however the contents list names it.
    const early = index < firstExplicitChapter,
      named = isBookTitle(title, book.title),
      opening =
        index < lastPreface ||
        (early && named) ||
        (words < 300 &&
          (named || (early && !/\s\S*\d|\s[ivx]+$/u.test(fold(title)))));

    if (chapter.reviewedKind) {
      kind = chapter.reviewedKind;
      confidence = "high";
      source = "manual review";
      reason = "reviewed";
    } else if (semanticKind) {
      kind = semanticKind;
      confidence = "high";
      source = "document role";
      reason = "document_role";
    } else if (["navigation", "outline", "bookmark"].includes(evidence)) {
      kind = keywordKind || (opening ? "front_matter" : "chapter");
      confidence = "high";
      source = evidence;
      reason = keywordKind ? "navigation_with_title" : "navigation_boundary";
    } else if (keywordKind) {
      kind = keywordKind;
      confidence = "medium";
      source = "title keyword";
      reason = "title_keyword";
    } else if (
      evidence === "heading" &&
      /^(?:\d+[.)]\s+\S+|[ivxlcdm]+\.?$)/iu.test(fold(title))
    ) {
      kind = "chapter";
      confidence = "medium";
      source = "heading";
      reason = "explicit_heading";
    } else if (
      firstExplicitChapter > 0 &&
      index < firstExplicitChapter &&
      ["spine", "page-fallback"].includes(evidence)
    ) {
      // Position alone is a review hint, not enough to silently label front matter.
      reason = "before_first_chapter";
    }

    const flags = [];
    if (
      new Set(normalizedTitles).has(normalizedTitles[index]) &&
      normalizedTitles.filter((value) => value === normalizedTitles[index])
        .length > 1
    )
      flags.push("duplicate_title");
    if (words < 20) flags.push("tiny_section");
    if (words > 12000) flags.push("huge_section");
    return {
      index,
      title,
      kind,
      confidence,
      source,
      reason,
      excerpt: sentences.slice(0, 2).join(" ").slice(0, 600),
      sentenceCount: sentences.length,
      wordCount: words,
      flags,
      subkind:
        new RegExp(
          `^(?:${PART})\\s+\\S|^\\S+ (?:teil|часть|भाग|खंड|खण्ड)${END}`,
          "u",
        ).test(fold(title)) && kind === "chapter"
          ? "part_divider"
          : null,
      review:
        confidence === "low" || kind === "unclassified" || flags.length > 0,
      sourceAnchor: chapter.source || "",
    };
  });
  const chapterStart = sections.findIndex(
    (section) =>
      section.kind === "chapter" &&
      !(section.subkind === "part_divider" && section.wordCount < 20),
  );
  const unknownStart = sections.findIndex(
    (section) => section.kind === "unclassified",
  );
  const narrativeStart = sections.findIndex(
    (section) => !["front_matter", "back_matter"].includes(section.kind),
  );
  const startChapter =
    chapterStart >= 0 && !isPaper
      ? chapterStart
      : unknownStart >= 0 && !isPaper
        ? unknownStart
        : Math.max(0, narrativeStart);
  return {
    sections,
    startChapter,
    reviewCount: sections.filter((section) => section.review).length,
  };
}

export function applySectionReview(book, index, patch) {
  const chapters = book.chapters.map((chapter, chapterIndex) => {
    if (chapterIndex !== index) return chapter;
    return {
      ...chapter,
      title: patch.title?.trim() || chapter.title,
      reviewedKind: patch.kind || chapter.reviewedKind,
    };
  });
  return {
    ...book,
    chapters,
    startChapter: patch.startHere ? index : book.startChapter,
    analysis: analyzeSections({ ...book, chapters }),
  };
}

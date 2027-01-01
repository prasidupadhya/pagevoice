import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  PenLine,
  Play,
} from "lucide-react";
import { paragraphsOf, picturesOf } from "../browser/paragraphs";
import { titleParts } from "../browser/titles";
import { highlightParts } from "./find";
import Picture from "./Picture";

const MEASURES = { narrow: "28em", medium: "34em", wide: "42em" };
const TOOLS_WIDTH = 250;

const marked = (text, query) =>
  query
    ? highlightParts(text, query).map((part, i) =>
        part.match ? <mark key={i}>{part.text}</mark> : part.text,
      )
    : text;

const Paragraph = memo(function Paragraph({
  chapter,
  section,
  first,
  end,
  speaking,
  active,
  found,
  bookmarks,
  query,
  labels,
  actions,
}) {
  // The tools open above the sentence's first line and stay on the page.
  const activate = (s, element) => {
    const line = element.getClientRects()[0],
      page = element.parentNode.getBoundingClientRect();
    element.style.setProperty(
      "--shift",
      `${Math.min(0, page.right - line.left - TOOLS_WIDTH)}px`,
    );
    // Below the sentence when there is no room above it.
    element.toggleAttribute(
      "data-below",
      line.top - element.closest(".page").getBoundingClientRect().top < 56,
    );
    actions.current.activate(s);
  };
  return (
    <p>
      {section.sentences.slice(first, end).map((text, i) => {
        const s = first + i,
          id = `${chapter}:${s}`,
          saved = !!bookmarks?.includes(id);
        return [
          <span
            key={s}
            className={`sentence ${speaking === s ? "speaking" : ""} ${active === s ? "active" : ""} ${found === s ? "find-current" : ""}`}
            data-sentence={id}
            aria-current={speaking === s ? "true" : undefined}
            onFocus={(e) => activate(s, e.currentTarget)}
            onClick={(e) => {
              if (e.target.closest("button") || getSelection()?.toString())
                return;
              if (active === s) actions.current.activate(null);
              else activate(s, e.currentTarget);
            }}
          >
            {saved && (
              <Bookmark
                className="sentence-saved"
                fill="currentColor"
                aria-hidden="true"
              />
            )}
            <span className={`sentence-text ${speaking === s ? "lit" : ""}`}>
              {marked(text, query)}
            </span>
            <span className="sentence-tools">
              <button
                aria-label={`${labels.listenHere} · ${s + 1}`}
                onClick={() => actions.current.listen(s)}
              >
                <Play size={14} fill="currentColor" aria-hidden="true" />
                {labels.listenHere}
              </button>
              <button
                aria-label={`${labels.bookmark} · ${s + 1}`}
                title={labels.bookmark}
                aria-pressed={saved}
                onClick={() => actions.current.bookmark(s)}
              >
                <Bookmark size={16} fill={saved ? "currentColor" : "none"} />
              </button>
              <button
                aria-label={`${labels.editSentence} · ${s + 1}`}
                title={labels.editSentence}
                onClick={() => actions.current.edit(s)}
              >
                <PenLine size={16} />
              </button>
            </span>
          </span>,
          " ",
        ];
      })}
    </p>
  );
});

/** One section of the book, set in paragraphs. Only those near the viewport are
 * rendered. `target` is the sentence to bring into view. */
export default function Page({
  book,
  chapter,
  target,
  playback,
  prefs,
  t,
  query,
  match,
  onListen,
  onBookmark,
  onEdit,
  onShow,
  onRead,
}) {
  const [active, setActive] = useState(null),
    [headingHeight, setHeadingHeight] = useState(0);
  const scroll = useRef(null),
    heading = useRef(null),
    followed = useRef(null),
    settled = useRef(false),
    actions = useRef({});
  const section = book.chapters[chapter],
    { sentences } = section,
    paragraphs = useMemo(() => paragraphsOf(section), [section]),
    pictures = useMemo(
      () => picturesOf(section, paragraphs),
      [section, paragraphs],
    ),
    { number, name } = titleParts(section.title);
  const virtual = useVirtualizer({
    count: paragraphs.length,
    getScrollElement: () => scroll.current,
    estimateSize: (i) => {
      const [first, end] = paragraphs[i],
        lines = sentences
          .slice(first, end)
          .join(" ")
          .split("\n")
          .reduce((n, line) => n + Math.ceil(line.length / 68), 0);
      return prefs.textSize * (1.7 * lines + 0.9);
    },
    overscan: 4,
    scrollMargin: headingHeight,
  });
  const labels = useMemo(
    () => ({
      listenHere: t("listenHere"),
      bookmark: t("bookmark"),
      editSentence: t("editSentence"),
    }),
    [prefs.locale],
  );
  actions.current = {
    activate: setActive,
    listen: (s) => {
      setActive(null);
      onListen(chapter, s);
    },
    bookmark: (s) => onBookmark(chapter, s),
    edit: (s) => onEdit(chapter, s),
  };
  const spoken =
    ["playing", "paused", "starting"].includes(playback.status) &&
    playback.row?.chapter === chapter
      ? playback.row.sentence
      : -1;

  // The section's title is read before its first sentence.
  const announcing = spoken === 0 && playback.time < playback.lead;

  const elementOf = (s) =>
    scroll.current?.querySelector(`[data-sentence="${chapter}:${s}"]`);
  /** Where a sentence starts, as a fraction of the page's visible height. */
  const heightOf = (element) => {
    const view = scroll.current.getBoundingClientRect();
    return (element.getClientRects()[0].top - view.top) / view.height;
  };

  // Arrow and page keys scroll the text without a click first.
  useEffect(() => {
    if (document.activeElement === document.body)
      scroll.current.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setHeadingHeight(entry.target.offsetHeight),
    );
    observer.observe(heading.current);
    return () => observer.disconnect();
  }, []);

  // Bring the target into view. Paragraph heights are estimates until they are
  // rendered, so the position is corrected over a few frames.
  useEffect(() => {
    const { sentence, align } = target;
    settled.current = false;
    let frame,
      passes = 0;
    const settle = () => {
      const element = elementOf(sentence);
      if (sentence === 0 && align === "start") scroll.current.scrollTop = 0;
      else if (element)
        scroll.current.scrollTop +=
          (heightOf(element) - (align === "start" ? 0.06 : 0.35)) *
          scroll.current.clientHeight;
      else
        virtual.scrollToIndex(
          paragraphs.findIndex(([, end]) => sentence < end),
          { align },
        );
      if (++passes < 6) frame = requestAnimationFrame(settle);
      else settled.current = true;
    };
    frame = requestAnimationFrame(settle);
    return () => cancelAnimationFrame(frame);
  }, [target]);

  // Follow the voice down the page, unless the reader has scrolled away from it.
  useEffect(() => {
    if (spoken < 0 || playback.status === "paused") return;
    const last = followed.current,
      previous = last !== null && elementOf(last),
      away =
        last !== null &&
        (!previous || Math.abs(heightOf(previous) - 0.5) > 0.6);
    followed.current = spoken;
    const element = elementOf(spoken);
    if (away || !element) return;
    const height = heightOf(element);
    if (height > 0.12 && height < 0.7) return;
    scroll.current.scrollBy({
      top: (height - 0.3) * scroll.current.clientHeight,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
    });
  }, [spoken, playback.status]);

  // Remember the first sentence on the page while reading without audio.
  useEffect(() => {
    const element = scroll.current;
    let timer;
    const save = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!settled.current) return;
        const top = element.getBoundingClientRect().top + 8,
          first = [...element.querySelectorAll("[data-sentence]")].find(
            (s) => [...s.getClientRects()].at(-1)?.bottom > top,
          );
        if (first)
          onRead(chapter, Number(first.dataset.sentence.split(":")[1]));
      }, 700);
    };
    element.addEventListener("scroll", save, { passive: true });
    return () => {
      clearTimeout(timer);
      element.removeEventListener("scroll", save);
    };
  }, [chapter, onRead]);

  const items = virtual.getVirtualItems();
  return (
    <div
      className="page"
      ref={scroll}
      tabIndex={-1}
      data-font={prefs.font}
      style={{
        "--reading-size": `${prefs.textSize}px`,
        "--measure": MEASURES[prefs.width],
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && active !== null) {
          e.stopPropagation();
          setActive(null);
        }
      }}
    >
      <article>
        <header ref={heading}>
          {section.part && (
            <p className="page-part">
              <span className={announcing ? "lit" : undefined}>
                {section.part}
              </span>
            </p>
          )}
          <h1 aria-label={number && section.title}>
            {number && (
              <span className="page-number">
                <span className={announcing ? "lit" : undefined}>
                  {number}
                </span>{" "}
              </span>
            )}
            <span className={announcing ? "lit" : undefined}>{name}</span>
          </h1>
        </header>
        <div
          className="page-text"
          style={{ height: virtual.getTotalSize() }}
          lang={book.language}
          dir="auto"
        >
          {items.map(({ index, start }) => {
            const [first, end] = paragraphs[index],
              within = (s) => (s >= first && s < end ? s : -1);
            return (
              <div
                key={index}
                className="paragraph"
                data-index={index}
                ref={virtual.measureElement}
                style={{ transform: `translateY(${start - headingHeight}px)` }}
              >
                {pictures.get(index)?.map((image) => (
                  <Picture key={image.path} book={book} {...image} />
                ))}
                <Paragraph
                  chapter={chapter}
                  section={section}
                  first={first}
                  end={end}
                  speaking={announcing ? -1 : within(spoken)}
                  active={active === null ? -1 : within(active)}
                  found={
                    match?.chapter === chapter ? within(match.sentence) : -1
                  }
                  bookmarks={book.bookmarks}
                  query={query}
                  labels={labels}
                  actions={actions}
                />
                {index === paragraphs.length - 1 &&
                  pictures
                    .get(index + 1)
                    ?.map((image) => (
                      <Picture key={image.path} book={book} {...image} />
                    ))}
              </div>
            );
          })}
        </div>
        <nav className="page-turn" aria-label={t("pageTurn")}>
          {[
            [chapter - 1, "previousChapter", ChevronLeft],
            [chapter + 1, "nextChapter", ChevronRight],
          ].map(([to, label, Icon]) =>
            book.chapters[to] ? (
              <button key={label} onClick={() => onShow(to)}>
                <Icon size={18} aria-hidden="true" />
                <span>
                  <small>{t(label)}</small>
                  <span className="page-turn-title">
                    {book.chapters[to].title}
                  </span>
                </span>
              </button>
            ) : (
              <span key={label} />
            ),
          )}
        </nav>
      </article>
    </div>
  );
}

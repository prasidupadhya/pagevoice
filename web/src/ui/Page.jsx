import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Bookmark, PenLine, Play } from "lucide-react";
import { paragraphsOf, picturesOf } from "../browser/paragraphs";
import { titleParts } from "../browser/titles";
import { highlightParts } from "./find";
import { animate, moves } from "./motion";
import Picture from "./Picture";
import { MEASURES, SPACINGS } from "./prefs";

const TOOLS_WIDTH = 250;
const TOOLS_HEIGHT = 56;

const marked = (text, query) =>
  query
    ? highlightParts(text, query).map((part, i) =>
        part.match ? <mark key={i}>{part.text}</mark> : part.text,
      )
    : text;

/** What stands on the page from top to bottom: the title of each section, and
 * below it a row for each of its paragraphs. */
const rowsOf = (chapters) =>
  chapters.flatMap((section, chapter) => {
    const paragraphs = paragraphsOf(section),
      pictures = picturesOf(section, paragraphs);
    return [
      { chapter, heads: true },
      ...paragraphs.map(([first, end], i) => ({
        chapter,
        first,
        end,
        above: pictures.get(i),
        below: i === paragraphs.length - 1 ? pictures.get(i + 1) : undefined,
      })),
    ];
  });

const Title = memo(function Title({ section, part, lit }) {
  const { number, name } = titleParts(section.title),
    mark = lit ? "lit" : undefined;
  return (
    <header>
      {part && (
        <p className="page-part">
          <span className={mark}>{part}</span>
        </p>
      )}
      <h1
        className={name.length > 60 ? "is-long" : undefined}
        aria-label={number && section.title}
      >
        {number && (
          <span className="page-number">
            <span className={mark}>{number}</span>{" "}
          </span>
        )}
        <span className={mark}>{name}</span>
      </h1>
    </header>
  );
});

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
  reachable,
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
      line.top - element.closest(".page").getBoundingClientRect().top <
        TOOLS_HEIGHT,
    );
    actions.current.activate({ chapter, sentence: s });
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
                tabIndex={reachable === s ? 0 : -1}
                aria-label={`${labels.listenHere} · ${s + 1}`}
                onClick={() => actions.current.listen(chapter, s)}
              >
                <Play size={14} fill="currentColor" aria-hidden="true" />
                {labels.listenHere}
              </button>
              <button
                tabIndex={reachable === s ? 0 : -1}
                aria-label={`${labels.bookmark} · ${s + 1}`}
                title={labels.bookmark}
                aria-pressed={saved}
                onClick={() => actions.current.bookmark(chapter, s)}
              >
                <Bookmark size={16} fill={saved ? "currentColor" : "none"} />
              </button>
              <button
                tabIndex={reachable === s ? 0 : -1}
                aria-label={`${labels.editSentence} · ${s + 1}`}
                title={labels.editSentence}
                onClick={() => actions.current.edit(chapter, s)}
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

/** The book as one page that scrolls from its first section to its last. Only
 * what is near the viewport is rendered. `target` is the place to bring into view. */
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
  onSection,
  onRead,
}) {
  const [active, setActive] = useState(null),
    // The Tab key stops at one sentence of the page, not at every one.
    [stop, setStop] = useState(target),
    [width, setWidth] = useState(0);
  const scroll = useRef(null),
    article = useRef(null),
    followed = useRef(null),
    place = useRef(target),
    arriving = useRef(null),
    actions = useRef({});
  const rows = useMemo(() => rowsOf(book.chapters), [book.chapters]),
    letters =
      2 *
      Math.min(
        (innerWidth - 32) / prefs.textSize,
        parseFloat(MEASURES[prefs.width]),
      );
  const estimateSize = (i) => {
    const { chapter, heads, first, end } = rows[i];
    if (heads) return prefs.textSize * 9;
    const lines = book.chapters[chapter].sentences
      .slice(first, end)
      .join(" ")
      .split("\n")
      .reduce((n, line) => n + Math.ceil(line.length / letters), 0);
    return prefs.textSize * (SPACINGS[prefs.spacing] * lines + 0.95);
  };
  // A section begins with its title, unless the line itself is meant.
  const titled = ({ sentence, line }) => !sentence && !line,
    rowOf = (at) =>
      rows.findIndex(
        (row) =>
          row.chapter === at.chapter &&
          (titled(at) ? row.heads : at.sentence < row.end),
      );
  const virtual = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroll.current,
    estimateSize,
    // About where the place is, so that the first thing seen is not the
    // beginning of the book.
    initialOffset: () =>
      rows
        .slice(0, rowOf(target))
        .reduce((offset, _, i) => offset + estimateSize(i), 0),
    overscan: 5,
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
    activate: (at) => {
      setActive(at);
      if (at) setStop(at);
    },
    listen: (ch, s) => {
      setActive(null);
      onListen(ch, s);
    },
    bookmark: onBookmark,
    edit: onEdit,
  };
  const spoken = ["playing", "paused", "starting"].includes(playback.status)
      ? playback.row
      : null,
    // The section's title is read before its first sentence.
    announcing = spoken?.sentence === 0 && playback.time < playback.lead;

  /** The part of the page that the bars do not cover. */
  const view = () => {
    const { top, height } = scroll.current.getBoundingClientRect(),
      { paddingTop, paddingBottom } = getComputedStyle(scroll.current),
      above = parseFloat(paddingTop) || 0;
    return {
      top: top + above,
      height: height - above - (parseFloat(paddingBottom) || 0),
    };
  };
  const elementOf = (at) =>
    scroll.current?.querySelector(
      titled(at)
        ? `[data-title="${at.chapter}"]`
        : `[data-sentence="${at.chapter}:${at.sentence}"]`,
    );
  /** Where a place starts, as a fraction of the page's visible height. */
  const heightOf = (element) => {
    const { top, height } = view();
    return (element.getClientRects()[0].top - top) / height;
  };
  const firstInView = () => {
    const top = view().top + 8;
    return [...scroll.current.querySelectorAll("[data-sentence]")].find(
      (s) => [...s.getClientRects()].at(-1)?.bottom > top,
    );
  };

  /** Puts a place at a height of the page. Rows have estimated heights until they
   * are rendered, so the position is corrected until it holds still. */
  const bring = (to, at) => {
    const index = rowOf(to);
    let passes = 0,
      calm = 0;
    cancelAnimationFrame(arriving.current);
    const step = () => {
      const page = scroll.current,
        before = page.scrollTop,
        element = elementOf(to);
      if (element)
        page.scrollTop +=
          (heightOf(element) - (titled(to) ? 0 : at)) * view().height;
      else page.scrollTop = virtual.getOffsetForIndex(index, "start")?.[0] ?? 0;
      calm = element && Math.abs(page.scrollTop - before) < 1 ? calm + 1 : 0;
      arriving.current =
        calm < 5 && ++passes < 60 ? requestAnimationFrame(step) : null;
    };
    step();
  };

  // Arrow and page keys scroll the text without a click first.
  useEffect(() => {
    if (document.activeElement === document.body)
      scroll.current.focus({ preventScroll: true });
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width),
    );
    observer.observe(article.current);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(arriving.current);
    };
  }, []);

  useLayoutEffect(() => {
    const element = elementOf(target),
      height = element ? heightOf(element) : -1;
    if (height < 0 || height > 1)
      animate(article.current, { opacity: [0, 1] }, { duration: 200 });
    place.current = target;
    setStop(target);
    bring(target, target.align === "start" ? 0.06 : 0.35);
  }, [target]);

  // The same sentence stays at the top when the text is set in another way.
  const setting = [
      prefs.textSize,
      prefs.font,
      prefs.width,
      prefs.spacing,
      width,
    ],
    set = useRef(setting);
  useLayoutEffect(() => {
    const first = !set.current.at(-1);
    set.current = setting;
    if (!first && arriving.current === null) bring(place.current, 0.02);
  }, setting);

  // Follow the voice down the page, unless the reader has scrolled away from it.
  useEffect(() => {
    if (!spoken || playback.status === "paused") return;
    const last = followed.current,
      previous = last && elementOf(last);
    followed.current = spoken;
    if (last && (!previous || Math.abs(heightOf(previous) - 0.5) > 0.6)) return;
    const element = elementOf(spoken),
      aim = spoken.sentence ? 0.3 : 0;
    if (!element) return bring(spoken, aim);
    const height = heightOf(element);
    if (height > (spoken.sentence ? 0.12 : 0) - 0.01 && height < aim + 0.4)
      return;
    scroll.current.scrollBy({
      top: (height - aim) * view().height,
      behavior: moves() ? "smooth" : "auto",
    });
  }, [spoken?.id, playback.status]);

  // Remember the first sentence on the page while reading without audio.
  useEffect(() => {
    const element = scroll.current;
    let timer, saving;
    const note = () => {
      if (arriving.current !== null) return;
      const first = firstInView()?.dataset.sentence.split(":").map(Number);
      if (!first) return;
      place.current = { chapter: first[0], sentence: first[1], line: true };
      setStop(place.current);
      saving = setTimeout(() => onRead(...first), 500);
    };
    const moved = () => {
      clearTimeout(timer);
      clearTimeout(saving);
      timer = setTimeout(note, 150);
    };
    element.addEventListener("scroll", moved, { passive: true });
    return () => {
      clearTimeout(timer);
      clearTimeout(saving);
      element.removeEventListener("scroll", moved);
    };
  }, [onRead]);

  /** From the tools of a sentence, the arrow keys lead to the next one's. */
  const step = (e) => {
    const sentence = e.target.closest("[data-sentence]"),
      delta = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!sentence || !delta) return;
    e.preventDefault();
    const all = [...scroll.current.querySelectorAll("[data-sentence]")],
      next = all[all.indexOf(sentence) + delta],
      tool = [...sentence.querySelectorAll("button")].indexOf(e.target);
    if (!next) return;
    // Whoever moves on does not wait for the page to arrive.
    cancelAnimationFrame(arriving.current);
    arriving.current = null;
    next.querySelectorAll("button")[tool].focus({ preventScroll: true });
    // The whole of it, with room for its tools.
    const { top, height } = view(),
      lines = [...next.getClientRects()],
      above = lines[0].top - top - TOOLS_HEIGHT,
      below = lines.at(-1).bottom - top - height + 16;
    if (above < 0 || below > 0)
      scroll.current.scrollTop += above < 0 ? above : Math.min(above, below);
  };

  // The section that the reader has scrolled to.
  const offset = (virtual.scrollOffset || 0) + innerHeight * 0.15,
    here = rows[virtual.getVirtualItemForOffset(offset)?.index]?.chapter;
  useEffect(() => {
    if (arriving.current === null && here !== undefined && here !== chapter)
      onSection(here);
  }, [here]);

  return (
    <div
      className="page"
      ref={scroll}
      tabIndex={-1}
      data-font={prefs.font}
      style={{
        "--reading-size": `${prefs.textSize}px`,
        "--measure": MEASURES[prefs.width],
        "--spacing": SPACINGS[prefs.spacing],
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && active !== null) {
          e.stopPropagation();
          setActive(null);
        } else step(e);
      }}
    >
      <article ref={article}>
        <div
          className="page-text"
          style={{ height: virtual.getTotalSize() }}
          lang={book.language}
        >
          {virtual.getVirtualItems().map(({ index, start }) => {
            const {
                chapter: ch,
                heads,
                first,
                end,
                above,
                below,
              } = rows[index],
              section = book.chapters[ch],
              within = (at) =>
                at?.chapter === ch && at.sentence >= first && at.sentence < end
                  ? at.sentence
                  : -1;
            return (
              <div
                key={index}
                className="paragraph"
                dir="auto"
                data-index={index}
                data-title={heads ? ch : undefined}
                ref={virtual.measureElement}
                style={{ transform: `translateY(${start}px)` }}
              >
                {heads ? (
                  <Title
                    section={section}
                    part={
                      section.part !== book.chapters[ch - 1]?.part &&
                      section.part
                    }
                    lit={announcing && spoken.chapter === ch}
                  />
                ) : (
                  <>
                    {above?.map((image) => (
                      <Picture key={image.path} book={book} {...image} />
                    ))}
                    <Paragraph
                      chapter={ch}
                      section={section}
                      first={first}
                      end={end}
                      speaking={announcing ? -1 : within(spoken)}
                      active={within(active)}
                      found={within(match)}
                      reachable={within(active || stop)}
                      bookmarks={book.bookmarks}
                      query={query}
                      labels={labels}
                      actions={actions}
                    />
                    {below?.map((image) => (
                      <Picture key={image.path} book={book} {...image} />
                    ))}
                  </>
                )}
              </div>
            );
          })}
        </div>
      </article>
    </div>
  );
}

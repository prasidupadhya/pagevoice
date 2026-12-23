import "./landing.css";

// Installed copies of PageVoice used "/" as their start URL. Open the library
// directly for them instead of showing the introduction page.
if (matchMedia("(display-mode: standalone)").matches) location.replace("/app/");

// People who already have a library get a more specific call to action.
globalThis.indexedDB
  ?.databases?.()
  .then((databases) => {
    if (!databases.some((d) => d.name === "pagevoice-offline-v1")) return;
    for (const link of document.querySelectorAll("[data-open-app]"))
      link.textContent = "Open your library";
  })
  .catch(() => {});

// The voice sample: a passage marked sentence by sentence as it is read.
const sample = document.querySelector(".sample"),
  play = sample.querySelector(".play-button"),
  audio = new Audio();
let passage = sample.querySelector("blockquote"),
  typing = "", // "slowly" while a passage is typed, "now" to finish it at once
  resume = "";

const mark = () => {
  const sentences = [...passage.querySelectorAll("[data-at]")],
    current = sentences.findLast((s) => audio.currentTime >= s.dataset.at);
  for (const s of sentences) s.classList.toggle("lit", s === current);
};
const start = () => {
  const { src } = passage.dataset;
  if (audio.getAttribute("src") !== src) audio.src = src;
  audio.play().catch(() => {});
};
const reflect = () => {
  sample.toggleAttribute("data-playing", !audio.paused);
  play.setAttribute(
    "aria-label",
    audio.paused ? "Play the sample" : "Pause the sample",
  );
};
audio.addEventListener("play", reflect);
audio.addEventListener("pause", reflect);
audio.addEventListener("timeupdate", mark);
audio.addEventListener("ended", () => {
  audio.currentTime = 0;
  reflect();
});
play.addEventListener("click", () => {
  if (typing) typing = resume = "now";
  else if (audio.paused) start();
  else audio.pause();
});

// Changing the language retypes the passage. The words are always laid out in
// full and only their colour is held back, so lines never move while they appear.
const caret = sample.querySelector(".caret"),
  untyped = globalThis.Highlight && CSS.highlights ? new Highlight() : null,
  still = matchMedia("(prefers-reduced-motion: reduce)");
if (untyped) CSS.highlights.set("untyped", untyped);
for (const text of sample.querySelectorAll("blockquote")) {
  const nodes = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
  while (nodes.nextNode())
    nodes.currentNode.data = nodes.currentNode.data.replace(/\s+/gu, " ");
}

/** Shows the first `share` of an element's words, by typing time: a typist
 * waits a little at a comma and longer at a full stop. */
function reveal(element, share, withCaret) {
  const nodes = document.createTreeWalker(element, NodeFilter.SHOW_TEXT),
    letters = [];
  while (nodes.nextNode())
    for (let i = 0; i < nodes.currentNode.length; i++)
      letters.push([nodes.currentNode, i]);
  const pause = ([node, i]) =>
      ({ ",": 5, ".": 12 })[node.data[i]] || (node.data[i] === " " ? 1.5 : 1),
    time = share * letters.reduce((sum, letter) => sum + pause(letter), 0);
  let spent = 0,
    count = 0;
  while (count < letters.length && spent < time)
    spent += pause(letters[count++]);
  if (count < letters.length) {
    const rest = new Range();
    rest.setStart(...letters[count]);
    rest.setEndAfter(element.lastChild);
    untyped.add(rest);
  }
  if (!withCaret) return;
  const [node, i] = letters[Math.max(0, count - 1)],
    letter = new Range(),
    page = element.getBoundingClientRect();
  letter.setStart(node, i);
  letter.setEnd(node, i + 1);
  const box = [...letter.getClientRects()].at(-1);
  if (!box) return;
  caret.style.height = `${box.height}px`;
  caret.style.transform = `translate(${(count ? box.right : box.left) - page.left}px, ${box.top - page.top}px)`;
}
let turn = 0;
/** Types an element's words, or erases them; false if another change began. */
const type = (texts, duration, erase) =>
  new Promise((resolve) => {
    const mine = ++turn,
      begun = performance.now();
    const frame = (now) => {
      if (mine !== turn) return resolve(false);
      const part =
        typing === "now" ? 1 : Math.min(1, Math.max(0, now - begun) / duration);
      untyped.clear();
      texts.forEach((text, i) => reveal(text, erase ? 1 - part : part, !i));
      if (part < 1) requestAnimationFrame(frame);
      else resolve(true);
    };
    frame(begun);
  });

const texts = (language) => [
  sample.querySelector(`blockquote[lang=${language}]`),
  sample.querySelector(`[data-lang=${language}]`),
];
const show = (language) => {
  for (const text of sample.querySelectorAll("blockquote, [data-lang]"))
    text.hidden = (text.dataset.lang || text.lang) !== language;
};
async function choose(language) {
  for (const button of sample.querySelectorAll("[data-choose]"))
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.choose === language),
    );
  if (passage.lang === language) return;
  const before = passage.lang;
  if (!audio.paused) resume = "now";
  audio.pause();
  passage = texts(language)[0];
  audio.src = passage.dataset.src;
  const unmark = () => {
    for (const s of sample.querySelectorAll(".lit")) s.classList.remove("lit");
  };
  if (untyped && !still.matches) {
    unmark();
    caret.hidden = false;
    typing = "slowly";
    if (!(await type(texts(before), 320, true))) return;
    show(language);
    if (!(await type(texts(language), 1500))) return;
    caret.hidden = true;
    typing = "";
  } else {
    unmark();
    show(language);
  }
  mark();
  if (resume) start();
  resume = "";
}
for (const button of sample.querySelectorAll("[data-choose]"))
  button.addEventListener("click", () => choose(button.dataset.choose));

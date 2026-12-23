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
let passage = sample.querySelector("blockquote");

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
play.addEventListener("click", () => (audio.paused ? start() : audio.pause()));
for (const choice of sample.querySelectorAll("[data-choose]"))
  choice.addEventListener("click", () => {
    const language = choice.dataset.choose;
    for (const button of sample.querySelectorAll("[data-choose]"))
      button.setAttribute("aria-pressed", String(button === choice));
    for (const text of sample.querySelectorAll("blockquote, [data-lang]"))
      text.hidden = (text.dataset.lang || text.lang) !== language;
    passage = sample.querySelector(`blockquote[lang=${language}]`);
    start();
  });

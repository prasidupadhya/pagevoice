/** What a voice says when it is tried. */
export const SAMPLES = {
  en: "A quiet room, an open book, and a voice that keeps you company.",
  es: "Una habitación tranquila, un libro abierto y una voz que te acompaña.",
  fr: "Une pièce calme, un livre ouvert et une voix qui vous tient compagnie.",
  de: "Ein stilles Zimmer, ein offenes Buch und eine Stimme, die dich begleitet.",
  it: "Una stanza tranquilla, un libro aperto e una voce che ti tiene compagnia.",
  ru: "Тихая комната, открытая книга и голос, который составит вам компанию.",
  hi: "एक शांत कमरा, एक खुली किताब, और साथ निभाती एक आवाज़।",
  ne: "शान्त कोठा, खुला किताब, र तपाईंलाई साथ दिने एउटा आवाज।",
  pt: "Um quarto tranquilo, um livro aberto e uma voz que faz companhia.",
};
// Narration voices for one book: only those that speak its language.
export function voicesFor(voices, language) {
  return voices.filter((voice) => voice.locale.split("-")[0] === language);
}

// "Brad · American English · Male". The language name follows the app's locale.
export function voiceLabel(voice, uiLocale, genderLabels) {
  const parts = [voice.name];
  try {
    const name = new Intl.DisplayNames([uiLocale], { type: "language" }).of(
      voice.locale,
    );
    if (name && name !== voice.locale) parts.push(name);
  } catch {
    // Unsupported locale tag: the name alone is still useful.
  }
  if (voice.gender) parts.push(genderLabels[voice.gender]);
  return parts.join(" · ");
}

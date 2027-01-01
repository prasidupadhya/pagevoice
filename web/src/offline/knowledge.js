// "said Alice": the verbs that introduce a speaker, in every language read here.
const SAID =
    "said|asked|replied|whispered|dijo|preguntó|respondió|susurró|dit|demanda|répondit|murmura|sagte|fragte|antwortete|flüsterte|disse|chiese|rispose|sussurrò|perguntou|respondeu|sussurrou|сказала?|спросила?|ответила?|прошептала?",
  NAME = "\\p{Lu}[\\p{L}'’-]+",
  AFTER = new RegExp(`(?:${SAID})\\s+(${NAME}(?:\\s+${NAME})?)`, "u"),
  BEFORE = new RegExp(`(${NAME})\\s+(?:${SAID})(?!\\p{L})`, "u");
/** Dialogue attribution is deliberately conservative and reviewable. */
export function detectCharacters(book) {
  const counts = new Map(),
    speakers = {};
  for (const character of book.characters?.characters || [])
    if (character.source === "manual review")
      counts.set(character.name, { ...character, count: 0 });
  const add = (name, row, source) => {
    const cleaned = name.replace(/^[\s—–"“«]+|[\s”».,:;!?]+$/gu, "").trim();
    if (
      !cleaned ||
      cleaned.length > 50 ||
      /^(The|This|That|He|She|They|It|I|We|You|El|Ella|Él|Los|La|Il|Elle|Ils|Le|Les|On|Er|Sie|Es|Der|Die|Das|Ich|Wir|Lui|Lei|Io|Ele|Ela|Eu|O|A|Он|Она|Они|Я|Мы|Вы|Ты|Это)$/u.test(
        cleaned,
      )
    )
      return;
    const previous = counts.get(cleaned) || {
      name: cleaned,
      count: 0,
      source,
      first: row,
    };
    previous.count++;
    counts.set(cleaned, previous);
    return cleaned;
  };
  for (const [chapter, c] of book.chapters.entries())
    for (const [sentence, text] of c.sentences.entries()) {
      if (!/["“„«»”]|^\s*[—–]/u.test(text)) continue;
      const after = text.match(AFTER),
        before = text.match(BEFORE);
      const name = add(
        after?.[1] || before?.[1] || "",
        { chapter, sentence },
        "inferred: dialogue heuristic",
      );
      if (name) speakers[`${chapter}:${sentence}`] = name;
    }
  return {
    characters: [...counts.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, 80),
    speakers: { ...speakers, ...book.manualSpeakers },
  };
}

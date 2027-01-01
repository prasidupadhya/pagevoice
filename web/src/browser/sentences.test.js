import { describe, expect, it } from "vitest";
import { splitSentences } from "./sentences";

describe("English and Spanish sentence boundaries", () => {
  it.each([
    [
      "es",
      "El Sr. García llegó a las 3.14. Después salió.",
      ["El Sr. García llegó a las 3.14.", "Después salió."],
    ],
    [
      "es",
      "«Primera frase. Segunda frase». Ella sonrió.",
      ["«Primera frase.", "Segunda frase».", "Ella sonrió."],
    ],
    [
      "en",
      "“First sentence. Second sentence.” She smiled.",
      ["“First sentence.", "Second sentence.”", "She smiled."],
    ],
    [
      "en",
      "Dr. Reed paid $3.50. He left.",
      ["Dr. Reed paid $3.50.", "He left."],
    ],
    [
      "es",
      "La Dra. Ruiz llegó.otra frase empieza.",
      ["La Dra. Ruiz llegó.", "otra frase empieza."],
    ],
    [
      "en",
      "Visit https://example.com/help. Then email a@b.com.",
      ["Visit https://example.com/help.", "Then email a@b.com."],
    ],
    [
      "es",
      "Vio árboles, flores, etc. Después salió.",
      ["Vio árboles, flores, etc.", "Después salió."],
    ],
    [
      "en",
      "1. The first choice. 2. The second choice.",
      ["1. The first choice.", "2. The second choice."],
    ],
    [
      "en",
      "The U.S. economy grew. Dr. Reed agreed.",
      ["The U.S. economy grew.", "Dr. Reed agreed."],
    ],
    [
      "en",
      "He said no. She left. See no. 5 for more.",
      ["He said no.", "She left.", "See no. 5 for more."],
    ],
    ["en", "'Hello.' She smiled.", ["'Hello.'", "She smiled."]],
    [
      "en",
      "“Why can’t you?” asked his mother. “I can!” he said. “Good.” He left.",
      [
        "“Why can’t you?” asked his mother.",
        "“I can!” he said.",
        "“Good.”",
        "He left.",
      ],
    ],
  ])(
    "splits %s text without damaging punctuation",
    (language, text, expected) => {
      expect(splitSentences(text, language)).toEqual(expected);
    },
  );

  it("normalizes whitespace, keeps line breaks and returns no empty sentence", () => {
    expect(splitSentences("  First.\n\nSecond!  ", "en")).toEqual([
      "First.\n",
      "Second!",
    ]);
    expect(splitSentences("  \n ", "es")).toEqual([]);
  });
});

describe("sentence boundaries in the other languages", () => {
  it.each([
    [
      "fr",
      "M. Dupont dit : « Je pars. » Puis il sortit. « Déjà ? » demanda-t-elle. C’était en 52 av. J.-C. à Alésia.",
      [
        "M. Dupont dit : « Je pars. »",
        "Puis il sortit.",
        "« Déjà ? » demanda-t-elle.",
        "C’était en 52 av. J.-C. à Alésia.",
      ],
    ],
    [
      "de",
      "Am 14. März kam Hr. Weber an. »Gehst du?«, fragte sie. „Ja.“ Er ging, z. B. nach Köln. Das war 1936. Dann kam der Krieg.",
      [
        "Am 14. März kam Hr. Weber an.",
        "»Gehst du?«, fragte sie.",
        "„Ja.“",
        "Er ging, z. B. nach Köln.",
        "Das war 1936.",
        "Dann kam der Krieg.",
      ],
    ],
    [
      "it",
      "Il sig. Rossi tacque. «Te ne vai?» chiese lei. Vedi pag. 12.",
      ["Il sig. Rossi tacque.", "«Te ne vai?» chiese lei.", "Vedi pag. 12."],
    ],
    [
      "pt",
      "O Sr. Silva e D. Maria saíram. — Já vai? — perguntou ela.",
      ["O Sr. Silva e D. Maria saíram.", "— Já vai?", "— perguntou ela."],
    ],
    [
      "ru",
      "В 1865 г. он уехал. Это был А. С. Пушкин, т. е. поэт. — Куда? — спросила она.",
      [
        "В 1865 г. он уехал.",
        "Это был А. С. Пушкин, т. е. поэт.",
        "— Куда?",
        "— спросила она.",
      ],
    ],
    [
      "hi",
      "डॉ. शर्मा आए। “कहाँ जा रहे हो?” उसने पूछा। वह चुप रहा।",
      ["डॉ. शर्मा आए।", "“कहाँ जा रहे हो?”", "उसने पूछा।", "वह चुप रहा।"],
    ],
    [
      "ne",
      "वि.सं. २०७२ मा डा. शर्मा १५ कि.मी. हिँडे। उचाइ ७.८ मिटर थियो॥ “के भयो?” मैले सोधेँ।",
      [
        "वि.सं. २०७२ मा डा. शर्मा १५ कि.मी. हिँडे।",
        "उचाइ ७.८ मिटर थियो॥",
        "“के भयो?”",
        "मैले सोधेँ।",
      ],
    ],
  ])("splits %s", (language, text, sentences) => {
    expect(splitSentences(text, language)).toEqual(sentences);
  });
});

it("splits languages without rules of their own where the browser does", () => {
  expect(splitSentences("吾輩は猫である。名前はまだ無い。", "ja")).toEqual([
    "吾輩は猫である。",
    "名前はまだ無い。",
  ]);
  expect(splitSentences("Det var en gång. Hon log!", "sv")).toEqual([
    "Det var en gång.",
    "Hon log!",
  ]);
});

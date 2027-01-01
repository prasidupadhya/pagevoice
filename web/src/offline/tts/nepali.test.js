import { expect, it } from "vitest";
import { breaths, signs, soundOf } from "./juneli";
import { spokenNepali } from "./nepali";

it("says Nepali numbers, dates, times and money the way people do", () => {
  for (const [written, spoken] of [
    [
      "विद्यालयमा ३५० जना विद्यार्थी र १,२५० वटा किताब थिए।",
      "विद्यालयमा तीन सय पचास जना विद्यार्थी र एक हजार दुई सय पचास वटा किताब थिए।",
    ],
    ["२,९१,६४,५७८", "दुई करोड एकान्नब्बे लाख चौँसट्ठी हजार पाँच सय अठहत्तर"],
    ["सन् १९९० मा", "सन् उन्नाइस सय नब्बेमा"],
    ["मिति २०८०/०५/१२ गते", "मिति दुई हजार असी साल भदौ बाह्र गते"],
    ["७:३० बजे र १०:१५ मा", "साढे सात बजे र सवा दश बजे"],
    ["रु. १,२५०", "एक हजार दुई सय पचास रुपैयाँ"],
    ["रु १० लाख", "दश लाख रुपैयाँ"],
    ["८,८४८.८६ मिटर", "आठ हजार आठ सय अठचालीस दशमलव आठ छ मिटर"],
    ["५-६ जना, १०-१५ दिन", "पाँच छ जना, दशदेखि पन्ध्र दिन"],
    ["१ लो, ५ औँ, २१औं", "पहिलो, पाँचौँ, एक्काइसौँ"],
    ["फोन ०१-४४३", "फोन शून्य एक, चार चार तीन"],
    ["५०%", "पचास प्रतिशत"],
  ])
    expect(spokenNepali(written)).toBe(spoken);
});

it("says abbreviations in full, and pauses at brackets and dashes", () => {
  for (const [written, spoken] of [
    ["वि. सं. २००७ मा डा. शर्मा", "विक्रम संवत् दुई हजार सातमा डाक्टर शर्मा"],
    ["एस.एल.सी. पास", "एसएलसी पास"],
    ["“ऊ… आयो” — एक्लै (चुपचाप)।", "ऊ, आयो, एक्लै, चुपचाप।"],
    ["दु:ख र पुन: भेट", "दुःख र पुनः भेट"],
  ])
    expect(spokenNepali(written)).toBe(spoken);
});

it("spells English words and names with Nepali letters", () => {
  const words = new Map([
    ["laptop", "ल्यापटप"],
    ["USB", "युएसबी"],
  ]);
  expect(spokenNepali("Laptop मा USB", words)).toBe("ल्यापटपमा युएसबी");
  // Not in the list: by its sound, or letter by letter.
  expect(spokenNepali("Budapest र BBC", words)).toBe("बुडापेस्ट र बीबीसी");
});

it("gives a consonant without its vowel a sign of its own", () => {
  expect(signs("नमस्ते।")).toEqual([93, 20, 25, 66, 16, 86, 95, 93]);
  // A full stop is added, unknown signs become one space.
  expect(signs("घर*ö")).toEqual([93, 4, 27, 93, 95, 93]);
});

it("breathes at a comma, before a linking word, or between words", () => {
  const long = "ठूलो रूख ".repeat(9).trim();
  expect(breaths(`${long}, ${long}। ठीक छ।`)).toEqual([
    `${long},`,
    `${long}।`,
    "ठीक छ।",
  ]);
  expect(breaths(`${long} तर ${long}।`)).toEqual([long, `तर ${long}।`]);
  for (const part of breaths("अनन्त ".repeat(80)))
    expect(part.length).toBeLessThanOrEqual(120);
});

it("turns frequencies into sound", () => {
  const bins = 961,
    frames = 12,
    real = new Float32Array(bins * frames);
  // One tone, four turns long in each frame.
  for (let frame = 0; frame < frames; frame++) real[frame * bins + 4] = 960;
  const sound = soundOf(real, new Float32Array(real.length));
  expect(sound.length).toBe(frames * 480);
  for (let i = 1000; i < 4000; i += 7)
    expect(sound[i]).toBeCloseTo(
      (4 / 3) * Math.cos((2 * Math.PI * 4 * (i + 720)) / 1920),
      3,
    );
});

// Folded like the text, so without accents.
const STOPWORDS = Object.fromEntries(
  Object.entries({
    en: "a an and are as at be been but by for from had has have he her hers him his i if in into is it its me my of on or our she so than that the their them then there they this to was we were what when where which who will with you your",
    es: "a al algo como con contra cual cuando de del desde donde el ella ellas ellos en entre era es esa ese eso esta este esto fue ha hasta la las le les lo los mas me mi mis ni no o para pero por que se sin su sus te tu tus un una uno unas unos y ya",
    fr: "a au aux avec ce ces cette dans de des du elle elles en est et etait eux il ils je la le les leur lui ma mais me mes moi mon ne nos notre nous on ou par pas pour qu que qui sa se ses son sont sur ta te tes toi ton tu un une vos votre vous y",
    de: "aber als am an auch auf aus bei bin bist da das dass dem den der des die du durch ein eine einem einen einer er es fur hat hatte ich ihr ihre im in ist ja kann man mich mir mit nach nicht noch nur ob oder sein seine sich sie sind so uber um und uns unter vom von vor war was wenn wer wie wir zu zum zur",
    it: "a ad al alla anche che chi ci come con da dal dalla degli dei del della delle di e ed era gli ha i il in io la le lei lo loro lui ma mi ne nel nella no noi non o per piu quando se si sono su sua sue suo suoi tra tu un una uno vi voi",
    pt: "a ao aos as ate com como da das de do dos e ela elas ele eles em entre era essa esse esta este eu foi ha isso isto ja lhe mais mas me meu minha na nas nem no nos nao o os ou para pela pelo por quando que se sem ser seu seus so sua suas te um uma voce",
    ru: "а без бы был была были было в вам вас во вот все всего вы да для до его ее ей ему если есть еще же за и из или им их к как ко когда кто ли мне мы на над не него нее нет ни них но ну о об он она они от по под при с со так там то тоже только ты у уже чем что чтобы это этот я",
    hi: "अपने अपनी आप इस उस उसके उसने एक और कर का कि की के को कुछ गई गया जो तक तुम तो था थी थे ने पर भी मैं में यह या ये रहा रही रहे लिए वह वे से हम ही है हैं हो",
    ne: "अनि आफ्नो उनी उनको उनले उसको उसले एउटा एक कि के को का की गरेको गर्ने छ छन् त तर त्यो त्यस नै पनि पछि भने भएको मा मेरो मैले यो यस र रहेको लागि ले वा हामी हुने हुन्छ हो",
  }).map(([language, words]) => [language, new Set(words.split(" "))]),
);

export function foldSearchText(value) {
  return String(value || "")
    .toLocaleLowerCase()
    .replace(/ñ/g, "\uE000")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\uE000/g, "ñ");
}

export function queryTerms(value, language) {
  return (
    foldSearchText(value)
      .match(/[\p{L}\p{M}\p{N}]+/gu)
      ?.filter((word) => word.length > 1 && !STOPWORDS[language]?.has(word)) ||
    []
  );
}

/** Build once in the parsing worker; this compact record list stays in memory. */
export function buildSearchIndex(book) {
  return (book.chapters || []).flatMap((chapter, chapterIndex) =>
    (chapter.sentences || []).map((text, sentenceIndex) => ({
      chapter: chapterIndex,
      sentence: sentenceIndex,
      tokens: queryTerms(text, book.language),
    })),
  );
}

export function searchBook(book, query, chapterFilter = "") {
  const terms = [
    ...new Set(queryTerms(String(query).slice(0, 500), book.language)),
  ];
  if (!terms.length) return [];
  const index = book.searchIndex || buildSearchIndex(book);
  return index
    .filter(
      (record) =>
        (chapterFilter === "" || record.chapter === Number(chapterFilter)) &&
        record.tokens.length,
    )
    .map((record) => {
      const tokenSet = new Set(record.tokens);
      const matched = terms.filter((term) => tokenSet.has(term));
      if (!matched.length) return null;
      const chapter = book.chapters[record.chapter];
      const match = matched.length === terms.length ? "exact" : "partial";
      const sentences = chapter.sentences || [];
      return {
        chapter: record.chapter,
        sentence: record.sentence,
        title: chapter.title,
        text: sentences[record.sentence],
        context: [
          sentences[record.sentence - 1],
          sentences[record.sentence + 1],
        ]
          .filter(Boolean)
          .join(" … "),
        citation: `${String(record.chapter + 1).padStart(4, "0")}-${String(record.sentence + 1).padStart(5, "0")}`,
        match,
        matchedTerms: matched,
        score:
          match === "exact"
            ? 100 + matched.length
            : 20 + matched.length / terms.length,
      };
    })
    .filter(Boolean)
    .sort(
      (a, b) =>
        b.score - a.score || a.chapter - b.chapter || a.sentence - b.sentence,
    )
    .slice(0, 100);
}

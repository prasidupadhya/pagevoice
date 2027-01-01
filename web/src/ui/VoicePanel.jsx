import { useEffect, useState } from "react";
import { LoaderCircle, Plus, Volume2, X } from "lucide-react";
import { LANGUAGES } from "../browser/languages";
import { voiceLabel } from "../offline/voices";

/** How words of this book are said: { written: spoken }. */
function Pronunciation({ book, t, run, busy, onSay, onPreview }) {
  const [written, setWritten] = useState(""),
    [spoken, setSpoken] = useState("");
  const say = book.settings.say || {};
  return (
    <section>
      <h2>{t("pronunciation")}</h2>
      <p className="muted">{t("pronunciationHelp")}</p>
      <ul className="rows">
        {Object.entries(say).map(([word, sound]) => (
          <li key={word}>
            <span>
              {word}
              <small>{sound}</small>
            </span>
            <button
              className="icon-button"
              disabled={busy}
              aria-label={`${t("preview")} · ${word}`}
              title={t("preview")}
              onClick={() => run(() => onPreview(sound))}
            >
              <Volume2 size={18} />
            </button>
            <button
              className="icon-button"
              disabled={busy}
              aria-label={`${t("removeWord")} · ${word}`}
              title={t("removeWord")}
              onClick={() => {
                const rest = { ...say };
                delete rest[word];
                onSay(rest);
              }}
            >
              <X size={18} />
            </button>
          </li>
        ))}
      </ul>
      <form
        className="add-row"
        onSubmit={(e) => {
          e.preventDefault();
          onSay({ ...say, [written.trim()]: spoken.trim() });
          setWritten("");
          setSpoken("");
        }}
      >
        <label>
          {t("written")}
          <input
            value={written}
            onChange={(e) => setWritten(e.target.value)}
            placeholder="Hermione"
            maxLength={80}
          />
        </label>
        <label>
          {t("spoken")}
          <input
            value={spoken}
            onChange={(e) => setSpoken(e.target.value)}
            placeholder="Her-my-oh-nee"
            maxLength={120}
          />
        </label>
        <button
          type="submit"
          disabled={busy || !written.trim() || !spoken.trim()}
        >
          <Plus size={16} aria-hidden="true" />
          {t("addWord")}
        </button>
      </form>
    </section>
  );
}

export default function VoicePanel({
  book,
  api,
  voices,
  locale,
  t,
  run,
  busy,
}) {
  const [sample, setSample] = useState(null),
    [name, setName] = useState("");
  // A sample ends with the page it belongs to.
  const { refs } = api;
  useEffect(() => () => refs.current.player?.stopPreview(), [refs]);
  const genders = { male: t("voiceMale"), female: t("voiceFemale") },
    characters = book.characters?.characters || [];
  const preview = (voice) =>
    run(async () => {
      setSample({ voice, loaded: 0 });
      try {
        await api.preview(book, voice, ({ loaded, total }) =>
          setSample({ voice, loaded, total }),
        );
      } finally {
        setSample(null);
      }
    });
  const cast = (character, voice) => {
    // "Narrator's voice" removes the character's own voice.
    const cast = { ...book.settings.cast };
    if (voice) cast[character] = voice;
    else delete cast[character];
    run(() => api.settings(book.id, { cast }));
  };
  const addCharacter = (e) => {
    e.preventDefault();
    const added = name.trim();
    if (!added) return;
    run(async () => {
      await api.update(book.id, {
        characters: {
          ...book.characters,
          characters: [
            ...characters.filter((c) => c.name !== added),
            { name: added, count: 0, source: "manual review" },
          ],
        },
      });
      setName("");
    });
  };
  return (
    <>
      <section>
        <h1>{t("voice")}</h1>
        <p className="muted">{t("voiceHelp")}</p>
        <fieldset className="voices">
          <legend>{t("voicePicker")}</legend>
          {!voices.length && <p>{t("noVoices")}</p>}
          <ul className="rows">
            {voices.map((voice) => {
              const [title, ...about] = voiceLabel(
                voice,
                locale,
                genders,
              ).split(" · ");
              return (
                <li key={voice.id}>
                  <label>
                    <input
                      type="radio"
                      name="narration-voice"
                      value={voice.id}
                      checked={book.settings.voice === voice.id}
                      onChange={() =>
                        run(() => api.settings(book.id, { voice: voice.id }))
                      }
                    />
                    <span>
                      {title}
                      <small>{about.join(" · ")}</small>
                    </span>
                  </label>
                  {sample?.voice === voice.id && sample.total && (
                    <progress
                      value={sample.loaded}
                      max={sample.total}
                      aria-label={t("loadingVoice")}
                    />
                  )}
                  <button
                    className="icon-button"
                    disabled={busy}
                    aria-label={`${t("preview")} · ${title}`}
                    title={t("preview")}
                    onClick={() => preview(voice.id)}
                  >
                    {sample?.voice === voice.id ? (
                      <LoaderCircle className="spin" size={18} />
                    ) : (
                      <Volume2 size={18} />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </fieldset>
        <div className="form-grid">
          <label>
            {t("bookLanguage")}
            <select
              value={book.language}
              onChange={(e) =>
                run(() => api.changeLanguage(book.id, e.target.value))
              }
            >
              {!(book.language in LANGUAGES) && (
                <option value={book.language}>
                  {new Intl.DisplayNames([locale], { type: "language" }).of(
                    book.language,
                  )}
                </option>
              )}
              {Object.entries(LANGUAGES).map(([code, name]) => (
                <option value={code} key={code}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>
      <Pronunciation
        book={book}
        t={t}
        run={run}
        busy={busy}
        onSay={(say) => run(() => api.settings(book.id, { say }))}
        onPreview={(text) => api.preview(book, undefined, undefined, text)}
      />
      <section>
        <h2>{t("cast")}</h2>
        <p className="muted">
          {t(characters.length ? "heuristicNotice" : "noCharacters")}
        </p>
        <ul className="rows">
          {characters.map((character) => (
            <li key={character.name}>
              <span>
                {character.name}
                {character.count > 0 && (
                  <small>{t("lines", { n: character.count })}</small>
                )}
              </span>
              <select
                aria-label={`${t("voicePicker")} · ${character.name}`}
                value={book.settings.cast[character.name] || ""}
                onChange={(e) => cast(character.name, e.target.value)}
              >
                <option value="">{t("defaultVoice")}</option>
                {voices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {voiceLabel(v, locale, genders)}
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
        <form className="add-row" onSubmit={addCharacter}>
          <input
            aria-label={t("characterName")}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("characterName")}
            maxLength={50}
          />
          <button type="submit" disabled={!name.trim()}>
            <Plus size={16} aria-hidden="true" />
            {t("addCharacter")}
          </button>
        </form>
      </section>
    </>
  );
}

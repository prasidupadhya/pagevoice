import { useState } from "react";
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  ChevronUp,
  ChevronDown,
  LoaderCircle,
} from "lucide-react";
import BookLine from "./BookLine";
import { readyRun } from "../offline/render";
import { sentenceCount } from "../offline/library";
import { voiceById } from "../offline/engines";
import { duration, errorCode } from "../offline/format";

const RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const STATUS = {
  idle: "ready",
  gesture: "tapAudio",
  starting: "starting",
  playing: "playing",
  paused: "paused",
  finished: "finished",
  error: "paused",
};
const percentOf = ({ loaded, total }) =>
  Math.floor((100 * loaded) / Math.max(1, total));

export default function PlayerBar({
  book,
  api,
  t,
  playback,
  preparation,
  position,
  voiceReady,
  rate,
  onRate,
  onVoice,
  onSeek,
  onLocate,
}) {
  const [expanded, setExpanded] = useState(false);
  const { player, queue } = api.refs.current;
  const row = playback.row || position,
    section = book.chapters[row.chapter] || book.chapters[0],
    status = playback.status || "idle",
    playing = status === "playing",
    waiting = ["buffering", "starting"].includes(status),
    preparing = ["preparing", "loading"].includes(preparation.status),
    prepared = Object.keys(book.prepared).length,
    total = sentenceCount(book),
    // The voice files are being fetched for the first time.
    voiceLoad = preparation.status === "loading" && preparation.voice;
  const statusText = () => {
    if (status !== "buffering") return t(STATUS[status] || "ready");
    if (voiceLoad) return `${t("loadingVoice")} · ${percentOf(voiceLoad)}%`;
    const target = playback.target || position,
      { count, required } = readyRun(book, target.chapter, target.sentence);
    return t("buffering", { ready: count, required });
  };
  return (
    <section
      className={`player ${expanded ? "is-expanded" : ""}`}
      aria-label={t("audioPlayer")}
    >
      <BookLine book={book} row={row} t={t} onSeek={onSeek} />
      {voiceReady ? null : (
        <p className="player-notice">
          {t("voiceMissing")}{" "}
          <button className="text-button" onClick={onVoice}>
            {t("voice")}
          </button>
        </p>
      )}
      <div className="player-row">
        <button
          className="player-now"
          onClick={onLocate}
          title={t("showPosition")}
        >
          <span className="player-title">{section.title}</span>
          <span className="player-sub">
            {waiting && (
              <LoaderCircle className="spin" size={14} aria-hidden="true" />
            )}
            <span className="player-status">{statusText()}</span>
            {!waiting && (
              <span className="player-count">
                {t("sentenceOf", {
                  current: Math.min(row.sentence + 1, section.sentences.length),
                  total: section.sentences.length,
                })}
              </span>
            )}
          </span>
        </button>
        <div className="player-controls">
          <button
            className="icon-button"
            aria-label={t("previous")}
            onClick={() => player.next(-1)}
            disabled={!playback.row}
          >
            <SkipBack size={20} />
          </button>
          <button
            className="play-button"
            aria-label={t(
              playing || waiting
                ? "pause"
                : status === "gesture"
                  ? "tapAudio"
                  : "play",
            )}
            onClick={() => api.togglePlayback(book)}
          >
            {playing || waiting ? (
              <Pause size={24} fill="currentColor" strokeWidth={0} />
            ) : (
              <Play size={24} fill="currentColor" strokeWidth={0} />
            )}
          </button>
          <button
            className="icon-button"
            aria-label={t("next")}
            onClick={() => player.next(1)}
            disabled={!playback.row}
          >
            <SkipForward size={20} />
          </button>
        </div>
        <div className="player-options">
          <label>
            <span>{t("speed")}</span>
            <select
              aria-label={t("playbackSpeed")}
              value={rate}
              onChange={(e) => onRate(Number(e.target.value))}
            >
              {RATES.map((n) => (
                <option value={n} key={n}>
                  {n}×
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>{t("sleep")}</span>
            {/* The player owns the timer; it may end or be changed elsewhere. */}
            <select
              value={api.playback.sleepMinutes || 0}
              onChange={(e) => player.sleep(Number(e.target.value))}
            >
              <option value="0">{t("sleepOff")}</option>
              {[15, 30, 60].map((n) => (
                <option key={n} value={n}>
                  {t("minutes", { n })}
                </option>
              ))}
            </select>
          </label>
          {voiceReady && (
            <button className="ghost player-voice" onClick={onVoice}>
              <SlidersHorizontal size={16} aria-hidden="true" />
              <span className="sr-only">{t("voicePicker")}: </span>
              {voiceById(book.settings.voice)?.name}
            </button>
          )}
        </div>
        <button
          className="icon-button player-more"
          aria-expanded={expanded}
          aria-controls="player-details"
          aria-label={t(expanded ? "hideAudioOptions" : "audioOptions")}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? <ChevronDown size={20} /> : <ChevronUp size={20} />}
        </button>
      </div>
      {expanded && (
        <div className="player-details" id="player-details">
          <div className="player-preparation">
            <p>
              <span>{t(prepared >= total ? "complete" : "progressLabel")}</span>
              <strong>
                {prepared} / {total}
              </strong>
            </p>
            <progress
              aria-label={t("progressLabel")}
              value={prepared}
              max={total}
            />
          </div>
          {prepared < total && (
            <button
              onClick={() =>
                preparing
                  ? queue.pause()
                  : queue
                      .prepare(book.id, position.chapter, 0)
                      .catch((e) => api.setError(errorCode(e)))
              }
              disabled={!voiceReady}
            >
              {t(
                preparing
                  ? "pausePreparation"
                  : preparation.status === "paused"
                    ? "resumePreparation"
                    : "prepare",
              )}
            </button>
          )}
          <p className="fine-print">
            {preparing && preparation.eta > 0
              ? `${t("eta", { time: duration(preparation.eta) })} `
              : ""}
            {preparation.rtf > 1 && (
              <strong className="warning">{t("slow")} </strong>
            )}
            {t("preparingNote")}
          </p>
        </div>
      )}
    </section>
  );
}

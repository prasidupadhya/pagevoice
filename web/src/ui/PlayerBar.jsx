import { useState } from "react";
import {
  Download,
  X,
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
import Modal from "./Modal";
import { sentenceCount } from "../offline/library";
import { voiceById } from "../offline/engines";
import { bytes, duration, errorCode, timeText } from "../offline/format";
import { RATES } from "./prefs";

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
  secondsLeft,
  summary,
  line,
  onRate,
  onToggle,
  silent,
  onVoice,
  onSeek,
  onLocate,
}) {
  const [expanded, setExpanded] = useState(false),
    [deleting, setDeleting] = useState(false);
  const { player, queue } = api.refs.current;
  const section = book.chapters[position.chapter] || book.chapters[0],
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
    return voiceLoad
      ? `${t("loadingVoice")} · ${percentOf(voiceLoad)}%`
      : t("preparing");
  };
  const { saving } = api,
    audioBytes = Object.values(book.prepared).reduce((n, a) => n + a.bytes, 0),
    save = (chapter) =>
      api.saveAudio(book.id, chapter).catch((e) => api.setError(errorCode(e)));
  return (
    <section
      className={`player ${expanded ? "is-expanded" : ""}`}
      aria-label={t("audioPlayer")}
    >
      {line || <BookLine book={book} row={position} t={t} onSeek={onSeek} />}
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
          <span className="player-title">
            {summary ? `${t("summary")} · ${summary.title}` : section.title}
          </span>
          <span className="player-sub">
            {waiting && (
              <LoaderCircle className="spin" size={14} aria-hidden="true" />
            )}
            {!silent && <span className="player-status">{statusText()}</span>}
            {!waiting && !(silent && summary) && (
              <span className="player-count">
                {t(summary ? "timeLeft" : "leftInSection", {
                  time: timeText(secondsLeft, t),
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
            onClick={onToggle}
            disabled={silent}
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
              onChange={(e) =>
                player.sleep(Number(e.target.value) || e.target.value)
              }
            >
              <option value="0">{t("sleepOff")}</option>
              <option value="section">{t("sleepSection")}</option>
              {[15, 30, 45, 60].map((n) => (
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
              <strong>{Math.floor((100 * prepared) / total)}%</strong>
            </p>
            <progress
              aria-label={t("progressLabel")}
              value={prepared}
              max={total}
            />
          </div>
          <div className="button-row">
            {prepared < total && (
              <button
                className="small"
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
            {saving?.id === book.id ? (
              <button className="small" onClick={api.cancelSaving}>
                <LoaderCircle className="spin" size={16} aria-hidden="true" />
                {t("savingAudio", {
                  percent: Math.floor((100 * saving.done) / saving.total),
                })}
                <X size={16} aria-hidden="true" />
                <span className="sr-only">{t("cancel")}</span>
              </button>
            ) : (
              <>
                <button
                  className="small"
                  disabled={!voiceReady || !!saving}
                  onClick={() => save(position.chapter)}
                >
                  <Download size={16} aria-hidden="true" />
                  {t("saveSection")}
                </button>
                <button
                  className="small"
                  disabled={!voiceReady || !!saving}
                  onClick={() => save()}
                >
                  <Download size={16} aria-hidden="true" />
                  {t("saveBook")}
                </button>
              </>
            )}
            {prepared > 0 && !saving && (
              <button className="small ghost" onClick={() => setDeleting(true)}>
                {t("deleteAudio", { size: bytes(audioBytes) })}
              </button>
            )}
          </div>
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
      {deleting && (
        <Modal
          title={t("deleteAudioTitle")}
          closeLabel={t("close")}
          onClose={() => setDeleting(false)}
        >
          <p>{t("deleteAudioBody", { size: bytes(audioBytes) })}</p>
          <div className="button-row modal-actions">
            <button onClick={() => setDeleting(false)}>{t("cancel")}</button>
            <button
              className="danger"
              onClick={() => {
                setDeleting(false);
                api
                  .deleteAudio(book.id)
                  .catch((e) => api.setError(errorCode(e)));
              }}
            >
              {t("deleteAudioConfirm")}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}

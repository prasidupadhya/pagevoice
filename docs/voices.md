# Voices

Every voice runs in the reader's browser, on the processor, with files that are fetched
once and checked against pinned hashes. This page records why these voices were chosen
(December 2026).

| Language | Default | Others | Model | First fetch |
| --- | --- | --- | --- | ---: |
| English | Hadley | Harper, Everly, Easton, Trevor (US); Bryony, Imogen, Hugh, Edwin (UK) | [Phonon 31M](https://huggingface.co/gradium/phonon-31m-en), Apache-2.0 | about 72 MB |
| Spanish | Dora | Alex | [Kokoro 82M](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX), Apache-2.0 | about 127 MB |
| Spanish | | Sharvard | [Piper](https://huggingface.co/rhasspy/piper-voices), MIT; CC BY 3.0 speech data | about 111 MB |

The Dora and Alex voices come from Kokoro's Spanish set, which does not state a region.
PageVoice gives them Castilian pronunciation.

## Method

Twenty English and sixteen Spanish passages were read by each voice: fiction with
dialogue, long sentences, numbers, dates, abbreviations and headings.

- **Naturalness:** [UTMOS](https://github.com/tarepan/SpeechMOS), a model that predicts
  the 1–5 score listeners would give. Higher is better.
- **Accuracy:** word error rate (WER) after transcription by Whisper large-v3-turbo.
  Lower is better. Part of it is the transcriber's own error.
- **Speed:** seconds of computing per second of speech, in Chromium on an Apple M3 Pro.
  Below 1 keeps ahead of playback.

These are automatic measures on a small set, not a listening test with people. Small
differences between scores mean little.

## Results

| Voice | Language | UTMOS | WER % | Outcome |
| --- | --- | ---: | ---: | --- |
| Phonon Hadley | English | 4.47 | 2.4 | **Default** |
| Phonon Everly | English | 4.41 | 2.1 | Offered |
| Phonon Easton | English | 4.40 | 2.4 | Offered |
| Phonon Trevor | English | 4.36 | 1.9 | Offered |
| Kokoro Heart | English | 4.47 | 1.9 | Replaced: equal score, seven times slower |
| Kokoro Dora | Spanish | 3.62 | 0.0 | **Default** |
| Kokoro Alex | Spanish | 3.30 | 0.0 | Offered |
| Piper Sharvard, female | Spanish | 3.43 | 2.4 | Offered: the fastest Spanish voice |
| Piper DaveFX | Spanish | 2.56 | 4.0 | Removed: the old default and the weakest |

| Voice | Before | Now |
| --- | ---: | ---: |
| English default | 2.10 (Kokoro) | 0.30 (Phonon) |
| Dora | 1.96 | 0.68 |
| Sharvard | | 0.30 |

Dora became faster because the site now sends the headers that let WebAssembly use
several threads.

In [Artificial Analysis's blind votes](https://artificialanalysis.ai/text-to-speech/leaderboard),
Phonon 31M (1105) also ranks above Kokoro (1060) for English.

## Considered and not used

- **[Supertonic 3](https://huggingface.co/Supertone/supertonic-3):** it scored well in
  Spanish (3.94) but misread numbers, and its OpenRAIL-M licence restricts use.
- **Phonon Spanish:** its CC BY-NC licence does not allow commercial use, which the MIT
  licence of this project would suggest is allowed.
- **[Kitten TTS](https://huggingface.co/KittenML/kitten-tts-2-mini):** close to Phonon
  in English, with no advantage that would justify a second English model.

## What happens before a sentence is read

`web/src/offline/tts/spoken.js` rewrites only what a voice would read wrongly: Roman
numerals in headings, web addresses, citation marks such as `[41, 44]`, and Spanish
abbreviations and grouped digits. The text on the page never changes.

Books saved with a voice that was removed switch to the closest current one, and their
audio is made again.

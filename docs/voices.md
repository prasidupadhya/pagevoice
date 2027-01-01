# Voices

Every voice runs in the reader's browser, on the processor, with files that are fetched
once and checked against pinned hashes. This page records why these voices were chosen
(January 2027).

| Language | Default | Others | Model | First fetch |
| --- | --- | --- | --- | ---: |
| English | Hadley | Harper, Everly, Easton, Trevor (US); Bryony, Imogen, Hugh, Edwin (UK) | [Phonon 31M](https://huggingface.co/gradium/phonon-31m-en), Apache-2.0 | 73 MB |
| Spanish | Elena | Mateo, Sofia, Pablo | [Kitten TTS 2 Nano](https://huggingface.co/KittenML/kitten-tts-2-nano), Apache-2.0 | 53 MB |
| French | Nicolas | Juliette, Gabriel | Kitten TTS 2 Nano | 53 MB |
| German | Mia | Lukas, Anna, Paul | Kitten TTS 2 Nano | 53 MB |
| Italian | Francesca | Giorgio, Alessandro, Davide | Kitten TTS 2 Nano | 53 MB |
| Portuguese (Brazil) | Larissa | Juliana, Caio, Gustavo | Kitten TTS 2 Nano | 53 MB |
| Russian | Olga | Alexei, Tatiana, Sergei | Kitten TTS 2 Nano | 53 MB |
| Hindi | Ananya | Vikram, Priya, Arjun | Kitten TTS 2 Nano | 53 MB |
| Nepali | Juneli | Sagar | [Juneli](https://github.com/EigenOrbitLLC/nepali-voice) by EigenOrbit LLC, CC BY 4.0 | 47 MB |

Each Kitten language is a model of 19 MB. The other 34 MB, the runtime and the eSpeak NG
phonemizer, are shared, so a second language adds 19 MB. Nepali
needs 32 MB of its own and 15 MB of that runtime.

## Method

Twenty English, sixteen Spanish and eight passages in each other language were read by
each voice: fiction with dialogue, long sentences, numbers, dates, abbreviations and
headings.

- **Naturalness:** [UTMOS](https://github.com/tarepan/SpeechMOS), a model that predicts
  the 1–5 score listeners would give. Higher is better. It was trained mostly on
  English, so scores compare voices within one language, not between languages.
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
| Kitten Elena | Spanish | 4.02 | 1.1 | **Default** |
| Kitten Mateo | Spanish | 3.78 | 1.1 | Offered |
| Kitten Pablo | Spanish | 3.68 | 1.1 | Offered |
| Kitten Sofia | Spanish | 3.55 | 1.1 | Offered |
| Kokoro Dora | Spanish | 3.49 | 0.7 | Replaced: lower score, five times slower |
| Kokoro Alex | Spanish | 3.24 | | Replaced |
| Kitten Nicolas, Juliette, Gabriel | French | 3.28, 3.16, 2.92 | 3.1, 3.1, 3.9 | Offered |
| Kitten Mia, Lukas, Anna, Paul | German | 4.25, 3.97, 3.90, 3.58 | 1.9 each | Offered |
| Kitten Francesca, Giorgio, Alessandro, Davide | Italian | 4.19, 3.79, 3.77, 3.62 | 1.9, 1.9, 2.9, 2.9 | Offered |
| Kitten Larissa, Juliana, Caio, Gustavo | Portuguese | 4.21, 4.13, 3.98, 3.42 | about 4.2 | Offered |
| Kitten Olga, Alexei, Tatiana, Sergei | Russian | 3.84, 3.75, 3.73, 3.38 | 9.0, 9.0 (first two) | Offered |
| Kitten Ananya, Vikram, Arjun, Priya | Hindi | 4.10, 3.50, 3.36, 3.03 | 7.9, 9.3 (first two) | Offered |
| Juneli, Sagar | Nepali | 2.60, 2.69 | see below | Offered |

In Spanish, French, German, Italian and Portuguese, all the errors above 1% are numbers
that the transcriber writes as digits ("vingt-trois", 23). In Russian and Hindi, part is
spelling (ё and е, nuqta) and part is single words misheard.

### Nepali

The project [BoliAtlas](https://github.com/prasidupadhya/boliatlas) lists the open Nepali
voices. Juneli is the only one that is clear, small and free to use: its makers measured
4.7% (woman) and 6.5% (man) wrong letters, against 5% for a model two and a half times
its size and 12 to 17% for the other small ones. The Sakhiya voices do not allow
commercial use. Whisper knows Nepali poorly, so it was used only to compare Juneli with
itself, in wrong letters for the woman and the man:

- its 16-bit files 17% and about 16%, our 8-bit files 20% and 16%, which is the spread
  between two runs;
- the 8-bit files in the manner it learned from audiobooks 15% and 16%, which is the one
  used.

`web/scripts/shrink-juneli.py` makes the 8-bit files. They are served by the site, since
no host that the content policy allows has them.

| Voice | Seconds of work per second heard |
| --- | ---: |
| English (Phonon) | 0.30 |
| Spanish before (Kokoro Dora) | 0.68 |
| Spanish now (Kitten Elena) | 0.13 |
| Nepali (Juneli) | 0.09 |

In [Artificial Analysis's blind votes](https://artificialanalysis.ai/text-to-speech/leaderboard),
Phonon 31M (1105) also ranks above Kokoro (1060) for English.

## Considered and not used

- **Kitten TTS 2 Mini and Pico:** in Spanish, the larger Mini scored 3.1 to 3.7 and was
  five times slower than Nano. The smaller Pico scored 2.5 to 3.3.
- **[Supertonic 3](https://huggingface.co/Supertone/supertonic-3):** it scored well in
  Spanish (3.94) but misread numbers, and its OpenRAIL-M licence restricts use.
- **Phonon in other languages:** its CC BY-NC licence does not allow commercial use,
  which the MIT licence of this project would suggest is allowed.

## What happens before a sentence is read

`web/src/offline/tts/spoken.js` rewrites only what a voice would read wrongly: Roman
numerals, web addresses, citation marks such as `[41, 44]`, and, outside English,
abbreviations, dates, grouped digits and ellipses. Numbers in Russian
and Hindi are written in words, because eSpeak NG runs their parts together. `nepali.js`
does all this for Nepali, and writes English words in Nepali letters. The words a reader added under
**Pronunciation** are replaced first. The text on the page never changes.

Books saved with a voice that was removed switch to the closest current one, and their
audio is made again.

# Roadmap

This page separates what PageVoice does today from what is planned. Nothing under
**Planned** exists in the code. The repository has no Claude or Anthropic API
integration, no API key handling, and no calls to a model on a server.

## Available today

- Import EPUB, PDF, Word, Markdown, text files and saved web pages in the browser, or
  paste a text. Scanned PDFs are read with on-device text recognition (English and
  Spanish), fetched the first time it is needed. 24 free books in eight
  languages come with the site.
- Read with contents, pictures, bookmarks, themes, typeface, text size, line width and
  spacing, and focus mode.
- Summaries of a section, the whole book, or the story so far: made of the book's own
  sentences, or written in new words by a small model that runs on the device and is
  downloaded only on request.
- Listen with [voices](voices.md) in eight languages that run on your device. No text is
  sent anywhere. Speed, sleep timer, sentence-level control, own pronunciations, and
  export as MP3.
- Keyword search across the book, with citations to sections and sentences.
- Library storage in the browser, editable titles, and backup and restore as ZIP files.
- Installed as an app, it opens books from a folder and takes shared files and text.

## Planned: a Claude-based analysis layer

Claude is the intended language model for the features below. None of them is
implemented, and none will be shown as available until it is tested.

1. **Deeper analysis.** More reliable summaries of chapters and themes, and structure
   notes, each built from passages the reader can open.
2. **Source-grounded questions.** Answers to questions about a book, with citations
   to the passages used. When the book does not support an answer, the answer should
   say so rather than guess.
3. **Connecting ideas across long books.** Retrieving relevant passages from across
   the whole book before a model reads them, so that long documents are covered.
4. **Explanations and study help.** Clarifying a passage, defining terms the book
   uses, and preparing questions for review, always tied to the source text.
5. **Better narration preparation.** Narration quality depends on the text the voice
   service receives. A language model could help normalize numbers and abbreviations,
   split text at sensible boundaries, and identify who is speaking. The speech itself
   would still come from the voice service.

### Why a language model is needed for these features

Keyword search finds the passages that contain a word. It cannot answer a question
that is spread across several passages, judge whether a passage supports a claim, or
explain an idea in other words. Those tasks need a model that reads the passages
themselves. PageVoice's current search deliberately stops at finding passages, so
that every result can be checked against the book.

Narration has a separate need. The voice reads whatever text it is given. Numbers, abbreviations, footnote markers, and OCR errors are often read wrongly,
and deciding how to read them depends on context. Rules can handle the common cases.
A model can handle the rest, but only if its output is checked against the original
text before it is spoken.

Claude is the planned model for both tasks. Its use is not implemented, and PageVoice
does not claim it is used.

### Privacy consequences

PageVoice's current guarantee is that documents stay in the browser. A Claude feature
would break that guarantee for the text it sends, so the design must keep these rules:

- Off by default. A person turns it on, and each request shows which passages will
  leave the device before it is sent.
- No API key in the frontend or in the repository. Keys need a server that the
  operator controls, or a key that the person supplies and that stays in their
  browser. Either choice needs a separate review.
- Local-only features keep working without it. Search, reading, and local narration
  do not depend on any external model.
- Requests and responses are not stored by PageVoice beyond what the person saves.

### Quality bar before launch

- Answers must cite passages. Citations must be checked against the text.
- Each feature needs a fixed evaluation set with expected results, following the
  approach in [rag-eval.md](rag-eval.md). Results from a retrieval step must not be
  used to generate the expected answers.
- Known limits, such as accuracy on fiction and uncertain speaker attribution, must
  be stated in the interface.

## Other planned work

- Text recognition for the other languages that have a voice.
- Verify Safari (WebKit) behaviour in offline reload and storage on real devices.
- Add accessibility testing with assistive technology, beyond automated checks.

# Design

PageVoice looks like ink on paper with one highlighter pen. The rules are short, so
that new screens can follow them. The tokens are in
[`web/src/styles/tokens.css`](../web/src/styles/tokens.css).

## One colour, one meaning

Yellow marks where the voice is: the sentence being read, the play button, and the
place in the book. Nothing else is yellow. Buttons, links, focus rings and selections
use ink. The spoken sentence also has a line under it, so it does not depend on colour.

## Two typefaces, two jobs

- **Source Serif 4** sets the book's words: text, titles, covers and headlines. Its
  optical sizes keep small text sturdy and large text fine.
- **Hanken Grotesk** sets the app's words, with figures that line up.

A reader can set the book in **Atkinson Hyperlegible Next**, drawn for low vision. All
three are self-hosted, under the SIL Open Font License.

## Alignment

- Every page but the reader has one column (`--page`), and the public pages and the empty
  library have the same three columns in it, so text starts on one of three lines. On a
  phone there is one.
- The top (`.masthead`) is the same on all of them. The name does not move between the
  front page and the app: it stays while the old page fades out and the new one fades in.
- In the reader, the bar, the contents and the player start and end on the same two
  lines (`--inset`). Tabs and play button are centred in the window. An icon button is
  wider than its icon, so it moves out until the icon is on the line.
- A button without a border also moves out until its words are on the line.
- The two passages of the voice sample lie in one place. Changing the language retypes
  the passage, and nothing around it moves.

## The library

- An empty library offers four ways in: a file, pasted text, the free books that come
  with the site, and places with more of them. A new book opens by itself.
- The free books show one language at a time, first the one of the reader's browser.
  They stay within reach under "Add a book".
- The last book is on top, with one button to read on and one to listen on.
- Every book shows how much listening time is left. Its title, author and removal are
  behind one button. A removed book can be brought back for a moment, so nothing asks
  for confirmation first.

## The reader

- One bar at the top, one player at the bottom, and the text between them. On a phone the
  bars lie over the text and leave while someone reads on. They come back as soon as the
  page is pulled down, and the player stays while the book is being read aloud.
- The book is one page from the first section to the last. There is nothing to press at
  the end of a section, and no page that turns by accident.
- Whatever moves the place in the book offers the way back to it.
- The line above the player is the whole book. Each section is a segment as long as its
  text. The dark part has audio ready. It can be dragged or moved with the arrow keys.
- Tools for a sentence appear when the sentence is chosen, not on every line.
- The page follows the voice, and stops following when the reader scrolls away.
- The Tab key stops at one sentence of the page, and the arrow keys lead to the others, so
  the player is never more than a few keys away.
- A summary says where it comes from: each part leads to its place in the book. What an AI
  model wrote is marked as such.

## Notices and motion

- What comes up by itself (an import, an error, a message) lies over the page. Nothing on
  the page moves because of it.
- What opens over the page comes and goes with transitions, so it can be closed while it
  is still opening. It leaves faster than it came.
- Until the typefaces are there, Georgia and Arial stand in, set as wide and as tall.

## Themes

Light, Paper and Night change only the colour tokens. Before a choice is saved, the
theme follows the system.

## Checks

`web/e2e/ui-a11y.spec.js` runs axe (WCAG 2.2 A and AA) on the empty library and the
reader, at 360, 375, 768 and 1440 pixels in all three themes, and fails on sideways
scrolling. `awkward.spec.js` does the same with books that are hard to fit: endless titles,
none at all, right-to-left text and 1,284 sections. Motion is limited to the highlighter
stroke and short transitions, and stops with `prefers-reduced-motion`.

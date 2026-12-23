# Design

PageVoice looks like ink on paper with one highlighter pen. The rules are short, so
that new screens can follow them. The tokens are in
[`web/src/styles/tokens.css`](../web/src/styles/tokens.css).

## One colour, one meaning

Yellow marks where the voice is: the sentence being read, the play button, and the
place in the book. Nothing else is yellow. Buttons, links, focus rings and selections
use ink. The spoken sentence also has a line under it, so it does not depend on colour.

## Two typefaces, two jobs

- **Literata** sets the book's words: text, titles and covers.
- **Atkinson Hyperlegible Next**, drawn for readers with low vision, sets the app's
  words. A reader can choose it for the book too.

Both are self-hosted, under the SIL Open Font License.

## The reader

- One bar at the top, one player at the bottom, and the text between them.
- The line above the player is the whole book. Each section is a segment as long as its
  text. The dark part has audio ready. It can be dragged or moved with the arrow keys.
- Tools for a sentence appear when the sentence is chosen, not on every line.
- The page follows the voice, and stops following when the reader scrolls away.

## Themes

Light, Paper and Night change only the colour tokens. Before a choice is saved, the
theme follows the system.

## Checks

`web/e2e/ui-a11y.spec.js` runs axe (WCAG 2.2 A and AA) on the empty library and the
reader, at 360, 375, 768 and 1440 pixels in all three themes, and fails on sideways
scrolling. Motion is limited to the highlighter stroke and short transitions, and stops
with `prefers-reduced-motion`.

# DeepSeek RTL — Persian

A tiny, dependency-free Chrome extension (Manifest V3) that fixes Persian
(RTL) formatting in **chat.deepseek.com**.

DeepSeek renders every Markdown block left-to-right, so Persian answers end up
left-aligned with punctuation (`.`، `؟`، parentheses) on the wrong side. This
extension detects the language of **each block separately** and flips only the
blocks that are actually Persian — English paragraphs, code, and math stay
exactly as they are.

## Features

- **Per-block direction** — paragraphs, headings, list items, table cells and
  blockquotes are evaluated independently, so mixed conversations look right.
- **Correct punctuation** — the real fix comes from setting the right Unicode
  paragraph direction, not from `text-align` hacks.
- **Code stays LTR** — `pre`, inline `code`, `kbd`, `samp` and KaTeX math are
  isolated from the surrounding Persian text, so numbers and symbols never
  jump sides.
- **RTL-aware Markdown layout** — list indentation moves to the right,
  blockquote accent bars mirror, table cells align to the start side.
- **Chat input too** — the composer follows what you type; Persian starts
  right-to-left, English flips back automatically.
- **Fast** — no polling, no timers, no libraries. One batched `MutationObserver`
  that re-checks only the blocks that actually changed (streaming answers
  included).
- **Instant on/off** — popup switch, `Alt+Shift+R` shortcut, and it restores the
  page exactly as it was when disabled.

## Install (unpacked)

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and select this folder.
4. Open <https://chat.deepseek.com> and reload the tab once.

The extension only runs on `chat.deepseek.com` and asks for a single
permission: `storage` (to remember the on/off state and mode).

## Usage

Click the toolbar icon:

| Control        | What it does                                                      |
| -------------- | ----------------------------------------------------------------- |
| **Enable**     | Master switch. Off removes every change from the page immediately. |
| **Auto detect**| Default. Each block is RTL only if its text is mostly Persian.     |
| **Force RTL**  | Every answer block is RTL (useful if your answers mix heavily).    |

`Alt+Shift+R` toggles the extension without opening the popup. You can change
the shortcut in `chrome://extensions/shortcuts`.

## How it works

1. The content script scans the page for block-level Markdown elements
   (`p`, `li`, `ul/ol`, headings, `blockquote`, `table`, cells, …) plus plain
   text bubbles such as your own messages.
2. For each block it counts strong RTL letters (Arabic/Persian/Hebrew) against
   strong LTR letters, ignoring code/math subtrees, and remembers the first
   strong character.
3. A block becomes `dir="rtl"` when RTL dominates (or starts the sentence, with
   at least a 25% share). Otherwise it becomes `dir="ltr"` — which is a no-op
   for pages that were already LTR.
4. A single `MutationObserver` batches DOM changes into one
   `requestAnimationFrame`, so streamed tokens cost one small text scan per
   frame instead of a full re-scan.
5. CSS mirrors list indentation, blockquote borders and table alignment, and
   isolates code/math runs. Everything is scoped to `html.dsrtl-on`, so turning
   the extension off is a pure undo.

There are no class-name dependencies: the code uses standard HTML tags, so a
DeepSeek redesign cannot break it (at worst it falls back to scanning the whole
page).

## Project layout

```
manifest.json          MV3 manifest
src/content.js         direction engine + observer  (~410 lines)
src/content.css        bidi-safe styles
src/background.js      shortcut handling + badge
src/popup.html/js/css  toolbar UI
icons/                 generated 16/32/48/128 px icons
test/test.html         offline torture test
```

## Local test page

Open `test/test.html` directly in Chrome — no extension required (it includes a
`chrome.storage` shim). It reproduces DeepSeek's Markdown markup with Persian,
mixed, English, list, table, blockquote, code, math, bubble and streaming cases.

Query options:

- `test.html?off` — start disabled (no attributes should be added).
- `test.html?force` — start in Force RTL mode.
- `test.html?cycle` — starts on, then disables immediately to verify cleanup.

The toolbar buttons on the test page exercise the same storage-driven toggle
path the real extension uses.

## Troubleshooting

- **Nothing changes on DeepSeek** — reload the DeepSeek tab after installing.
  The content script is injected on page load.
- **An English answer looks RTL** — set the popup to **Auto detect**; Force RTL
  intentionally flips everything.
- **A specific block is still wrong** — this usually means the block is split
  into several inline pieces. Open the popup, toggle Force RTL to confirm the
  extension is active, and report the block.
- **Shortcut does nothing** — another extension may own `Alt+Shift+R`; remap it
  in `chrome://extensions/shortcuts`.

## Notes & limitations

- Persian digits (`۰–۹`) are treated as neutral, so a block made only of numbers
  is left untouched.
- Inline `code` containing Persian is deliberately rendered LTR — code should
  stay code.
- User messages that DeepSeek renders as rich Markdown are handled by the same
  per-block rules; plain text bubbles are always made RTL when they contain
  Persian.
- Only `chat.deepseek.com` is targeted. To support another host, add it to
  `content_scripts[0].matches` in `manifest.json`.


Written by deepseek v4.1 flash + opencode

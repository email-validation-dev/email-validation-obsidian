# Changelog

Semantic Versioning. One version for our plugins for Obsidian, Figma, Miro and Adobe Acrobat.

## [1.0.3] - 2026-12-30

- Miro: when the key in `config.js` is not a browser key, the browser's console says what to do: take it out, then revoke it
  or roll it with “Stop the old key now”. Adobe Acrobat, Figma and Obsidian work as in 1.0.2.

## [1.0.2] - 2026-12-27

- Figma: one more sample answer, our reason `unspecified` (the address is invalid, the exact cause is not known). The
  action is `remove`. Adobe Acrobat, Obsidian and Miro work as in 1.0.1.

## [1.0.1] - 2026-12-25

- Security fixes. Please update to 1.0.1.

## [1.0.0] - 2026-12-24

First version.

- Adobe Acrobat: a script that checks the email fields you name in a PDF form and offers corrections.
- Obsidian: a plugin that checks the email properties of the notes you select, with a companion note if you want one.
- Figma: a plugin that tries fixed sample answers on the variants of an email field and lists the missing states.
- Miro: an app that checks the attendee cards you select and writes a marker only on the cards you tick.

# Email Validation for Obsidian

Checks the email addresses in the properties of the notes you select, and shows what to do with each one. It needs Obsidian
1.11.4 or newer. It was tested with a stand-in for Obsidian, not yet in the real one.

Guide: https://email-validation.org/docs/guides/obsidian/

- **Network:** the plugin sends each address to `api.email-validation.org` (EU: `api-eu.email-validation.org`), because the
  check runs there. It sends nothing else, only after you say yes, and it has no telemetry.
- **Account and payment:** you need an email-validation.org account and an API key. A check uses up to one credit. The
  number is shown before anything is sent.
- **Your key** stays in Obsidian's secret storage on your device, not in your vault. Other plugins can ask Obsidian for it by
  its name, so use a key with only the **Validate addresses** permission and a daily credit cap.

Set it up: put `main.js` and `manifest.json` of [the release](https://github.com/email-validation-dev/email-validation-obsidian/releases/tag/1.0.3) into
`.obsidian/plugins/email-validation-org/` of your vault, turn the plugin on under **Community plugins**, choose the
key in its settings and name the properties to check. Then right-click notes and choose **Check email properties**.

- The checked note is never changed. With **Write a companion note** on, the results go into a note of their own that links
  back. It holds the addresses.
- An answer is kept without its address, in the plugin's own data file, and is not paid for again. A full mailbox and a
  catch-all count for 24 hours. When a check stops without an answer, it may have used a credit.

Remove it: turn the plugin off, delete the folder and the companion notes, and revoke the key at
https://email-validation.org/app/api-keys/.

Build it: `npm install`, then `npm run build` makes `main.js` from `src/`.

MIT licence.

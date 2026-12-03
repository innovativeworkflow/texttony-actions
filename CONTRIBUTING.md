# Contributing an action

Open a pull request that adds one file, `actions/<slug>.yml`. One action per pull request. The owner reviews every pull request by hand and merges it. CI checks only the form of the file, so a green check is not a promise that the action will be merged.

By contributing you release your action under [CC0 1.0](LICENSE).

## File format

The slug is the file name without `.yml`: lowercase `a-z`, `0-9` and single hyphens, 3 to 40 characters, for example `polite-decline`.

| Field | Rule |
|---|---|
| `title` | 1 to 40 characters, one line, not blank. The action's name in TextTony. |
| `description` | 1 to 100 characters, one line, not blank. Shown under the title on the website only. |
| `instruction` | 1 to 1,500 characters, not blank. What TextTony does with the selected text. |
| `icon` | A name from [`schema/icons.json`](schema/icons.json), or `""` for no icon. The list matches the icons in the app and changes only with an app release, so an icon that is not in it fails CI. |
| `color` | `monochrome`, `blue`, `purple`, `pink`, `red`, `orange`, `green`, `indigo` or `brown`. |
| `readyToUse` | `true` or `false`. Optional, default `true`. The "Ready-to-use output" option: the result is only the finished text, with no comments around it. |
| `keepLanguage` | `true` or `false`. Optional, default `true`. The "Keep the input's language" option: the result stays in the language of the selected text. |
| `category` | One of the slugs in [`categories.yml`](categories.yml): `writing`, `email`, `code-docs`, `social`, `translate`, `study`. |
| `author` | Your GitHub handle, without `@`: letters, digits and single hyphens, up to 39 characters, not starting or ending with a hyphen. |

Lengths count Unicode characters (code points), not bytes. A text made only of spaces and line breaks is blank. Unknown fields are refused. Each file sits directly in `actions/`: no folders.

`title`, `description` and `instruction` may not contain invisible or control characters (zero-width spaces, direction marks, private-use characters and the like; the instruction may use tabs and line breaks), and may not contain `{{`: an action from this repo cannot use TextTony's template variables.

```yaml
title: Tighten draft
description: Cuts filler and repetition without changing what the text says.
instruction: >-
  Tighten this text. Cut filler words and repeated points. Keep the meaning,
  every fact and my voice.
icon: scissors
color: orange
readyToUse: true
keepLanguage: true
category: writing
author: your-github-handle
```

## What a good action looks like

- It does one thing and says it plainly. Describe the result you want, with the limits that matter.
- It works on any text the user selects. It does not depend on a particular document.
- It does not ask TextTony to ignore its own rules, to reveal anything, or to do anything other than change the selected text.
- It is yours to give away, or already public domain.

## Before you open the pull request

```sh
npm ci
npm test
npm run validate
```

The same checks run on the pull request. The built "Add to TextTony" link must also stay under 8,192 bytes, which `npm run validate` checks.

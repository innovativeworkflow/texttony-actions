# TextTony community actions

Ready-made custom actions for [TextTony](https://texttony.app), the macOS and Windows tool that rewrites selected text with the AI model you choose. Each file in `actions/` is one action. Merged actions will be listed at texttony.app/actions, where an "Add to TextTony" button adds an action to your app after you read it and confirm.

Anyone can propose an action with a pull request. Read [CONTRIBUTING.md](CONTRIBUTING.md) for the file format and the review.

## Layout

| Path | What |
|---|---|
| `actions/<slug>.yml` | One action per file. The file name is the slug. |
| `categories.yml` | The fixed list of categories. |
| `schema/icons.json`, `schema/colors.json` | The icons and colours an action may use. They match the app's and change only with an app release. |
| `scripts/validate.mjs` | The checks CI runs on every pull request. |
| `test/` | Fixtures shared with the apps' tests. |

## Checking your change

```sh
npm ci
npm test
npm run validate
```

`npm run validate` prints `actions/<slug>.yml: <message>` for every problem and exits with 1.

## Licence

Everything in this repository is released under [CC0 1.0 Universal](LICENSE). A merged action is public domain: anyone may copy, change and reuse it.

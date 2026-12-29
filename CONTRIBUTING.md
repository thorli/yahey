# Contributing

Thanks for having a look! Bug reports, ideas, translations and code are all welcome.

## Report a bug or suggest something

Open an [issue](https://github.com/thorli/yahey/issues). Please don't paste API keys or passwords: logs and YAML files often contain them.

Report security problems [privately](docs/security.md#report-a-security-problem), not as an issue.

## Change the code

1. For anything bigger than a small fix, open an issue first, so that you don't do work that doesn't fit.
2. Fork the repository, make a branch and open your pull request against `main`. All commits of a pull request become one when it is merged.
3. Before you open it, run the same checks that GitHub runs:

   ```bash
   npm ci
   npm run typecheck
   npm run build
   npm test
   ```

The [development guide](docs/development.md) explains how the repository is laid out, how to start the editor and how to [add a language](docs/development.md#interface-texts).

- Code comments, commit messages and docs are in English.
- New texts of the interface go into `german.lang`, `english.lang` and `example.lang`. If you don't speak German, put the English text in and say so.
- A fix or a new feature needs a test that fails without it.
- Never add files from your own homepage configuration. Use made-up names and addresses, as in `examples/demo-config`.

By contributing you agree that your work is published under the licence of the project, [GPL-3.0-only](LICENSE).

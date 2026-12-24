# Contributing

Bug reports, fixes and new ideas are welcome. For anything larger than a fix, open an issue first, so we can agree on it before you spend time.

## Set up

You need Node.js 22.13 or newer, pnpm, and ffmpeg with ffprobe and libx264.

```bash
pnpm install
```

```bash
pnpm check
```

`pnpm check` runs the types, the tests and the build. The tests draw real slides and run the real ffmpeg.

| Command | What it does |
|---|---|
| `pnpm test` | The tests |
| `pnpm examples` | Renders the examples into `out/` |
| `pnpm examples --demo` | Also makes the README's GIF |
| `pnpm schema` | Writes `schema/*.json` again, after a change to `src/spec.ts` |
| `pnpm tsx src/cli.ts my.json` | Runs the command from the sources |

## Where things are

- `src/spec.ts`: the JSON, field by field.
- `src/slides.ts`, `src/video.ts`: the two public functions.
- `src/files.ts`: everything that reads a file a spec names.
- `src/rendering/`: text layout, drawing, and the ffmpeg composer.
- `src/domain/`: captions, QR codes, green screens and other rules with no drawing in them.

## Releases (maintainers)

1. Change `version` in `package.json` and push it to `main`.
2. On GitHub, publish a release whose tag is that version with a `v`: `v0.2.0` for `0.2.0`.

The [Publish](.github/workflows/publish.yml) workflow checks everything again, puts the package on the release and publishes it to npm. No npm token is stored: npm trusts this workflow. A release marked as a pre-release goes out as `postjet-render@next`.

The first version is the exception, because npm can only trust a workflow for a package it already has. Once the repository is public and the `v0.1.0` release has its `.tgz` file, run these three commands on your computer:

```bash
npx npm@11 login
```

```bash
npx npm@11 publish https://github.com/takors123/postjet-render/releases/download/v0.1.0/postjet-render-0.1.0.tgz --access public
```

```bash
npx npm@11 trust github postjet-render --repo takors123/postjet-render --file publish.yml --allow-publish
```

The last one needs two-factor authentication on your npm account.

## Pull requests

- Add a test that fails without your change.
- Look at the picture or the video too, and put a before and after in the pull request when something looks different.
- The same JSON must always give the same pixels. If your change moves pixels, say so.
- Ask before adding a dependency.
- Add only fonts, pictures, clips and sounds with a licence that lets everyone redistribute them. Put the licence file beside them and a line in `THIRD_PARTY.md`.
- Never commit keys, tokens or anyone's private media.

By sending a pull request, you agree that your work is under this project's MIT licence.

<p align="center">
  <a href="https://postjet.io">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/takors123/postjet-render/main/docs/banner-dark.webp">
      <img alt="postjet-render: one JSON file in, slides and videos out" src="https://raw.githubusercontent.com/takors123/postjet-render/main/docs/banner-light.webp" width="100%">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/postjet-render"><img alt="npm version" src="https://img.shields.io/npm/v/postjet-render?color=F2541B&label=npm"></a>
  <a href="https://github.com/takors123/postjet-render/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/takors123/postjet-render/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-121212"></a>
</p>

# postjet-render

Turn a JSON file into TikTok, Reels and Shorts posts: slides (JPEG) and videos (MP4) with word-by-word captions. No browser, no cloud, no account.

![A slideshow about food, a beach clip whose captions light up word by word, and a list of books that appears line by line](docs/demo.gif)

It is the renderer behind [Postjet](https://postjet.io), which writes, designs and schedules posts for your brand. This package is the drawing part, free and MIT-licensed.

- **Slides** at 1080 × 1920 or 1080 × 1350. Text shrinks to fit and stays clear of the apps' own buttons.
- **Videos** at 1080 × 1920 and 30 fps, up to 3 minutes: clips, pictures, split screens, green screens, music, voice, a progress bar.
- **Captions** that light up each word as it is said, from any speech-to-text that gives word times.
- 17 text styles, 10 font families, 288 emoji and QR codes, all bundled.
- A command, a Node.js library and an MCP server for AI agents.

## Try it

You need Node.js 22.13 or newer. Videos also need [ffmpeg](https://ffmpeg.org/download.html) on your PATH, with libx264.

Save this as `slides.json`:

```json
{
  "slides": [
    { "background": "#1B3B36", "text": "3 things I stopped doing at work" },
    {
      "background": { "image": "photo.jpg", "tint": { "color": "#000000", "opacity": 0.3 } },
      "text": [
        { "text": "Meetings without notes", "style": "white_bg", "badge": "1" },
        { "text": "Email before 10", "style": "white_bg", "badge": "2" }
      ]
    }
  ]
}
```

```bash
npx postjet-render slides.json
```

Your pictures are in `out/`: `slides-01.jpg`, `slides-02.jpg`. Use your own `photo.jpg`, or a colour in its place.

A video works the same way: write `segments` where a slideshow has `slides`.

```json
{
  "segments": [
    { "clip": "me-talking.mp4", "text": [{ "text": "Why I quit coffee", "style": "white_bg", "position": "top" }] },
    { "image": "photo.jpg", "durationMs": 2500, "text": "Follow for part 2" }
  ],
  "audio": { "clipSound": true },
  "captions": {
    "words": [
      { "text": "I", "start": 0.12, "end": 0.2 },
      { "text": "quit", "start": 0.2, "end": 0.48 }
    ]
  }
}
```

The [examples](examples) folder has three you can run: a [slideshow](examples/slideshow.json), [captions over a clip](examples/captions.json) and a [green screen](examples/green-screen.json).

## In code

```bash
npm install postjet-render
```

```js
import { writeFile } from "node:fs/promises";
import { renderSlides, renderVideo } from "postjet-render";

const slides = await renderSlides({ slides: [{ background: "#1B3B36", text: "Hello 👋" }] });
await writeFile("hello.jpg", slides[0].jpeg);

const video = await renderVideo({ segments: [{ color: "#1B3B36", durationMs: 3000, text: "Hello 👋" }] });
await writeFile("hello.mp4", video.mp4);
```

- `renderSlides(json, options?)` gives `[{ jpeg, width, height, warnings }]`.
- `renderVideo(json, options?)` gives `{ mp4, durationMs, report, warnings }`.
- `warnings` says in plain words what didn't fit or couldn't be drawn.
- `options.baseDir` is where relative paths start. `options.root` refuses every file outside a folder: set it when the JSON comes from someone else. `renderVideo` also takes `ffmpegPath` and `signal`.
- In code, a file can be a path, a base64 `data:` URI or a `Buffer`.

The building blocks (text layout, one layer, boards of several pictures, the ffmpeg composer) are in `postjet-render/core`. They may change between minor versions.

## With an AI agent (MCP)

The server gives an agent three tools: `render_slides`, `render_video` and `list_styles`. It reads and writes inside one folder only.

```json
{
  "mcpServers": {
    "postjet-render": {
      "command": "npx",
      "args": ["-y", "postjet-render", "mcp"],
      "env": { "POSTJET_RENDER_ROOT": "/path/to/a/folder" }
    }
  }
}
```

## The JSON

Add `"$schema"` with the path of `slides.schema.json` or `video.schema.json` from [schema](schema), and your editor completes and checks the file as you type. Paths start at the JSON file's folder. Web addresses are refused: download the file first.

### Slideshow

| Field | What it is |
|---|---|
| `slides` | 1 to 50 slides |
| `size` | `"9:16"` (default) or `"4:5"`, Instagram's feed |
| `theme` | `primary` (the colour of a bar), `accent` (the colour of `*a phrase*` in the `hook` style), `font`: `sans` or `serif` |
| `language` | `"en"` by default. French gets « French quotes » and its spaces |

### Slide, or part of a video

| Field | What it is |
|---|---|
| `text` | A string, or a list of text boxes |
| `layout` | `"wall"` fits one long text on the canvas. `"boxes"` by default |
| `stickers` | `{ "emoji": "🔥", "x": 0.5, "y": 0.3, "width": 0.2, "rotation": 10 }`, or `image` in place of `emoji` |
| `qr` | `{ "link": "https://…", "place": "bottom", "size": 0.4 }` |
| `background` | Slides only: a colour, or `{ "image", "focal", "blur", "tint" }` |

### Text box

| Field | What it is |
|---|---|
| `text` | The words. A blank line starts a new paragraph |
| `style` | `tiktok` (default), `outline`, `white_text`, `black_text`, `yellow_text`, `white_bg`, `black_bg`, `white_50`, `black_50`, `band`, `hook`, `caption`, `outline_dark`, `light_pink`, `muted_red`, `navy_blue`, `bold_caps` |
| `size` | `s`, `m` (default), `l`, `xl`: a size it starts from, smaller when the text is long |
| `position`, `align` | `top`, `middle`, `bottom`, and `left`, `center`, `right` |
| `x`, `y` | The box's centre, 0 to 1, in place of `position` |
| `badge`, `header` | A round number or ✓ before the first line; a small line above a card's words |
| `font`, `weight`, `fontSize`, `color`, `background`, `backgroundColor`, `strokeColor`, `strokeWidth`, `lineHeight`, `letterSpacing`, `rotation`, `opacity`, `textCase`, `width`… | Your own look over the style's. A `fontSize` is never shrunk |

### Video

| Field | What it is |
|---|---|
| `segments` | The parts, played one after the other, 3 minutes at most together |
| `audio` | `track` (music, from where it gets loud, faded out at the end), `voice`, or `clipSound: true` for the first clip's own sound. Music plays quieter under a voice |
| `captions` | `words`: `{ text, start, end }` in seconds (`word` works too). `position`: `top`, `middle` or `low` |
| `progressBar` | `position`: `top` or `bottom`, and `color` |

A part is one of:

- `{ "clip": "a.mp4", "startMs": 0, "durationMs": 4000 }`. Without `durationMs`, the whole clip. A shorter clip loops. Add `split: { "clip": "b.mp4", "line": 0.5 }` for two clips, one above the other, or `greenScreen: { "behind": "photo.jpg", "corner": "bottom_right" }` to replace its green backdrop.
- `{ "image": "a.jpg", "durationMs": 3000, "fadeInMs": 500 }`
- `{ "color": "#111111", "durationMs": 1500 }`

## Good to know

- **Captions need word times.** This package doesn't listen to audio. Whisper, ElevenLabs, Deepgram and others give a word list with `start` and `end`; pass it as it is. One video holds 120 captions, one per word. A longer talk shows its lines without the highlight, and stops after 120 lines (about 350 words).
- **Letters.** The fonts cover Latin letters, and some of them Cyrillic, Greek and Vietnamese. Arabic, Hebrew, Chinese and Japanese aren't drawn yet: you get a warning.
- **Emoji** are the 288 bundled ones. Others are left out; use an image sticker for them.
- **HDR clips**, an iPhone's for example, look washed out. Convert them to SDR first.
- **The same JSON gives the same slide**, byte for byte, with the same versions installed.

## Help out

[CONTRIBUTING.md](CONTRIBUTING.md) says how. Found a security problem? See [SECURITY.md](SECURITY.md).

## Licence

[MIT](LICENSE) for the code, © Aretexe LLC. The fonts, the emoji and the packages have their own licences, listed in [THIRD_PARTY.md](THIRD_PARTY.md). The Postjet name and logo, and the photos and clips in the banner and the GIF, aren't part of the MIT licence.

Want the posts written, designed and scheduled for you too? That is [Postjet](https://postjet.io).

# Third-party work

The MIT licence covers this project's own code, examples and example media. The files and packages below keep their own licences.

## Bundled files

### Fonts: SIL Open Font License 1.1

Static TTF files in `assets/fonts`, each family with its licence text beside it. The OFL lets you use the fonts in anything you make, sold or not. It doesn't let you sell the font files by themselves.

| Family | Files | Copyright | Licence text |
|---|---|---|---|
| TikTok Sans | `TikTokSans-*` | 2024 TikTok Inc. | `LICENSE-TikTokSans.txt` |
| Inter | `Inter-*` | 2016 The Inter Project Authors | `LICENSE-Inter.txt` |
| Montserrat | `Montserrat-*` | 2024 The Montserrat.Git Project Authors | `LICENSE-Montserrat.txt` |
| Poppins | `Poppins-*` | 2020 The Poppins Project Authors | `LICENSE-Poppins.txt` |
| Oswald | `Oswald-*` | 2016 The Oswald Project Authors | `LICENSE-Oswald.txt` |
| Bebas Neue | `BebasNeue-*` | 2010 Dharma Type | `LICENSE-BebasNeue.txt` |
| Anton | `Anton-*` | 2020 The Anton Project Authors | `LICENSE-Anton.txt` |
| Caveat | `Caveat-*` | 2014 The Caveat Project Authors | `LICENSE-Caveat.txt` |
| Display Serif | `DisplaySerif-*` | 2017 The Playfair Display Project Authors, with a Reserved Font Name | `LICENSE-DisplaySerif.txt` |
| Text Serif | `TextSerif-*` | 2014–2023 Adobe, with a Reserved Font Name | `LICENSE-TextSerif.txt` |

What we changed:

- Most files are single weights cut from the family's variable font with fontTools, because Satori reads static fonts only.
- **Display Serif** is a modified version of Playfair Display 1.203, and **Text Serif** of Source Serif 4. Both originals reserve their names, and the OFL asks a modified version to use another one. Only the weights and the names differ. For the original fonts, go to <https://github.com/clauseggers/Playfair-Display> and <https://github.com/adobe-fonts/source-serif>.

TikTok is a trademark of its owner. This project isn't affiliated with TikTok, Instagram, YouTube or Adobe.

### Emoji: Apache License 2.0

`assets/emoji/static` holds 288 SVG files of [Noto Emoji](https://github.com/googlefonts/noto-emoji) (`2D/svg`), copyright 2013 Google, unchanged. The notice is in `assets/emoji/static/LICENSE`, the full licence in `LICENSE-APACHE-2.0.txt` beside it.

The [Animated Noto Emoji](https://googlefonts.github.io/noto-emoji-animation/), copyright Google, are under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/legalcode). None of their files are in this repository; our choice of 288 emoji follows their list. If you add one as an image sticker, credit it: "Animated emoji by Google, CC BY 4.0".

## Packages installed beside it

| Package | Licence | Used for |
|---|---|---|
| [satori](https://github.com/vercel/satori) | MPL-2.0 | Text to SVG |
| [@resvg/resvg-js](https://github.com/yisibl/resvg-js) | MPL-2.0 | SVG to pixels |
| [sharp](https://github.com/lovell/sharp) | Apache-2.0 | Pictures and JPEG. Its prebuilt libvips is LGPL-3.0-or-later |
| [opentype.js](https://github.com/opentypejs/opentype.js) | MIT | Text widths |
| [qrcode](https://github.com/soldair/node-qrcode) | MIT | QR codes |
| [react](https://github.com/facebook/react) | MIT | The element tree Satori reads |
| [zod](https://github.com/colinhacks/zod) | MIT | Checking the JSON |
| [@modelcontextprotocol/sdk](https://github.com/modelcontextprotocol/typescript-sdk) | MIT | The MCP server |

They are used unmodified, as npm dependencies. The MPL-2.0 applies to Satori's and resvg's own files: if you change those files and pass them on, share your changes under the MPL.

## Pictures in `docs/`

The banners are set in Instrument Serif, Geist and Geist Mono (SIL Open Font License 1.1; the font files aren't included). The plane in the Postjet logo is from [Lucide](https://github.com/lucide-icons/lucide), under the ISC licence. The posts in the banners and in `demo.gif` are from [postjet.io](https://postjet.io): their photos and clips aren't under the MIT licence, so please don't reuse them.

## ffmpeg

Not included. Videos need an `ffmpeg` you install yourself, built with libx264. ffmpeg is under the LGPL or, in builds with libx264, the GPL. H.264 may be covered by patents in some countries.

# Licenses

Dead Signal is open source. Copyright (c) 2026 Arunish Rajput.

| What | License | Text |
|---|---|---|
| **Code**: source, scripts, tests, configuration and docs | MIT | [`../LICENSE`](../LICENSE) |
| **Content**: the game's own media, its story and its writing (below) | Creative Commons Attribution 4.0 International (CC BY 4.0) | [`CC-BY-4.0.txt`](CC-BY-4.0.txt) |
| **Third-party material** (below) | its own license | as listed |

## Content under CC BY 4.0
- **The game's own media:** every file in `public/assets/` that [`public/credits.json`](../public/credits.json) lists with the license `Own` (models, textures and sounds made for the game) or `ElevenLabs` (the voice lines, generated with ElevenLabs on a paid plan, which carries its commercial license; ADR-0009).
- **The story and writing:** the dialogue, voice script, broadcasts, riddles, notes, letters, documents, tales and endings, wherever they appear. Most of it lives in `src/content/` (`audio/script/`, `documents/`, `narrative/`, `radio/`, `tales/`, `strings/en-story.ts`, `strings/en-documents.ts`) and in `docs/GDD.md` and `docs/VOICE_SCRIPT.md`. Where that text sits inside a source file, the text is under CC BY 4.0 and the code around it is under MIT.

Everything else written for the project is under MIT.

**How to credit:** for example, *"Based on Dead Signal by Arunish Rajput (https://github.com/arunishrajput/dead-signal), licensed under CC BY 4.0."* Say if you changed it.

## Third-party material
- **Assets** that `public/credits.json` lists as `CC0` (Poly Haven, ambientCG, Quaternius, OpenGameArt and others) are public-domain dedications. They are credited anyway.
- **Fonts** that `public/credits.json` lists as `OFL-1.1` (Glegoo, Kalam, Lekton, Martel, Mukta, and the doorframe texture lettered in Kalam) are under the SIL Open Font License 1.1. Each font's copyright notice and the license text are in [`fonts/`](fonts/).
- **Libraries** bundled into the game keep their own licenses. Every build writes them, with their full texts, to `third-party-licenses.txt` beside `index.html`.

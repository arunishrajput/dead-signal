# ADR-0027: Open source: MIT for the code, CC BY 4.0 for the game's own content
- **Status:** Accepted (owner decision)
- **Date:** 2026-12-11 · **Phase:** after P19 (development closed at v1.0.0)
- **Refines:** ADR-0004 and ADR-0026 (both written for a private repository); ASSETS §7

## Context
The repository was private, and the README said "Code: all rights reserved (private project)". After 1.0 the owner made it public on GitHub and asked for it to be open source. Before that, the whole git history was checked for committed secrets: only test placeholders and an `.env.example` were ever committed, never a real ElevenLabs key or Cloudflare token.

The repository holds four kinds of material:
- code written for the project;
- the game's own creative content: 124 `Own` assets (Blender-generated and procedural models and sounds), 242 `ElevenLabs` voice lines, and the story and writing (mostly text in `src/content/`);
- 95 third-party `CC0` assets;
- 7 `OFL-1.1` font entries, plus the npm libraries the build bundles.

## Decision
- **Code: MIT** (`LICENSE`, at the root, so GitHub detects it).
- **The game's own content: CC BY 4.0.** That covers the `Own` and `ElevenLabs` entries in `public/credits.json`, and the story and writing wherever they appear. Where the text sits in a source file, the text is CC BY 4.0 and the code around it MIT. The voice lines were generated on a paid ElevenLabs plan, which carries its commercial license (ADR-0009).
- **Third-party material keeps its license.** CC0 assets stay CC0. Each font's OFL notice and the license text are committed in `LICENSES/fonts/`, as the OFL requires of anyone who redistributes the fonts. Libraries stay as listed in the build's `third-party-licenses.txt`.
- The map of what is under which license lives in `LICENSES/README.md`. The README links to it. `package.json` declares `MIT AND CC-BY-4.0` and stays `private: true` (it's a game, not an npm package).

## Consequences
- ✅ Anyone can fork, study, modify or reuse the game, its code, story, voices and assets, commercially too, with credit to the owner.
- ✅ With the repository public, GitHub Actions' standard runners are free for it, so CI may start again (M13.1 was a billing block on the private repository).
- ⚠️ Every commit is public as soon as it is pushed. Secrets stay in `.env.local` (CLAUDE.md), and nothing private belongs in `PROGRESS.md`, briefs or docs. The commit history carries the author email of every commit made so far.
- ⚠️ The sourcemaps rationale in ADR-0026 ("served maps would publish the source of a private repository") no longer applies. Maps still stay off the site, because they would add download weight for nobody, and they remain attached to the GitHub release.
- Follow-up, optional: the deployed site ships the fonts without their OFL text. The in-game Credits name each font and its license, but adding `LICENSES/fonts/` to the build output (or to `third-party-licenses.txt`) would close that gap at the next deploy.

## Alternatives considered
- **Apache-2.0 or GPL-3.0 for the code:** the owner chose MIT, the simplest permissive license.
- **CC BY-NC 4.0 for the content:** it would stop commercial reuse of the story and voices, but it isn't open source, and the owner chose fully open content.
- **One license for everything:** code licenses fit art, audio and prose poorly.
- **All rights reserved for the content:** it would leave only the code open.

# ADR-0009: Voice lines generated with ElevenLabs Eleven v4
- **Status:** Accepted (owner decision, 2026-10-24, between Phase 0 and Phase 1)
- **Date:** 2026-10-24 · **Phase:** P0 close (applies from P15.8)

## Context
The game has about 250 short Hindi/Hinglish voice lines (GDD §10, P15.8): Sharda, the Vetala wearing her voice, Bhola Kaka, Jaiswal-ji, Nishi calls, ghost-broadcast riddle words, child Vikram. The plan left the source open as an owner manual step: own recordings, or a TTS service the owner signs up for (MANUAL_SETUP M15.1). The owner chose **ElevenLabs, model "Eleven v4"**, and provided an API key.

Verified on 2026-10-24 with read-only API calls:
- `GET /v1/models` lists `eleven_v4` ("Eleven v4"): text-to-speech, **Hindi supported** (94 languages), up to 10,000 characters per request. `eleven_v4_turbo` also exists, a faster variant.
- `GET /v1/user/subscription`: **Creator** tier (paid, active), 131,000 characters per month, instant and professional voice cloning available. Quota resets monthly (next reset 2026-11-04).

## Decision
- **Model:** `eleven_v4`, pinned by ID. Use `eleven_v4_turbo` only for quick drafts/auditions, never for shipped lines.
- **Casting is data.** A casting table (speaker → ElevenLabs voice ID + voice settings + model ID) lives in `src/content/audio/voices.ts` (zod-validated) next to `docs/VOICE_SCRIPT.md`, so every line can be regenerated identically. Voices come from the ElevenLabs Voice Library or Voice Design. **No cloning of real people** (ASSETS §2). The one exception is the owner's own voice, with explicit consent. The owner approves the casting (a creative decision, MANUAL_SETUP M15.1).
- **Pipeline (P15.8):** `scripts/audio/generate-vo.ts` (Node only) → raw files in `assets-src/vo/` (gitignored) → `scripts/audio/process-vo.ts` (ffmpeg: trim, loudness −16 LUFS, radio variant, encode per ASSETS §4) → `public/assets/audio/vo/` (**committed**). The generator caches by a hash of (text, voice ID, settings, model) and skips unchanged lines. It has a `--dry-run` that prints the character cost and checks remaining quota (`/v1/user/subscription`) before spending anything.
- **Secret handling (hard):** the key lives only in `.env.local` as `ELEVENLABS_API_KEY` (gitignored by `.env*`, file mode 600), loaded with Node's `process.loadEnvFile`. Never prefix it with `VITE_` (Vite would inline it into the client bundle); never log it, commit it or pass it on a command line. CI and builds never call ElevenLabs: generated audio is committed, so the game builds without the key. `.env.example` documents the variable name with an empty value.
- **Licensing:** lines are generated while the account is on a **paid plan**, which per ElevenLabs' terms includes a commercial licence (re-check the current terms when P15.8 runs). Manifest entries use `source: "elevenlabs"`; Credits name ElevenLabs as the voice synthesis tool.

## Consequences
- ✅ No recording sessions for the owner; lines are consistent, quick to iterate, and reproducible from the script plus the casting table.
- ✅ Hindi is supported natively. Pronunciation of names and the light Kumaoni flavour still needs a listening pass; fix with spelling or phonetic hints in VOICE_SCRIPT.
- ⚠️ An external paid dependency. If the plan lapses or the model is retired, the committed audio still ships; only new or changed lines are blocked.
- ⚠️ Quota: a full pass is estimated at 15–20k characters (~250 lines). Retakes are fine within 131k/month, but bulk regeneration should use the cache and `--dry-run`.
- ⚠️ The key was shared in a chat session. The owner can rotate it in the ElevenLabs dashboard at any time (and restrict it to text-to-speech); only `.env.local` needs updating.

## Alternatives considered
- **Owner recordings:** the most authentic, but heavy on the owner's time and hard to keep consistent across ~250 lines. Still possible for individual lines later (the pipeline accepts dropped-in files).
- **Other TTS (Azure, Google neural Hindi voices):** viable, but the owner chose ElevenLabs.

## As built (P15.8a, 2026-11-14)
- **Script and casting are data.** `src/content/audio/script/` holds 237 lines (11,611 characters) with zod validation (`content/schemas/voice-script.schema.ts`: unique ids, the 91 ids the game references in `script/contract.ts`); `src/content/audio/voices.ts` casts 13 speakers (the brief's ten plus `ghost-man`, `ghost-child` and `bhairav`) to Hindi Voice Library voices, found read-only with `scripts/audio/vo-voices.ts`. The Vetala uses Sharda's voice id with stability 0 and similarity 0.95. The account's own cloned voices are never used. `docs/VOICE_SCRIPT.md` is rendered from the data (`scripts/audio/vo-doc.ts`, checked by a unit test).
- **Eleven v4 has no style or speed control** (its docs: "Style and Speed sliders are not available"; SSML unsupported). Style stays 0 and is left out of the request; delivery is directed by optional per-line **audio tags** (`tags`, e.g. `[whispering]`) put before the Hindi. Stability is kept to 0, 0.5 or 1. Tag-following in Hindi isn't documented: the casting pass listens for it.
- **Pipeline:** `pnpm vo:generate` (cache `assets/vo-cache.json`, keyed by sha256 of text + tags, voice id, settings, model, language; `--dry-run` with per-line cost, total and quota; refuses a run the quota doesn't cover or a plan not in good standing; `--audition`; owner recordings in `assets-src/vo/` win and are never overwritten) → `pnpm vo:process` (ffmpeg silence trim, then the asset build's `vo` preset: −16 LUFS, mono Opus/WebM). **No baked radio variant:** the AM chain is live DSP. The asset id is `vo/<slug>` for `line:<slug>`; a fresh checkout without raw takes keeps the committed recordings. Details: ASSETS §4.2.
- **Licence, re-checked 2026-11-14** (ElevenLabs help centre, "Can I publish the content I generate on the platform?"): "All paid plans include a commercial license, provided you're not using Beta Services"; "Content generated during a paid subscription can be used commercially, and indefinitely"; content created outside a paid subscription cannot. `GET /v1/models` lists `eleven_v4` with `requires_alpha_access: false` and no beta flag.
- **Blocked at the first take:** the subscription is `past_due` with an open invoice since the 2026-11-04 renewal, and ElevenLabs answers text-to-speech with HTTP 401 `payment_issue`. Nothing was generated (no characters spent); the sample line and the auditions wait for the owner to pay (MANUAL_SETUP M15.1, step A). The generator checks the subscription's standing before every real run, so a lapsed plan can't produce lines without a commercial licence.
- **Unblocked 2026-12-04:** the owner paid the invoice; the account is on the **Starter** plan (active, 40,000 characters a month: the whole script is about 11.6k). Starter refuses `mp3_44100_192` (Creator and above), so raw takes are `mp3_44100_128` (trimmed and re-encoded by the asset build, so speech loses nothing). Starter is a paid plan, so the commercial licence above holds. The sample line is generated and shipped (`vo/sample-sharda`); the 13 casting auditions wait on the owner (MANUAL_SETUP M15.1 step B).

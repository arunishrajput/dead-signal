# Manual Setup: things only you (the owner) can do

Claude Code does almost everything. This file lists the few steps that need **you**: logging into websites, approving installs, recording audio, creating hosting accounts.
Each item has numbered steps, what you should see, and how Claude checks it's done. Claude adds new sections here whenever something comes up, and points you to them at the end of a session.

**How to tell Claude you're done:** just start the next session normally ("Start the next phase"). Claude checks the items marked ⏳ automatically. You can also say "M0.2 done" mid-session.

Status legend: ⏳ waiting on you · ✅ done (verified by Claude) · ⏭ skipped (optional)

---

## Phase 0: before and during setup

### M0.1: Check that WebGPU works in your browser ✅
_Done 2026-10-24: owner reported "Hardware accelerated"._
1. Open **Google Chrome**.
2. In the address bar type `chrome://gpu` and press Enter.
3. Find the section **"Graphics Feature Status"**.
4. Look for the line **WebGPU**. It should say **"Hardware accelerated"** (green).
5. Tell Claude what it says (a screenshot is fine).
- If it says *Disabled* or *Software only*: update Chrome (⋮ menu → Help → About Google Chrome), restart, and check again. The game still works through the WebGL fallback, but you want WebGPU for the best visuals.
- **Claude verifies:** your answer, plus its own Playwright check of `navigator.gpu`.

### M0.2: Install KTX-Software (texture compressor) ✅
_Done 2026-10-24: `toktx v4.4.2` and `ktx v4.4.2` in `/usr/local/bin` (official .pkg)._
Why: Homebrew no longer ships KTX-Software (checked 2026-10-24), and the official Mac installer needs your password. It's needed from Phase 3.
1. Claude downloads the official installer to your **Downloads** folder: `KTX-Software-4.4.2-Darwin-arm64.pkg` (signed and notarized by Apple). If it isn't there, get it from https://github.com/KhronosGroup/KTX-Software/releases (file ending in `Darwin-arm64.pkg`).
2. Double-click the file (Claude may already have opened it for you).
3. Click **Continue** through each screen, then **Install**. Type your Mac password when asked.
4. When you see "The installation was successful", click **Close**. You can move the installer to the Trash.
5. Open a **new** Terminal window and paste `toktx --version`. You should see a version number like `v4.4.2`.
- **Claude verifies:** `toktx --version` and `ktx --version` run.

### M0.3: (Optional, recommended) Install Blender for scripted 3D asset generation ✅
_Done 2026-10-24: Blender 5.2.3 LTS at `/Applications/Blender.app`._ Used since P3.7: `pnpm assets:fetch` runs the generators in `scripts/blender/` through `scripts/blender/run.sh` (`scripts/blender/run.sh --version` shows which Blender it finds).
Blender lets Claude *generate* 3D models (buildings, props) from code without you touching Blender.
1. In Terminal: `brew install --cask blender` (a large download, about 1 GB).
2. Open Blender once from Applications, then close it. This clears the macOS security prompt.
3. In Terminal: `/Applications/Blender.app/Contents/MacOS/Blender --version` should print a version.
- Skipping is fine: Claude falls back to code-generated geometry and CC0 models.
- **Claude verifies:** `blender --version` (or the app path) runs.

### M0.4: Trust the project's Claude settings ✅
_Verified 2026-10-24: the SessionStart hook output appeared at the start of the Phase 0 session. If Claude Code ever asks again (e.g. after `.claude/settings.json` changes), accept the trust prompt for the project hooks on that launch._
This project ships `.claude/settings.json` with a **SessionStart hook** (it shows Claude the project status at every start) and safe command permissions.
1. Start Claude Code in the project folder: `cd ~/Developer/02Projects/Dead-Signal && claude`.
2. If Claude Code asks whether to trust this folder or its hooks, choose **Yes / Trust**.
3. Type `/hooks` to see the SessionStart hook listed (optional).
- **Claude verifies:** the hook output appears at the start of the session.

### M0.5: (Recommended) Make interruptions painless ⏭️
_Skipped 2026-10-25: the owner is happy with the current setup. Don't suggest it again._
These are optional user-level settings that make the "one phase per session" workflow smoother:
1. **Auto-continue after usage limits:** in Claude Code type `/config` and enable **auto-continue at usage limit** if it's offered. Or add `"autoContinueAtUsageLimit": true` to `~/.claude/settings.json`. Claude then waits for the limit to reset and carries on by itself.
2. **Fewer permission prompts:** start sessions with `claude --permission-mode acceptEdits` (file edits are auto-approved; the commands listed in `.claude/settings.json` are already pre-approved).
3. **If a session stops anyway:** run `claude --continue` to resume the exact conversation, or `/clear` and say **"Start the next phase"**. Both are safe.

### M0.6: GitHub repository name (only if asked) ✅
_Done 2026-10-24: owner approved `arunishrajput/dead-signal` (private)._
Claude creates a **private** repo `arunishrajput/dead-signal`. If that name is taken, Claude asks you for another name. Nothing to do unless asked.

---

## Later phases (Claude fills in the exact steps when the phase arrives)

### M3.1: (Optional) Quaternius or Mixamo downloads (Phase 3 / 13)
Some character and animation packs need a browser download or an Adobe login. Claude will list the exact packs, where to click, and which folder to drop them in (`assets-src/manual/<id>/`).

### M8.1: Safari / Firefox spot-check (Phase 8, 12) ⏭️ (folded into M18.1)
Why: Claude checked Safari's engine (WebKit) automatically, but couldn't start Firefox here, and real Safari can differ from the test build. Five minutes.
1. Open **Terminal**, go to the project folder (`cd ~/Developer/02Projects/Dead-Signal`) and run `pnpm dev`. Leave it running.
2. **Safari:** open `http://localhost:5173/?level=slice&debug`. Click **Continue**, wait for **Click to begin**, click it. Walk forward with **W** for half a minute (hold **Shift** to run), press **F** for the torch.
3. **Firefox:** if you don't have it, download it from https://www.mozilla.org/firefox/ and install it (drag to Applications). Open the same address and do the same.
4. For each browser, tell Claude: did it start? Roughly how smooth was it (the top-left corner shows "fps")? Anything that looked wrong (black screen, missing fog, flicker)? A screenshot each is ideal (Cmd+Shift+4, then Space, then click the window).
5. Stop the server in Terminal with **Ctrl+C**.
You should see: the dhaba junction at dusk in a drizzle, the truck and the blue Bhola Dhaba sign, rain falling; the lamps come on after about 40 seconds.
Claude verifies: your notes and screenshots, recorded in PROGRESS and the PRD's browser table (§4).

### M9.1: (Optional) Extra sound libraries (Phase 9) ⏳ (optional, nothing waits on it)
Why: everything you hear now is either synthesized in code (rain, wind, insects, frogs, the river, owls, jackals, dogs, thunder, the radio, the music) or free CC0 recordings from Kenney (footsteps, doors, creaks). Real field recordings would make the monsoon richer, but the good free libraries need a login or a large manual download, so only you can fetch them. Skip this if you like; the game is complete without it.
1. **Sonniss "GDC Game Audio Bundle"** (free, royalty-free, commercial use allowed, no attribution required; the files themselves may not be redistributed, which is fine: the game ships only processed versions). Open https://sonniss.com/gameaudiogdc in your browser, click the latest year's bundle, and download it (it's large: 20–30 GB, split into parts; a download manager or the torrent link helps).
2. Unzip it anywhere (an external drive is fine). You don't need to sort through it.
3. In Finder, search inside the unzipped folder for these words and copy any matching **.wav** files you find into the project folder `assets-src/manual/sonniss/` (create the folders if needed; this folder is never uploaded to GitHub): `rain tin roof`, `rain leaves`, `monsoon`, `thunder distant`, `stream`, `river`, `frogs`, `crickets night`, `owl`, `jackal`, `dog bark distant`, `wood creak`, `door creak`, `footstep mud`, `footstep puddle`. A dozen files is plenty; long ones (a minute or more) are best for beds.
4. **Freesound** (optional too): create a free account at https://freesound.org, then for each sound you like that is marked **Creative Commons 0** (the licence is shown on the sound's page), click **Download** and save it into `assets-src/manual/freesound/`. Write the sound's number (in its web address, e.g. freesound.org/people/…/sounds/**123456**/) into a text file `assets-src/manual/freesound/ids.txt`, one per line.
5. Tell Claude "I've put sounds in assets-src/manual". 
Claude verifies: lists the files, listens to each by spectrogram and loudness, adds the ones that fit to the manifest as `source: manual` (Sonniss: licence `Sonniss-RF`; Freesound: `CC0` with its id), builds them to Opus and swaps them in for the synthesized layers where they sound better.

### M9.2: Listen in Safari and Firefox (Phase 9) ⏳ (optional, nothing waits on it)
Why: Claude can measure the sound but can't hear it, and couldn't start Firefox here. Ten minutes, with headphones.
1. Open **Terminal**, go to the project folder (`cd ~/Developer/02Projects/Dead-Signal`) and run `pnpm dev`. Leave it running.
2. In **Safari**, open `http://localhost:5173/?level=slice&debug`. Click **Continue**, wait for **Click to begin**, click it. Walk forward with **W** for a minute (hold **Shift** to run). The drizzle turns to rain, then a storm, with thunder.
3. Do the same in **Firefox** (install it from https://www.mozilla.org/firefox/ if needed).
4. Tell Claude, per browser: do you hear rain, wind, crickets and frogs, thunder after the flashes, footsteps? Does anything crackle, stutter or click (especially when you press **Esc** to pause and resume)? Is anything much too loud or too quiet?
5. Stop the server in Terminal with **Ctrl+C**.
Claude verifies: your notes, recorded in PROGRESS and ADR-0004 (the format decision).

### M12.1: Save and continue in Safari (Phase 12) ⏭️ (folded into M18.1)
Why: saves live in the browser's IndexedDB, and Safari's storage rules differ from Chrome's; Claude can run WebKit headless but not your real Safari. Ten minutes.
1. Open **Terminal**, go to the project folder (`cd ~/Developer/02Projects/Dead-Signal`) and run `pnpm dev`. Leave it running.
2. In **Safari**, open `http://localhost:5173/?spawn=sthaan-highway&time=21:00`. Click **Continue** on the warning. The title should show a radio on a rainy windowsill; turn its dial with the arrow keys or the mouse wheel and choose **नया खेल · New Game**.
3. When **Click to begin** appears, click it. You stand in front of a small whitewashed roadside shrine. Look down at the clay lamp inside it until the prompt says **Light**, then hold the **left mouse button** for a second. The lamp lights and a list of three save slots appears. Click **Slot 1**. It should say *Saved to Slot 1*.
4. Walk a few steps, then press **Esc**: the screen fills with static and the dial shows *Resume, Settings, Load, Quit to title*. Try **Settings**, change the field of view, press **Back**.
5. **Reload the page** (⌘R). Click **Continue**, then on the radio choose **जारी रखें · Continue**, then **Click to begin**. You should be back at the shrine, its lamp still burning.
6. Tell Claude: did each step work? Anything odd (text, sound, the rain on the window, the static)? If something failed, the exact step.
7. Stop the server in Terminal with **Ctrl+C**.
Claude verifies: your notes, recorded in PROGRESS (and a fix if Safari differs).

### M12.2: The credits' "made by" line (Phase 12) ✅ (2026-12-04)
The credits screen lists every third-party asset and library, but had no line for who made the game. **Decided 2026-12-04:** "A game by Arunish Rajput", under the tagline at the top of the credits.

### M13.1: GitHub Actions can't start: billing or spending limit (Phase 13) ⏸ (deferred by the owner 2026-12-04: "leave it for now"; phases close on local verification until then)
Why: since 2026-11-11 22:03 GitHub refuses to start any CI job on the repo ("The job was not started because recent account payments have failed or your spending limit needs to be increased"). Only the account owner can fix billing.
1. Open https://github.com/settings/billing (signed in as `arunishrajput`).
2. Under **Payment information**, check the payment method: if a payment failed, update the card and retry the payment.
3. Under **Spending limits** (or **Budgets and alerts**), find **Actions** and raise the limit above $0 (or set a budget), or confirm the included minutes haven't run out for this month.
4. Open https://github.com/arunishrajput/dead-signal/actions, select the latest **CI** run and press **Re-run all jobs** (or just tell Claude it's fixed).
You should see: the run's jobs start within a minute (check, then five e2e shards of ~15–30 min each).
How Claude verifies: `gh run list -L 1` shows a run that actually ran its jobs (not finished in seconds), and its result.

### M15.1: Voice lines (Phase 15) ✅ (2026-12-04)
The game has 237 short voice lines (Hindi/Hinglish), listed with their casting in `docs/VOICE_SCRIPT.md`.
- ✅ **Decided 2026-10-24:** Claude generates them with **ElevenLabs Eleven v4** (`eleven_v4`, ADR-0009). Your API key is stored in `.env.local` on this Mac (never committed). Plan: Starter since the 2026-12-04 payment (40k characters/month; was Creator, 131k); the whole script is about 11.6k characters, the auditions 690.
- **Keep the ElevenLabs plan on a paid tier** while lines are being generated (that is what grants commercial use).
- **If you ever rotate the key** (ElevenLabs dashboard → API Keys): open `.env.local` in the project folder, replace the value after `ELEVENLABS_API_KEY=`, save. Or just give Claude the new key.
- Placeholder subtitles and beeps work until the lines exist.

**Step A: pay the open ElevenLabs invoice ✅ (2026-12-04: paid; the account is on the Starter plan, active, 40,000 characters a month, enough for the whole script; the sample line generated)**
Why: since the 2026-11-04 renewal the subscription is `past_due` with an open invoice. ElevenLabs refuses text-to-speech until it's paid ("Your subscription has a failed or incomplete payment"), and the commercial licence needs a paid plan in good standing.
1. Open https://elevenlabs.io/app/subscription and sign in.
2. Find the unpaid invoice (a banner, or **Billing → Invoices**) and press **Pay** (update the card first if it was declined).
3. Wait until the page shows the Creator plan as active, with no unpaid invoice.
4. Tell Claude: "ElevenLabs is paid."
You should see: the Creator plan active, 131,000 characters a month.
Claude verifies: `node scripts/audio/generate-vo.ts --dry-run --only line:sample-sharda --env-file .env.local` prints `status active` and "A real run would spend 46 characters".

**Step B: approve the casting ✅ (approved 2026-12-04: the whole script generated, built and in the game)**
Why: the voices are a creative decision. Claude has picked one ElevenLabs Voice Library voice per character (the table at the top of `docs/VOICE_SCRIPT.md` says which and why); nothing is generated in bulk until you approve.
1. Claude generates the sample line (Sharda: "नमस्कार, कालाघाट। चाय गरम रखिए, बारिश लंबी है।") and one short audition clip per character, about 740 characters in all, and tells you when they're ready.
2. In Finder, open the project folder, then `assets-src/vo/auditions/`: one `.mp3` per character (`sharda.mp3`, `vetala.mp3`, `bhola.mp3`, `jaiswal.mp3`, `vikram.mp3`, `child-vikram.mp3`, `dinesh.mp3`, `announcer.mp3`, `ghost.mp3`, `ghost-man.mp3`, `ghost-child.mp3`, `kamini.mp3`, `bhairav.mp3`). Select one and press Space to listen. The sample is `public/assets/audio/vo/sample-sharda.webm` (open it in Chrome).
3. For each character, ask yourself: does this sound like the person in `docs/VOICE_SCRIPT.md` (age, warmth, a Kumaon hill-town Hindi rather than a city ad voice)? Is the Hindi pronounced right, names included?
4. Reply to Claude with either **"Casting approved"**, or the changes you want, in plain words, for example: "Bhola older and rougher", "Sharda warmer; try the Kahani voice", "the Vetala should sound more wrong". To pick a voice yourself, browse https://elevenlabs.io/app/voice-library (filter Language: Hindi) and paste its name or link.
You should see: 13 short clips and the sample, each a few seconds long.
Claude then: changes `src/content/audio/voices.ts` for every voice you asked about, regenerates only those auditions (`pnpm vo:generate --audition --force`, a few hundred characters), and asks again. Once you approve, it generates the whole script (`pnpm vo:generate`, about 11.6k characters, checked with `--dry-run` first), processes it (`pnpm vo:process`) and wires the lines into the game (P15.8b). Mispronounced words are fixed by respelling them in the script and regenerating only those lines.

### M18.1: The browser matrix: the full game in Chrome, Edge, Safari and Firefox (Phase 18) ✅ done 2026-12-10 (the owner: "Everything worked fine and as expected" in all four; recorded in PRD §4 and PERF_LOG P18.4; replaces M8.1 and M12.1)
Why: PRD §4 promises the game in all four; Claude can drive their engines headless but not your real browsers, their GPU drivers or their storage. About 20 minutes; each browser is the same five steps.
1. Open **Terminal**, go to the project folder (`cd ~/Developer/02Projects/Dead-Signal`), run `pnpm build`, then `pnpm preview`. Leave it running (it prints `http://localhost:4173`).
2. In the browser, open `http://localhost:4173/?debug` (the `?debug` adds a small numbers panel at the top left). Click **Continue** on the warning, choose **नया खेल · New Game** on the radio, and when **Click to begin** appears, click it. Note roughly how long that took.
3. Play two minutes of the Prologue: walk with **W A S D**, look with the mouse, press **F** for the torch. Read the panel's first line: the renderer (**WebGPU** or **WebGL**) and **fps**.
4. Press **Esc**, choose **Settings**, set **Frame rate** to *Match the display*, press **Back**, **Resume**. Is it smoother or the same?
5. Press **Esc** → **Quit to title**, then on the radio choose **जारी रखें · Continue**: you should be back where the last autosave was (the Prologue's start is fine).
Do it in **Chrome**, **Edge** (Microsoft's, if installed: https://www.microsoft.com/edge), **Safari**, and **Firefox** (https://www.mozilla.org/firefox/). For each, tell Claude: did it start, how long to Click to begin, the renderer, the fps, did Continue work, and anything wrong (black screen, missing sound, flicker). A screenshot each is ideal (**Cmd+Shift+4**, then **Space**, then click the window).
6. Stop the server in Terminal with **Ctrl+C**.
Claude verifies: your notes, recorded in PERF_LOG's browser matrix and the PRD's table (§4), with a fix for anything a browser gets wrong.

### M18.2: (Optional) A playtest by eye and ear (Phase 18) ⏳ (optional, nothing waits on it)
Why: Claude checks sound by measurement and pictures by screenshot; these few things want a person's eye and ear. Do any or all of them, in any order, in Chrome. Each is a few minutes.
**Setup (once):** in Terminal, `cd ~/Developer/02Projects/Dead-Signal`, then `pnpm build`, then `pnpm preview` (leave it running). For every link below: open it, click **Continue** on the warning, choose **नया खेल · New Game**, then **Click to begin**. Some steps ask you to paste a line into the **console**: press **Cmd+Option+J** (the game pauses), click in the console at the bottom, paste the line, press **Enter**, then press **Cmd+Option+J** again and click the game to carry on. (The first time, Chrome may ask you to type `allow pasting` and press Enter first.)
1. **The Prologue's voices and sounds.** Open `http://localhost:4173/` (no flags: the story from its start). Play to the dhaba (about 10 minutes). Listen for: is each voice paced naturally (no line rushed or left hanging)? The **jeep stalling** at the barricade, the **truck's engine idling** at the junction and the **phone bell** at the dhaba's phone booth are made by the computer, not recorded: do any sound fake enough to break the mood? At the barricade, is the **gap you slip through** easy to see?
2. **The shortcut's clearing.** Open `http://localhost:4173/?spawn=shortcut&time=21:00&nocreatures`. Walk the path through the trees with the torch (**F**). Does the clearing read as a clearing, and is the way on clear?
3. **The relay mast's lights.** Open `http://localhost:4173/?spawn=dhaba&time=18:40&weather=clear` (dusk), then `http://localhost:4173/?spawn=bazaar&time=22:00&weather=clear` (night). Look for the mast's red lights on the ridge. Are they visible but not too bright, and do they blink believably?
4. **The transformer's hum.** Open `http://localhost:4173/?debug&spawn=bazaar&time=21:00&nocreatures`, paste `__DS__.narrative.setFlag('flag:n1.fuse-fixed')` in the console, and walk to the transformer on its two poles at the square's south side. Does the hum sound like mains electricity?
5. **The mashaal's flame.** Open `http://localhost:4173/?debug&spawn=kaal-ghat&nocreatures`, paste `__DS__.skipTo('n4')`. Pick up the **mashaal** (a bamboo torch lying near the ghat's steps), carry it to a pyre's embers and light it (look at the embers and **click**). Does the flame look like fire, in the hand and lighting the ground?
6. **The Vetala on the mast, and the generator.** Open `http://localhost:4173/?debug&spawn=relay-station&nocreatures`, paste `__DS__.skipTo('n5')`. Paste `__DS__.narrative.setFlag('flag:n5.power')`: does the **generator** in its shed sound like a diesel engine? Then climb the mast's ladder (look at its foot and **click**, then hold **W**): at each lightning flash the Vetala clings to the lattice near you. Up close, does its static face look right, or flat like a sticker?
Tell Claude, per number: fine, or what's wrong (a screenshot helps: **Cmd+Shift+4**, **Space**, click the window). Stop the server with **Ctrl+C**.
Claude verifies: your notes, each one fixed or recorded with a reason (recordings for the made-up sounds need M9.1).

### M19.1: Hosting account: Cloudflare Pages (Phase 19) ✅ (2026-12-11)
- ✅ **Done 2026-12-11 by Claude in your Chrome, at your request:** you were already signed in to Cloudflare, so no sign-up was needed. It created the token `dead-signal deploy` (Cloudflare's new token page: **Start from scratch → Start with an Account policy**, your one account rather than "All accounts", **Cloudflare Pages: Edit** only, no expiry, no IP filter). The token went from Cloudflare's Copy button straight into `.env.local` without being shown, the account ID was added next to it, and the clipboard was cleared. `pnpm site:check` passes.

Why: the game goes on the web as static files on **Cloudflare Pages** (free: no card needed, no bandwidth bill). Only you can create the account. Claude then builds the game on this Mac and uploads it with Cloudflare's `wrangler` tool, using a token that can do nothing but manage Pages sites. Your GitHub repo stays private and isn't connected to Cloudflare.
1. Open https://dash.cloudflare.com/sign-up, sign up with your email and a password, and confirm the email Cloudflare sends you. If it asks what you want to build or which plan, skip it or choose **Free**.
2. Open https://dash.cloudflare.com/profile/api-tokens (or: the person icon, top right → **My Profile** → **API Tokens**) and press **Create Token**.
3. Scroll to **Custom token** and press **Get started**.
4. **Token name:** `dead-signal deploy`.
5. **Permissions:** in the one row shown, pick **Account** in the first box, **Cloudflare Pages** in the second, **Edit** in the third.
6. **Account Resources:** leave **Include** and pick your account (it's usually named after your email). Leave everything else as it is.
7. Press **Continue to summary**, check it reads "Cloudflare Pages: Edit", then press **Create Token**.
8. Press **Copy** next to the token. Cloudflare shows it **only once**: keep the tab open until step 10.
9. Find your **Account ID**: open https://dash.cloudflare.com, press **Cmd+K**, type `account id`, and pick **Copy account ID**. (Or: **Workers & Pages** in the left menu, then the copy button next to **Account ID** under **Account Details**.)
10. Put both into `.env.local` (the same private file as the ElevenLabs key, never committed): in Claude Code type `! open -e .env.local` and press Enter; it opens in TextEdit. Add these two lines at the end, with your values after the `=` (no spaces, no quotes), then save (**Cmd+S**) and close:
    ```
    CLOUDFLARE_API_TOKEN=paste-the-token-here
    CLOUDFLARE_ACCOUNT_ID=paste-the-account-id-here
    ```
11. Tell Claude: "M19.1 done".

You should see: on the API Tokens page, a token named `dead-signal deploy` with the permission "Cloudflare Pages: Edit".
What happens next: Claude creates a Pages project and uploads the game. Its address is **https://dead-signal-v1.pages.dev** (since 2026-12-11, at the owner's request; the first project, `dead-signal`, got `https://dead-signal-5ra.pages.dev` because the plain name was taken). **Anyone with the link can play it** from then on. Preview builds get their own addresses for checking before the main one changes.
Claude verifies: `pnpm site:check` (it reads the two values without printing them and lists the account's Pages projects with them; it doesn't ask who the token belongs to, because a token limited to Pages may not read that).
If you ever need to revoke it: the API Tokens page → the `⋯` next to `dead-signal deploy` → **Delete**. The site keeps running; Claude just can't update it until a new token is in `.env.local`.

### M19.2: Play the live site, as a player would (Phase 19, after M19.1) ✅ (2026-12-11)
- ✅ **Done 2026-12-11:** the owner played https://dead-signal-5ra.pages.dev and reported it "running good": nothing to fix.

Why: the last check before 1.0 is the real address on your own machine and network, which no automated test can stand in for. About 20 minutes. The address: **https://dead-signal-v1.pages.dev** (it was `dead-signal-5ra.pages.dev` when this was done). Use headphones.
1. **Chrome:** open the address in a normal window. The warning appears, then the title (the radio on the windowsill). Choose **Credits**: the version shows under "A game by Arunish Rajput", and at the end the **About** and its `third-party-licenses.txt` link (click it: a text file opens in a new tab). Press **Esc**.
2. **New Game:** play the Prologue for about 10 minutes (the drive, the barricade, the walk to the dhaba). Press **Esc**: the pause menu; open **Settings**, change the volume, close it, resume.
3. **Quit to the title**, then **Continue**: it picks up where you saved (a shrine's diya, or the autosave).
4. **Offline:** with the game at the title or playing, wait a minute (it keeps the game for offline play in the background), then turn **Wi-Fi off** (menu bar → Wi-Fi → off). Reload the page (**Cmd+R**). The warning and title should come back; **Continue** should load and play. Turn Wi-Fi back on.
5. **Safari** and **Firefox** (and Edge if you like): open the address, go through the warning to the title, start a New Game and play a minute.
6. Optional: send the address to a friend and ask whether it starts for them.
Tell Claude, per number: fine, or what went wrong (a screenshot helps: **Cmd+Shift+4**, **Space**, click the window).
Claude verifies: your notes, each one fixed (and redeployed) or recorded with a reason.

---

## Template (Claude uses this for new items)
```
### M<phase>.<n>: <Short title> ⏳
Why: <one sentence on why this needs a human>
1. <click-by-click step>
2. <…>
You should see: <expected result>
Claude verifies: <command or check>
```

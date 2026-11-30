<div align="center">

**English** · [עברית](README.md)

# ✍️ whiteboard-video

**Whiteboard explainer videos, written in code.**
An agent skill for Claude Code and Codex: a real hand writes, draws and colors your story on a board,
renders it to MP4, and syncs the narration to every stroke. Rendering costs $0.

[**Live page & demos →**](https://malachi-user.github.io/whiteboard-video/en/) &nbsp;·&nbsp;
[Install](#install) &nbsp;·&nbsp; [How it works](#how-it-works) &nbsp;·&nbsp; [SKILL.md](SKILL.md)

<br>

<img src="docs/media/english.gif" width="250" alt="A hand writes 'Your Monday without a system' and draws a phone flooded with messages">
&nbsp;&nbsp;
<img src="docs/media/characters.gif" width="250" alt="A hand outlines a cartoon business owner and then colors him in">
&nbsp;&nbsp;
<img src="docs/media/narrated.gif" width="250" alt="A Hebrew whiteboard explainer being written right to left">

<sub>English starter · characters outlined, then colored · Hebrew with narration (RTL)</sub>

<br><br>

<a href="https://esekchacham.co.il/?utm_source=github&utm_medium=readme"><img src="docs/media/esek-chacham-logo.webp" width="220" alt="עסק חכם (Esek Chacham)"></a>

<sub>An open-source project by <a href="https://esekchacham.co.il/?utm_source=github&utm_medium=readme">עסק חכם (Esek Chacham)</a></sub>

</div>

---

## Why

Whiteboard explainers convert, but the usual way to make one is a subscription tool, stock hands and hours on a
timeline. This skill lets your coding agent write the whole video as a short JavaScript file and render it locally:

- **A real hand**, not a cartoon one: a photo-real hand with the marker tip anchored to the line.
- **Handwriting that writes itself**, glyph by glyph, left-to-right for English and right-to-left for Hebrew/Arabic.
- **Marker strokes with natural jitter** for shapes, arrows, charts and any 24x24 SVG icon (Lucide style).
- **Characters outlined, then colored in**: turn any flat cartoon into line art, pen paths and scribble-filled color regions.
- **Camera pans** between board "pages", marker-scratch SFX, whooshes and an optional music bed synthesized in code.
- **Narration synced phrase by phrase** to the drawing it describes, auto-ducked and normalized to -14 LUFS.
- **Visual QA built in**: contact sheets, full-size frames and a frozen/blank/flash report before you render.
- **Vertical 1080x1920** by default, ready for Reels, Shorts and TikTok.

## Install

```bash
# Claude Code (all projects)
git clone https://github.com/malachi-user/whiteboard-video ~/.claude/skills/whiteboard-video
cd ~/.claude/skills/whiteboard-video/studio && npm install

# Codex
git clone https://github.com/malachi-user/whiteboard-video ~/.codex/skills/whiteboard-video
cd ~/.codex/skills/whiteboard-video/studio && npm install
```

Requirements: Node 22+, Google Chrome or Chromium (or set `CHROME=/path`), ffmpeg.
For packing your own hands and characters: `python3 -m pip install pillow numpy scipy`.

Then ask your agent:

> Make a 30-second whiteboard video explaining how our onboarding works.

## Try it without an agent

```bash
cd studio
node render.mjs films/starter-en.html --grid 24   # contact sheet in out/starter-en-grid.jpg
node render.mjs films/starter-en.html             # out/starter-en.mp4 (35 s, music synthesized in code)
```

## How it works

```
 1 Script        three pages: problem → solution → bottom line
 2 Board         text() · path() · svg() · char() · pan()  in one HTML file
 3 Visual QA     --grid / --only / --qa
 4 Narration     any TTS, one line per call, split into phrases on silences
 5 Render        headless Chrome → frames piped into ffmpeg → MP4
 6 Mix           mix-vo.mjs: sample-accurate placement, ducking, -14 LUFS
```

A board is just code:

```js
text({ str: 'Less chaos.', x: 540, y: 3680, size: 180, family: HEAD, color: INK, dur: 1.3 });
path({ paths: P.line(220, 3924, 860, 3930), color: 'rgba(255,214,61,.75)', width: 96, dur: .55 }); // highlighter
path({ paths: svg('M4 12 L10 18 21 5', 235, 3040, 7), color: INK, width: 9, dur: .7 });             // a check icon
char({ slug: 'owner-happy', x: 540, y: 2000, hgt: 1360, drawDur: 4.6, colorDur: 5 });           // outline, then color
pan(3240);                                                                                          // next page
```

## What's inside

```
SKILL.md                 the recipe the agent follows
references/              prompts for generating a new hand and new characters with any image model
studio/
  render.mjs             film → MP4 / contact sheet / frames / QA report
  mix-vo.mjs             narration placement, ducking and loudness
  films/                 whiteboard-synced (recommended, v2 engine), starter-en, Hebrew demo, narrated demo, draw-then-color characters
  dev/                   wb-sync.mjs: automatic check that ink only appears under the hand
  films/lib/             the hand, handwriting fonts, packed characters
  assets/                pack_hand.py · pack_color_char.py · pack_codex_asset.py + source images
  engine/                Canvas 2D / WebGL / WebAudio engine
docs/                    the landing page (GitHub Pages)
```

## What costs money

| Part | Cost |
|---|---|
| Board, hand, characters packing, SFX, synthesized music, render, mix | **$0**, runs on your machine |
| Narration | whatever your TTS costs (optional) |
| New hand / new characters | one image-model call each (optional, the repo ships with a hand and two characters) |
| External music track | optional |

The skill tells the agent to quote these costs and wait for your approval before calling any paid API.

## Community: בונים בבינה (Bonim BeBina)

**Bonim BeBina ("Building with AI")** is the עסק חכם WhatsApp community for building websites, apps and automations with AI (in Hebrew).
Members share skills like this one, guides, new tools and real projects, and ask when they get stuck.
The community site collects every post from the group, sorted by topic, so you can come back and search.

[**Join the WhatsApp group**](https://chat.whatsapp.com/FSlUqgKeBHTAup4jabhl4g) &nbsp;·&nbsp; [**bonim.esekchacham.co.il**](https://bonim.esekchacham.co.il/?utm_source=github&utm_medium=readme)

## Want a video like this for your business?

**עסק חכם (Esek Chacham, "Smart Business")** turns businesses into smart systems: less overload, more control, more growth.
This skill came out of our day-to-day work with businesses, and we share it for free.
If you'd rather have explainer videos, content or work systems built for you, without touching code:

[**esekchacham.co.il**](https://esekchacham.co.il/?utm_source=github&utm_medium=readme) &nbsp;·&nbsp; [**Talk to us on WhatsApp**](https://wa.me/972542207149)

## Credits

- Engine based on [Motion Forge](https://github.com/arielaizn/motion-forge-plugin) by Ariel Aizenshtat · PixMind Studio (MIT).
- Fonts: Caveat, Gveret Levin, Playpen Sans Hebrew and others under the SIL Open Font License 1.1 (`studio/fonts/OFL.md`).
- Made by [Malachi Gutman](https://github.com/malachi-user) · [עסק חכם](https://esekchacham.co.il/?utm_source=github&utm_medium=readme). MIT License.

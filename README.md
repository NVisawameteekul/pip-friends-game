# Zenji's Journey

A learning game for children that runs in any browser on a phone, tablet or laptop. No install and no build step: it is plain HTML, CSS and JavaScript, served as static files.

## What is in it

| Mode | Who sees it | What it is |
| --- | --- | --- |
| Quizzes | Always open | Math, English, Chinese, Thai and Brain teasers, three levels each. Questions are either "tap the right choice" or "put the tiles in order". |
| Adventure | Parent switches it on | *The Adventure of (player name)*: seven islands, 22 chapters. Each chapter alternates story scenes with short quizzes and awards stars, Sea Gems and cards. |
| Storytelling | Parent switches it on | The 22-chapter storybook *The Big Adventure of Pip and Friends*, read aloud, with two art styles (Drawing, Painterly Fantasy Realism). |
| Kart | Parent switches it on | Seven Islands Grand Prix, a small kart race on seven island tracks. |

The whole interface works in English, Thai and Chinese (the globe button). The story has its own language switch, and Chinese text can show pinyin above the characters.

### Parent corner

Hold the lock at the bottom of the page for two seconds. The first time, a grown-up solves a multiplication sum and chooses a four-digit PIN; after that the PIN opens it. Inside are three switches (Adventure, Storytelling, Kart). They stay as set until changed there. The PIN is stored on the device only, as a salted hash.

### Players and progress

Each player has a nickname. Progress (stars, cards, bookmark, settings) is kept in the browser on that device. Nothing is sent anywhere and there are no accounts.

## Run it

Any static web server works. From this folder:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`. Opening `index.html` straight from disk does not work, because browsers block script modules on `file://`.

### Put it on GitHub Pages

Push this folder to a repository, then in the repository open Settings, Pages, and choose "Deploy from a branch", branch `main`, folder `/ (root)`. The site appears at `https://<owner>.github.io/<repo>/`. All paths in the app are relative, so it works under any repository name.

## Sound

- **Story narration** is recorded, one MP3 per chapter and language: `audio/story/en/chNN.mp3`, `audio/story/th/chNN.mp3` and `audio/story/zh/chNN.mp3`. `data/book/timing-en.json`, `timing-th.json` and `timing-zh.json` hold the start and end of every paragraph, which is how the reader highlights the paragraph being read, turns the page in time and jumps when a paragraph is tapped. English and Thai are the cast recordings. Chinese is made with text-to-speech voices, a storyteller plus a voice for each character, by `tools/zh_cast.py` (the cast table is at the top of that file). A chapter without a recording is read by the device's own voice.
- **Music and sound effects** are synthesised in the browser until real files are installed. To install a file, put it in `audio/music/` or `audio/sfx/` and name it in `audio/manifest.json`:

  ```json
  { "music": { "main": "main-theme.mp3", "coconut": "coconut-island.mp3" },
    "sfx": { "clash": "sword-clash.mp3" } }
  ```

  Music keys: `main`, `quiz`, `story`, `kart`, and one per island: `coconut`, `lava`, `forest`, `jungle`, `misty`, `giant`, `wisdom`.
  Effect keys: `tap`, `place`, `right`, `wrong`, `star`, `win`, `page`, `unlock`, `gem`, `magic`, `fire`, `clash`, `whoosh`, `splash`, `bump`.

## Folders

```
index.html            page shell
css/app.css           all styling
js/main.js            routing, home, quiz pages
js/quiz-gen.js        question generators      js/quiz-play.js   one quiz round
js/adventure.js       map, islands, chapters, card album
js/story.js           storybook shelf and reader (also used for adventure scenes)
js/kart.js            kart race                js/parent.js      parent corner
js/audio.js           music, effects, voice    js/i18n.js        every interface text in three languages
js/store.js           players and progress     js/ui.js          small helpers
data/words.json       word lists for the quizzes
data/book/            chapter text (English, Thai, Chinese with pinyin) and narration timing
assets/book/d, p      page art: Drawing and Painterly, 310 pages each
assets/cards, ui      collectable cards, map and island pictures
audio/                narration, music, effects
tools/                scripts that build the data (not needed to run the game)
docs/voice-samples/   Chinese narrator samples (voice A was chosen) and one sample per character
```

## Rebuilding the data

The files in `data/` and `assets/` are generated from the source packs. They are committed, so this is only needed when the source changes.

```bash
python3 tools/import_content.py --content <content-pack> --handover <handover-pack>
```

```bash
python3 tools/align_audio.py --lang en --audio <folder with Pip_ChapterNN_EN.mp3> --copy
```

```bash
python3 tools/align_audio.py --lang th --audio <folder with Pip_ChapterNN_TH.mp3> --copy
```

Chinese narration (each character has a voice; see the notes at the top of the tool):

```bash
python3 tools/zh_cast.py plan <work folder>
```

```bash
python3 tools/zh_cast.py build <work folder> --install
```

The story text has been trimmed: "said Pip" style lines are left out wherever the speaker is already clear, in all three languages, and the recordings were cut to match (`tools/trim_tags.py`). Run it again after a fresh import, before recording or aligning narration.

`import_content.py` needs `pypinyin`; `align_audio.py` needs `ffmpeg`. The Chinese story text lives in `tools/zh/` (one file per chapter, with the name glossary in `tools/zh/GLOSSARY.md`) and can be edited by hand before re-running the import.

## Question sources

- Built-in generators in `js/quiz-gen.js` make most questions with fresh numbers and words each time.
- `data/k2math.json` holds the K2 maths worksheet questions (dots, column sums without carrying, comparing). The **K2 maths practice** subject uses a third of them as printed and builds the rest in the same forms with new numbers and new ways of asking.
- `data/bank/*.json` hold questions written from the K2 homework booklet and the English and Chinese vocabulary books, about 2.5 to 3.5 times as many as the source questions. Check a bank with `python3 tools/check_bank.py data/bank/*.json`.
- Writing questions (`js/write.js`) give a finger-writing pad sized to the screen. Tracing compares the strokes with the letter; one-digit answers are recognised. After three tries the answer is shown and the game moves on.

Storybook narration plays at 1.2x in English, 1.15x in Thai and 1.1x in Chinese (`RATE` in `js/audio.js`).

`assets/photos/temple.webp` is a photo-realistic picture of a Thai temple made with Artlist's AI image tool for the "temple" questions (AI-made, not a photograph).

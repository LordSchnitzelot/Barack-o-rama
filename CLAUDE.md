# CLAUDE.md – standing rules for this project

## The spec is the source of truth
- `SPEC.md` is the source of truth for what the app does and in what order it is built
  (section 11, Build order).
- Read the relevant sections of `SPEC.md` before changing anything. If a request conflicts with
  the spec, or the spec is unclear, say so and ask before building.
- Do not change `SPEC.md` unless the user asks. If something you learn should change it
  (for example a test result from section 12, Risks), suggest the change and let the user decide.

## The user is not a programmer
- Explain every change in plain language: what changed, what the user will notice, and what to
  test. Avoid jargon; when a technical word is needed, explain it in one short sentence.
- When work is done, give simple, step-by-step instructions for testing it on a phone.

## Never put API keys in the repository
- No API keys, tokens or passwords in any file, commit, comment or example.
- The demo asks each user to type their own key in Settings, and it is stored only in that
  user's browser. Keys move to a small backend later (spec section 3.2).

## Hosting
- The site is hosted on GitHub Pages from the `main` branch. What is on `main` is what people see.
- Changes on other branches are not live until they are merged into `main`. Say this clearly when
  work is on a different branch.
- The app must keep working as plain static files (no build step) unless the spec says otherwise.

## Project notes
- `index.html` is the page (plain HTML): a home screen with Chat, Guide and Drills. Its code:
  `app.js` (home, Settings with backup and install, My words), `shell.js` (what all screens share), `talk.js` (the Chat and
  Guide screen, with the session summary), `drill-screen.js` (the Drills screen), `services.js`
  (AI model, speaking and listening behind swappable providers), `tutor.js` (tutor instructions and
  reply checking, tested by `tutor.test.mjs`), `meanings.js` (the AI picks the meaning of each word before a message
  appears), `words.js` (My words records and scores), `dictionary.js` (finds the words of the tutor's
  sentences in the dictionary, in code), `store.js` (IndexedDB) and `packs/en-he/pack.js` (the language pack).
  These are ES modules, so the page must be opened over http(s), not as a local file.
- Every interface text lives in `strings.js`, in English and in Hebrew (the Hebrew uses the plural,
  "הקישו", to address everyone). Add new text to both; `strings.test.mjs` fails if one is missing.
  In `index.html` an element gets its text from `data-t="key"`. Learning content (the tutor's
  sentences, dictionary words, drill prompts) is never translated and keeps its own direction:
  mark it with `attrs(lang)` from `shell.js`.
- The app has four looks, chosen in Settings: `tides` ("Two tides", the default), `scrapbook`, `aurora` and
  `brutal`. `looks.js` lists them and says how to add one. `looks/base.css` is the layout they all share,
  `looks/<look>.css` draws one look on top of it, and `looks/<look>.js` makes the scenery behind the screens.
  The screens are the same in every look: a new element gets its place in `base.css` and must then be looked at
  in all four, in both interface languages and on a small phone (360×640). A look never needs its own code in the
  screens: it follows what happens through attributes on `<body>` such as `data-mic` (the list is in `looks.js`).
- The owner's wishes for the looks: no pencil in Scrapbook; the lights of Aurora are slow and soft and never
  flicker, also while someone speaks; no retro-futurism; "Not quite" in Drills never comes in like the learner's
  words (written, in Scrapbook), so it stands out from them; in the Drills of Two tides the lower part gets
  about half of the screen, so it is not crowded.
- Things move when they are touched, each look in its own way. A pressed button goes down at once and comes back
  slowly, or a short tap on a phone would show nothing. From one screen to another the old and the new one move
  together (`move` in `app.js`, `::view-transition` in `looks/<look>.css`), and a tap goes through while they do.
- `body[data-turn=yes]` is the learner's turn to speak (`yourTurn` in `shell.js`): it begins when the tutor's voice
  has ended, and every look then makes the microphone stand out, also on phones that ask for less movement.
- The learner's words come in one by one while they speak, each look in its own way (`showHeard` in `shell.js`,
  `.heard` in `looks/<look>.css`). The tutor's words do not light up while they are read aloud: Phonon does not
  tell when each word starts, so it would be a guess (the owner asked for the learner's words only).
- In the style files: no rule inside another rule (older iPhones drop it), `button.mic` for the microphone button
  (its icon has the class `mic` too), `[lang=he]` for Hebrew content (`:lang(he)` is also true for the Hebrew
  interface), and `:where()` when a group of selectors has an id in it, or it wins over the rules after it.
- `sw.js` is the service worker: it serves the newest files from the network and keeps a copy for
  offline use. A new module or data file must be added to its `FILES` list; `pwa.test.mjs` checks this.
- `backup.js` makes and reads backup files; API keys are never put in a backup.
- `node tools/browser-check.mjs` clicks through the whole app with a pretend AI, microphone and
  voice (it needs Playwright). Run it after changing a screen or `services.js`, and with `--look <look>` in
  every look after changing `index.html` or a file in `looks/` (the four can run at the same time).
- `drills.js` is the Drills logic; `drill-screen.js` is its screen and `drill-data.js` connects it to
  the dictionary files and My words. Drills use no AI (the owner's decision, spec 3.3 and 6.2):
  `answers.js` checks the answers in code (words, and sentences against their stored right answers), and
  `mistakes.js` names what is wrong in a sentence. An answer in other words is not called wrong ("That is
  not the answer I have"). `weak-spots.js` keeps the grammar missed in sentences. Run `node --test`
  after any change to it or to any other file with a `.test.mjs` partner. Choices for the spec's open questions are marked `DEFAULT (open question)`.
- The dictionary and sentences are built from `packs/en-he/drills/source/` by
  `tools/build-dictionary.py` and `tools/build-sentences.py` (see `docs/drills-data-format.md`).
  Edit the source files, not the JSON, then run both scripts and `node tools/validate-drills.js`.
  A right answer that is marked wrong: add it to `answers.txt` (words) or to the `=` line of the
  sentence in `sentences.txt`, or to `packs/en-he/hearing.js` if speech recognition wrote it oddly.
  New sentences go at the end of `sentences.txt`, because a sentence's id follows its place there.
  In a Hebrew answer the pronoun and the verb must fit each other: write (אתה תגיע|את תגיעי).
- An entry with a label takes only the meaning in its brackets: "to lose (no longer have)" is לאבד, not
  להפסיד. In `answers.txt`, never give one entry the answer of another entry with the same spelling,
  unless people really use both ("free (not busy)" is פנוי or חופשי). The app then says "Another meaning
  of this word" (`checkWordAnswer`, `answers.js`). When a label changes, the keys in `answers.txt`,
  `say-as.txt`, `rarer-meanings.txt` and `sentences.txt` change with it; the build names the ones that do not fit.
  The app shows a label only when another entry has the same spelling. When it does not show it ("shift", "bow"),
  the learner cannot know which meaning is asked, so the other common meanings are right too (שינוי, קידה).
- Every common meaning of a word is an entry of its own, as spec 3.3 says: "bat (animal)" = עטלף and "bat (sports)" = מחבט,
  "more (than)" = יותר and "more (one more)" = עוד. A new one goes at the end of `words.txt` with a label, its part of the
  use into `rarer-meanings.txt`, and one everyday sentence into `tools/meanings-test.txt`; the older entry then needs a
  label too. "Stranger (person)" has one because "stranger" is also "strange" = מוזר יותר. Keep a label short: the voice
  reads it too, and a long one takes a line of its own in Drills, where it is half the size of the word (`.which`).
  Name in it what the meaning goes with, "to wear (glasses)": in the chat the code takes that entry when the sentence has
  this word (`goesWith`, `dictionary.js`).
- The first `accepted` spelling of a Hebrew entry is the one people use (בעיה, not בעייה; `everyday` in
  `tools/build-dictionary.py`), because the app gives that one to the AI. The others are right answers in Drills.
- A verb or an adjective may be said with the small word that follows it: "to talk to", "מוכן ל" (`links` in
  `packs/en-he/hearing.js`), but "to look for" is not "to look". A Hebrew past that looks like the present says "(עבר)".
- "Most" is two entries: "most (of)" = רוב and "most (the most)" = הכי. "Least" = הכי פחות. In the chat "more careful" and
  "the most expensive" are two words to tap, like "less expensive", but "heavier" is one (כבד יותר): the owner's decision.
- "I have" = יש לי, "he has" = יש לו and "I had" = היה לי are three entries of one verb, each with one person
  (`person`, the owner's decision, spec 3.3). They are made in `tools/build-dictionary.py` (`PERSON`), not like
  other verbs. In a sentence "has" is the entry "he has", but in "I have seen him" it only helps another verb and
  is no entry: `{-}` in `sentences.txt`, and `haveHelps` in `dictionary.js` for the chat. Noun + יש and every אין לו
  need the entry as a label: `לאחי יש{יֵשׁ לוֹ} כלב`.
- New words come in the order of real use. A phrase is counted as a whole (`phrase-counts.txt`, written by
  `tools/count-phrases.py`), and a rare meaning of a common word gets only its part (`rarer-meanings.txt`).
- Drills vary by themselves (`drills.js`): a sentence that was never asked comes first, the same one waits
  `SENTENCE_GAP` drills, and at most `MAX_WAITING` new words wait for their first test.
- The English voice misreads some words when they stand alone ("few", "ago"). `source/say-as.txt` has
  spellings it reads right; play a dictionary word with `spokenText` or `spokenWord`, never its text.
- Groq's free plan allows about 8,000 tokens (word pieces) per minute for each model. `recentMessages`
  (`tutor.js`) keeps a long conversation small, and when one model has reached its limit the next one
  answers (`services.js`).
- In Chat and Guide a tapped word shows the dictionary's translation (`wordsToTap`, `dictionary.js`), never one by the
  AI, except for a word that is not in the dictionary. What a chat sentence needs and the dictionary does not have (small
  grammar words, how "heavier" is said, words that are also names, like "Mark") is written by hand in
  `packs/en-he/chat.js`.
- The order of steps in Chat and Guide is the owner's design (spec 3.2), so keep it: the tutor's AI writes the message in
  English and in Hebrew; then the code sends the AI the words with several entries, and the AI picks one for each
  (`meanings.js`); only then the message appears, and a tap shows what is already there. No AI at the tap, and the
  code never looks for a word in the Hebrew sentence: two meanings of one word can be in the same sentence.
  Without an answer (or after `PATIENCE`, `talk.js`) a word shows the entry that fits best between the words around it, and
  "It can also mean: ...". `dictionary.test.mjs` checks, on all the stored sentences and on `tools/meanings-test.txt`,
  that the right entry is among the choices that the AI gets.
- The Hebrew sentence and the single words are not connected (the owner's decision). The sentence is translated freely,
  so "nice" may be נעים there while a tap shows נחמד. The picking step does not get the Hebrew sentence either: a small AI
  then followed its own mistakes in it. The instruction for the sentence (`translate`, `pack.js`) asks for exactly what
  the sentence says, because "what an Israeli would say" could bring slang.
- "How do I say it?" is the owner's design too (spec 5.9): one word that is an entry comes from the dictionary, with no AI
  (`nativeEntries`, `dictionary.js`), and when it has several meanings the learner taps one. The other English words of the
  same meaning are shown below it (`synonyms`): "much" alone is a poor answer for הרבה. The AI translates the rest. A single
  word is then saved only when the dictionary links the two (`linkedWords`): הולכים and "to go", but nothing for כפית. Do not
  answer a word from the `alsoRight` lists alone: they are for checking answers, and כפית is there as "forced". A sentence
  appears at once, and its words are saved when the AI has picked their entries (`howToSay`, `meanings.js`).
- The Hebrew translation is hidden until it is tapped (the owner's decision). Settings from before that change once
  (`v`, `shell.js`). In Drills a Hebrew question is always shown: it is the question, not a translation.
- In Chat and Guide with live corrections, the AI writes the learner's sentence without its mistakes in
  "fix" before it answers, and the app shows and says it ("We say: ..."; `checkFix`, `tutor.js`). Left to
  the AI alone, corrections were often forgotten. The AI also lists words the learner "did not know" too
  easily, so one is saved only when the learner asked about it or used another word in its place
  (`notKnown`, `dictionary.js`).
- Speech recognition stops by itself after a pause; `listen` (`services.js`) starts it again until the
  learner taps, as spec 5.5 asks.
- English voice: Phonon (`phonon-tts`, pinned to an exact version) running in the browser.
  Hebrew voice and speech recognition: the browser's own.
- Phonon's speaking rate (`duration_delta`) is fixed when the model loads, so changing speed
  reloads it (from the browser cache, about 1 second on a laptop). Measured on the 31m model:
  0.2 ≈ 0.89× speed, 0.3 ≈ 0.875×, larger values barely slow it further.

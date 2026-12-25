# Speaking App – Project Spec (v3)

A voice-first web app for training spoken language skills (speaking and listening). Version 3 puts what is decided first, followed by the plan, the tests still needed, and the open questions. Suggestions that are not decided are kept apart, in section 16.

## 1. Vision and principles

**What it is:** a voice-first language trainer. The user talks with an AI tutor and drills vocabulary and sentences out loud.

- **Speaking and listening.** The app trains the spoken language. Text on screen serves as subtitles and hints.
- **Comprehension and speaking are equally important (50/50).** The user understands spoken English as well as produces it.
- **A tutor, not a generic chatbot.** The tutor knows the learner, steers toward their weak spots, and uses educational techniques.
- **On-screen tools.** How do I say it, replay, translate, tap-to-flag.
- **Three modes, few choices.** The home screen has three modes: Chat, Guide and Drills. Inside a mode, the tutor (or the drill algorithm) decides what comes next, and the controls live inside the session.
- **AI only where it is needed.** The conversation modes use the AI model. Drills use no AI at all: they run in plain code on stored data (see section 7). Words are translated by our own dictionary, not by the AI. In Chat and Guide the AI translates whole sentences, picks the right entry of the dictionary for a word that has several meanings, and translates the few words that the dictionary does not have (section 3.2).

## 2. Languages and users

The **target language** is the language being learned. The **native language** is the learner's own.

1. **English for Hebrew speakers** (first build).
2. **Levantine spoken Arabic** for Hebrew or English speakers (second build, after a quality test).

**Users and scale:** about 3 users at first. The architecture allows switching providers later without rewriting the app.

**UI language:** English first. A later setting lets Hebrew speakers switch the interface itself to Hebrew (see Settings).

## 3. Technology

### 3.1 Voices and services

The app talks to generic services, and the provider behind each is a setting, so any of them can be replaced later.

| Service | Job | Current choice |
| --- | --- | --- |
| **Speak (English)** | text, voice, speed in; audio out | **Phonon** (by Gradium). It runs on the user's device in the browser, with no server, no API key and no per-use cost. The model is Phonon 31m under the Apache 2.0 license. It downloads once (about 65 MB) and is then cached. |
| **Speak (Hebrew)** | text in; audio out | **Browser text-to-speech.** Hebrew voice quality matters little: it only reads translations to native Hebrew speakers. |
| **Listen** | audio in; text out, streaming | **Browser speech recognition** in the demo. Final choice open (see Open questions). |
| **AI model** | conversation, translating whole sentences, picking the meaning of a word, analysis, content generation | Groq or Gemini in the demo. |

**Voice of the target language:** the most important one. For Hebrew speakers learning English, the English parts are read by a high-quality model, so the English voice is Phonon. Phonon's voice catalog (Apache 2.0) offers about 25 US and UK English voices to choose from.

**Voice of the native language:** less important. The learner speaks it fluently, so the browser's built-in voice is enough. The same applies to English-speaking learners of Levantine Arabic, whose English audio can come from the browser's voice.

**Speed:** the speed dial uses Phonon's speaking-rate setting (called duration\_delta). Tested in build step 1: it works, but it only slows speech to about 0.88x, so the slowest setting adds a little browser playback slowdown on top.

**Arabic voice and recognition:** to be decided after the quality test (see Risks). ElevenLabs is one candidate.

### 3.2 Architecture

- **Web app (PWA),** mobile-first. Installable to the home screen, which also helps iPhone keep stored data.
- **Small backend (serverless functions)** for anything that needs secret API keys (the AI model, and any paid speech service later). The demo keeps keys in the browser for testing; see Open questions for the real app.
- **Language packs.** Each language is a config bundle: language and dialect codes, voices, the word and sentence content for Drills, tutor prompts, Guide exercise types, and optional course content (for example the Arabic course PDF). Adding a language means adding a pack, not changing app code.
- **Structured model replies.** Every tutor reply comes back as data: the tutor's sentences, each in English and in Hebrew; the learner's sentence without its mistakes, also in both languages, when corrections are "as we go"; and the words the learner did not know. It says nothing about the words of its sentences. "Linking chat words to the dictionary", below, says where their translations come from.
- **Translating a sentence.** The AI that writes a sentence also translates it, in the same reply. It translates the sentence as a whole and not word by word, because Hebrew words change with the sentence (גדול, גדולה, גדולים). It is told to translate the sentence exactly as it is written, with the same meaning and the same tense, into correct Hebrew. The Hebrew sentence and the translations of the single words are not connected: "nice" may be נעים in the sentence, and a tap on it still shows the נחמד of our dictionary.
- **Linking chat words to the dictionary.** A word in the chat is translated by our own dictionary (section 3.3). The code looks up every word of a sentence, and finds its entry also when the word has another form there ("sounds" is "to sound"). Phrases found in the dictionary ("give up", "take care") are shown as one tappable unit, also when they are split ("turn the light on" is "to turn on"). When a word has several entries, such as "bat (animal)" and "bat (sports)", the AI picks the right one before the learner sees the message:
    1. The tutor's reply arrives, in English and in Hebrew.
    2. The code sends the AI the words that have several meanings, each with all its entries, together with the English message and what the learner said before it. The AI picks one entry for each word. It never gets the whole dictionary, and a word with one meaning is not asked about. A word that is not in the dictionary is sent too, and the AI translates it.
    3. Only then the message appears and the tutor speaks. Every word already points at its entry, and a tap only shows it. The AI is not asked at the tap, and the code never looks for a word in the Hebrew sentence, because two meanings of a word may be in the same sentence.

  A message with nothing to pick is shown at once. When the AI does not answer within 6 seconds, the message is shown all the same. A word with several meanings then shows the entry that fits best, and the other possible meanings below it. The code decides what fits best by the words around it, by the words in the brackets ("I wear glasses" is "to wear (glasses)") and by how common each meaning is. Only dictionary entries are saved to My words, so a word that the AI translated is shown in the chat and is not saved.
- **Streaming by sentence.** Phonon streams audio as it generates, sentence by sentence, so the first sentence plays while the rest is prepared.
- **Localized UI.** All interface text lives in a string table per UI language, with right-to-left layout support for Hebrew.

### 3.3 Drill content (stored data)

Drills run only on stored data. No AI model is used in them: not to supply words, not to check answers, and not to choose the next exercise.

- **Source:** English Wiktionary, downloaded as ready-made files from kaikki.org (license CC BY-SA 4.0). It is written by people, and nearly all of its Hebrew entries already have nikkud. Its entries are copied and sorted into the structure below. The app is a personal project that will not be sold; the sources are credited in the app, and the dictionary files we build are shared under the same license. The research is in `docs/dictionary-sources.md`.
- **Two dictionaries:** English to Hebrew and Hebrew to English.
- **Unique entries:** every entry is distinct. When one spelling has several meanings that sound the same, each meaning is its own entry with a label in brackets: "bat (animal)" and "bat (sports)"; קֶרֶן (אוֹר), קֶרֶן (בַּעַל חַיִּים) and קֶרֶן (כְּסָפִים). The same applies when one word covers two words in the other language: "know (a fact)" points at יָדַע and "know (a person)" points at הִכִּיר. Every common meaning of a word is included; a rare one, such as the verb in "to bat an eye", is not. Words spelled differently, such as "bare" and "bear", need no label. Labels are written in brackets in the entry's own language, so a label never gives away the translation: English entries get English labels, such as "bat (sports)" or "read (past tense)", and Hebrew entries get Hebrew labels, such as קֶרֶן (אוֹר). When one Hebrew spelling has entries with different parts of speech, the label is the part of speech in Hebrew: מֵת (עבר) = "died" and מֵת (תואר) = "dead". The same text is shown on screen and sent to Phonon as is, and Phonon reads the brackets naturally (tested: "bat (sports)" is read as "bat, sports").
- **Nikkud:** every Hebrew entry is written with nikkud. Nikkud separates words with the same letters but a different pronunciation: אֵלָה (goddess), אַלָּה (bat, as in sports) and אֵלֶּה (these). Nikkud is shown to the learner, and it may also help the browser voice read Hebrew correctly.
- **Groups:** each entry belongs to exactly one group. A group is an object in the dictionary that holds a set of synonyms, one word or more, such as {"big", "large"} or {"עֲטַלֵּף"}. Every group points at exactly one group in the other language, in both directions, so both dictionaries have the same number of groups. Paired groups share one ID, so the English group and its Hebrew partner have the same ID. (In this spec, notation such as 201\[0\] is illustrative only: 201 is an arbitrary ID, the words are arbitrary examples, and the brackets are shorthand for "word 0 of group 201". How groups, IDs and words are actually stored is an implementation choice.) For example: "bat (animal)" points at עֲטַלֵּף only; "bat (sports)" points at מַחְבֵּט; אֵלָה points at "goddess"; and {"אֵלֶּה"} points at {"these", "those"}, which points back at it. In Drills, the algorithm picks a group, then picks one word from it for the prompt. The answer is correct if it matches any word in the group that the prompt's group points at. Progress is tracked per word inside its group. For example, if group 201 is {"big", "large"}, the learner may know 201\[0\] ("big") but not 201\[1\] ("large"), so 201\[1\] can come up as a weak word while 201\[0\] comes up as a known one. When the algorithm picks a new item, any group and any word in it can come up.
- **Dictionary forms:** each entry is in its basic dictionary form. Nouns are singular and carry no attached particles: in Hebrew, no ו (and), ה (the), prepositions such as ב, ל, מ and כ, ש (that), plural endings or the dual ending (as in עֵינַיִם).
- **Phrases:** a phrase with a meaning of its own, more than its words, is an entry of its own, following the same rules as single words, including verbs and labels: "give up", "take care", "look up (search)" and "look up to". A phrase whose meaning is just its words, such as "last year" or "look up" (look upward), is not: its words are separate entries.
- **Verbs:** two entries per verb, tested separately: the past form (Hebrew masculine past, הָלַךְ; English simple past, "went") and the infinitive (Hebrew לָלֶכֶת; English "to go"). Each translates only to its matching form: הָלַךְ is "went", and לָלֶכֶת is "to go" ("go" is also accepted). Saying "go" or "to go" for הָלַךְ is wrong, and knowing one form does not count for the other: a past entry accepts only past forms, and an infinitive accepts only the infinitive. "To go back" is לַחֲזֹר, not חוֹזֵר, and לָרוּץ is "to run" or "run", not "running". The other everyday forms are not entries and are not accepted as answers: English "runs" and "running", and the Hebrew present (רָץ, רָצָה, רָצִים, רָצוֹת), future (אָרוּץ) and command (רוּץ). When they appear in a sentence or in the chat they point at the infinitive: tapping "will run" or אָרוּץ shows the infinitive and all its translations. A verb with no Hebrew infinitive has only its past entry: "deserved" = הִגִּיעַ לוֹ, which also accepts הִגִּיעַ לִי, לָהּ, לָנוּ, לָהֶם and so on. One exception: "to have", which is not a verb in Hebrew, has three entries, each shown with one person: "I have" = יֵשׁ לִי (it stands for I, you, we and they), "he has" = יֵשׁ לוֹ (for he, she and it) and "I had" = הָיָה לִי (for everyone). Only the person shown is right on its card; the others are practiced in sentences. "He has" is the only he/she form with an entry of its own, because "has" is irregular and very common; "goes" and "wants" stay under "to go" and "to want".
- **"More" and "most":** "heavier" and "heaviest" are not entries. They belong to "heavy". In the chat each one is a single word to tap: the code builds כָּבֵד יוֹתֵר and הֲכִי כָּבֵד from the entry, and "heavy" is what is saved. In "more careful", "the most expensive" and "less expensive", each word is tapped and translated by itself. Forms that nobody can guess from the adjective are entries: "better", "best", "worse" and "worst". So are the small words themselves: "more (than)" = יוֹתֵר, "more (one more)" = עוֹד, "most (the most)" = הֲכִי, "most (of)" = רֹב, "less" = פָּחוֹת and "least" = הֲכִי פָּחוֹת.
- **Accepted forms:** an entry also lists the inflected forms accepted in answers. A Hebrew past verb accepts every person and gender (הָלַךְ, הָלְכָה, הָלַכְתִּי, הָלַכְתָּ, הָלְכוּ, and so on). A Hebrew adjective accepts every gender and number (נֶחְמָד, נֶחְמָדָה, נֶחְמָדִים, נֶחְמָדוֹת); the forms come from the dictionary source, or are written by hand when it has none, never guessed by a rule. Hebrew answers are accepted in the everyday full spelling as well (לאכול for לֶאֱכֹל, דיבר for דִּבֵּר, תיאטרון), and a group may hold Hebrew synonyms too (angry = כּוֹעֵס or עַצְבָּנִי).
- **Frequency:** every entry has a frequency rank. New words are introduced from the most common down, with an occasional less common word mixed in. Ranks come from word counts in film and TV subtitles (Hermit Dave's OpenSubtitles lists, for Hebrew and for English; wordfreq is the alternative for English). A word's count is the total of all its forms, for example בַּיִת counts בית, הבית, בבית and so on.
- **Missing nikkud:** where the source has no nikkud, it is added with Dicta's free nikkud model (DictaBERT-menaked) and checked by a person.
- **Word answers:** checked by code, with no AI, against the accepted forms of every word in the target group. The answer is normalized first: lowercase, punctuation removed, and nikkud removed, because speech recognition returns Hebrew without nikkud.
- **Sentences:** English sentences and Hebrew sentences are generated in advance in chunks and stored as text. Each one is stored with its right answers: the usual ways to say it in the other language, written ahead of time as one short pattern (`docs/drills-data-format.md`). Sentence answers are checked in code against them (section 6.2).
- **Sentence tags:** each sentence is tagged with the words it contains, each linked to its exact entry (with its label or nikkud). The tags power tap-to-flag, crediting each word when a sentence is answered correctly, choosing sentences that fit the learner's profile, and rating difficulty.
- **Sentence difficulty:** each sentence is rated by the frequency of its words and by its structure (tense, length, clauses).
- **Audio:** generated on the device when needed. Phonon reads English and the browser voice reads Hebrew, so no audio files are stored. Words spelled alike but pronounced differently, such as "read (past tense)", get an optional "say as" field ("red"). Only the entries that need it have the field: before speaking, the app uses the "say as" text if the entry has one, and the word itself otherwise. Sentences need nothing extra, because Phonon picks the right pronunciation from context (tested: "Yesterday I read a book" is read correctly).
- **Size:** the dictionaries are text, so they are expected to stay small even with all the accepted forms (a rough estimate is a few MB to a few dozen MB; to be confirmed with real data).

## 4. Screens

The home screen has three modes and a Settings button.

1. **Chat:** free conversation with the tutor (section 5).
2. **Guide:** a teacher-style conversation built around exercises (section 5).
3. **Drills:** spoken translation drills for words and sentences, in both directions, including the list of flagged words and weak spots (section 6).
4. **Settings** (section 9).

## 5. Conversation modes: Chat and Guide

### 5.1 Modes

Chat and Guide share one screen and the same tools (subtitles, replay, translate, How do I say it, tap-to-flag, speed). In both, the tutor and the user speak English. Hebrew is heard only when the user taps the play button next to a Hebrew translation, and the user speaks Hebrew only when pressing "How do I say it?".

- **Chat:** free talk. The user speaks and their words appear as a text message. The tutor answers, and each of its sentences appears as a message, shown or hidden according to the subtitle settings, with a play button next to the English and the Hebrew sentence. Corrections follow the corrections setting.
- **Guide:** like Chat, but built for focused practice. It gets more specific instructions and talks like a teacher: it focuses on subjects and runs exercises. The exercise types are defined in advance (for example opinion questions, comprehension questions after a short story or information, answering questions, describing or explaining something, role-play), and the model moves freely between them while keeping a conversation going. Its screen looks somewhat different from Chat so the two are easy to tell apart. Guide is built after Chat.

### 5.2 Layout

A chat-style view: a scrolling conversation. The user's words appear as text messages, and the tutor's sentences appear as messages with their play buttons.

### 5.3 Starting a session

One button starts a session in the chosen mode. The tutor reads the learner profile and decides how to run it. In Chat: natural conversation, steering toward weak spots, occasionally asking for opinions or checking understanding. In Guide: it picks a subject and an exercise type from the predefined list, favoring weak spots, all while maintaining a continuous conversation.

### 5.4 Talking modes (setting)

- **Tap to talk (default):** tap to start, tap to finish.
- **Hands-free:** the app detects when the user stops speaking. Best with headphones, since it can pick up the tutor's own voice. Will not be in the first build.

### 5.5 While the user speaks

Their words are transcribed live on screen. The tutor handles transcription errors: it sees through obvious ones (for example "sheep" for "ship"), and when a mistake is plausible and relevant it asks "Did you mean...?" in the conversation. The transcription will not stop until the user taps to finish talking, to avoid the tutor from taking over while the user is struggling.

### 5.6 While the tutor speaks

Each sentence shows:

- the English subtitle with a replay button,
- the Hebrew translation with a play button (read with the browser's Hebrew voice),
- slower and repeat controls.

**Subtitles are a setting, per language.** One setting is for the target language (English) and one for the native language (Hebrew). Each is Show or Hide. A hidden line can be revealed by tapping it, and the replay and play buttons stay available either way. By default, English is shown, and the Hebrew translation is hidden until it is tapped.

The English and its translation appear together, once every word has its meaning (section 3.2). Until then three dots show that the tutor is thinking. If a translation is missing, the app says so, and a tap on that line asks for it.

### 5.7 Speed control

A speed dial in the Chat and Guide screens and in Settings changes how fast the tutor speaks English, using Phonon's speaking-rate setting. Speed is separate from difficulty: the tutor adapts vocabulary and sentence length to what the learner knows (from the profile), and a slower voice does not make a complex sentence easier.

### 5.8 Tap-to-flag

Tapping a word in the English subtitles:

1. Asks the user "Show translation?".
2. If the user agrees, shows its translation and a pronunciation button, and flags it for practice if it is a dictionary entry (section 3.2). When the entry is another form of the word, it is shown too: "heavier" shows כָּבֵד יוֹתֵר, and below it "heavy" = כָּבֵד.

| The word | Where its translation comes from | Flagged for practice |
| --- | --- | --- |
| In the dictionary ("dog", "gave up", "heavier") | The dictionary | Yes |
| In the dictionary with several meanings ("bat") | The dictionary: the entry that the AI picked before the message appeared | Yes |
| A small grammar word ("the", "in") | A short list written by hand | No |
| Not in the dictionary | The AI, before the message appeared, and the app says so | No |

Names, such as "Sarah", cannot be tapped. The code knows a name by its capital letter. At the start of a sentence every word has one, so there a name it does not know can be tapped, like any word that is not in the dictionary.

### 5.9 "How do I say it?"

1. The user taps the button. The conversation pauses.
2. The user says it in Hebrew: one word, or a whole sentence. **Their Hebrew words appear live on screen while they speak.**
3. The app shows the English with a play button, says it, and flags its words automatically as "can't say yet":

| The user said | Where the English comes from | Flagged as "can't say yet" |
| --- | --- | --- |
| A word in the dictionary (עטלף), or a phrase that is an entry (כאב ראש) | The dictionary, with no AI | The word |
| A Hebrew word with several meanings (ספר) | The dictionary. The app shows every meaning with its English, and the user taps the one they mean | Only the meaning that was tapped |
| A word that the dictionary has only in another form (הולכים), or as another word for an entry (אוטו) | The AI ("going", "car") | The word of the dictionary ("to go (somewhere)", "car") |
| A word that is not in the dictionary (כפית) | The AI, and the app says so | Nothing |
| A sentence | The AI | All its words, except small grammar words such as "I" and "the" |

4. When the dictionary has several English words for the same meaning, the most common one is said and flagged, and the others are shown below it: הרבה is "much", and also "a lot", "many", "plenty" and "lots of".
5. A sentence works like the chat (section 3.2). The code finds its words in the English sentence, and when a word has several entries, the AI picks the one that is meant. It gets what the user said in Hebrew, too. The sentence does not wait for this: it appears and is spoken at once, and the list of saved words comes a moment later. When the AI does not answer, only the words that are certain are flagged. The sentence itself is not saved.
6. The user returns to the conversation.

Speech recognition writes Hebrew without nikkud, so ספר can be "told", "book", "counted" or "hairdresser". A form of another word is one of the meanings only when that word is the more common one: טובה shows "good" and "favor", but רכבת shows only "train" and not "rode".

### 5.10 Corrections (setting)

Correct as we go, at the end of the session, or off. The tutor can also suggest better wording. Correct as we go is set to be the default.

### 5.11 Tutor behavior

The tutor, in both Chat and Guide mode, behaves like a tutor, not a regular chatbot. Its instructions come from the language pack and the learner profile and cover:

- speaking English, with vocabulary and sentence length matched to what the learner knows (short common words for new learners, longer sentences and idioms as they progress);
- short replies that end with a question or prompt;
- steering toward the learner's weak words and weak spots;
- using the correct form naturally when the learner makes a grammar mistake, and honoring the corrections setting;
- reading through transcription errors and asking "Did you mean...?" when needed;
- occasionally checking understanding or asking for opinions;
- marking words it noticed the learner struggled with, so they can be flagged.

### 5.12 Help for struggling learners

The tutor speaks English. Learners who need help get it from the Hebrew translation under each sentence (shown or hidden by the subtitle settings), the "How do I say it?" button, and tap-to-flag hints. The tutor simplifies its English when the profile and the conversation show the learner is struggling, and stays in English while doing so.

### 5.13 End of session

A short summary of new words and things to work on. The transcript is then discarded, and only the learner profile is updated.

## 6. Drills

Drills is a full spoken vocabulary course, not only a repair tool. It always teaches new words and always reviews old ones. It also holds the My Words list of flagged words and weak spots, with their scores. All exercises are spoken. Prompts are played as audio (English by Phonon, Hebrew by the browser voice). An English prompt is shown or hidden according to its subtitle setting. A Hebrew prompt is always shown, because there it is the question and not a translation.

### 6.1 Exercise types

1. Hear an English word, say it in Hebrew (comprehension).
2. Hear a Hebrew word, say it in English (speaking).
3. Hear an English sentence, say it in Hebrew (comprehension).
4. Hear a Hebrew sentence, say it in English (speaking).

Comprehension and speaking are weighted equally. Optional selector: Mixed (default), Words only, Sentences only, Comprehension only, Speaking only.

### 6.2 Checking answers

- **Words:** the answer is matched by code against the stored list of accepted translations. No AI is used. The answer must be in the form that was asked for: for "to go back", חוֹזֵר gets "Right word, wrong form" and a hint to say the infinitive. "A" and "an" make no difference ("a book" is accepted for סֵפֶר), but "the" and ה do: "the book" is not accepted for סֵפֶר, and הַסֵּפֶר is not accepted for "book".
- **Sentences:** the answer is matched by code against the sentence's stored right answers (section 3.3). Grammar counts, not only meaning: "my son baby" and "I always forgetting his name" are wrong, and so is "זה בית שלי" for "This is my house" (right: "זה הבית שלי"). An answer in the learner's own language is there to show understanding, so everyday spoken Hebrew is right.
- **An answer that is not one of the stored ones:** no AI is asked. The code compares it with the nearest stored answer. When the difference is a mistake it knows, such as a missing "is", a wrong tense, a wrong "the" or a missing word, the answer is not right. When other words were used, it may be one more right way to say the sentence, so the app does not call it wrong: it says "That is not the answer I have", and the learner decides (section 6.7).

### 6.3 Choosing the next drill

The next drill is chosen by an algorithm in code, with no AI. It first picks the exercise type: word or sentence, and the language direction (random or repetitive, see Open questions). It then picks the item using the weights in 6.4 and spaced repetition.

### 6.4 Item selection

Every session (about 10 items) mixes three sources. The percentages are starting values that can be tuned.

- **New words (about 40%):** taken in order of frequency from the language pack's dictionary, most common first, with an occasional less common word mixed in. A new word is only introduced, not tested: the user hears it, sees the translation, repeats it and taps "Next", which marks it as learned. Its first test comes at least 3 drills later.
- **Weak words (about 40%):** words missed in Drills, plus words flagged or caught in Chat and Guide. They appear more often until the user gets them right.
- **Known words (about 20%):** spaced-repetition reviews of words the user already got right.

### 6.5 Progression

After its intro (section 6.4), a new word is first tested alone. Once the user gets it right, it appears inside stored sentences whose other words the learner already knows (found through the sentence tags). Success in a sentence counts for each word inside it. A word answered correctly every time appears less and less often, but still gets a rare check occasionally instead of being retired.

### 6.6 Rules

- **Push-to-talk:** recording starts only when the user presses a button.
- **Before recording:** the user can tap any word in the sentence, Hebrew or English, to see its meaning, hear it, and flag it. A word the user needed a hint for counts as not fully known, even if the sentence is then said correctly.

### 6.7 Feedback

- **Right:** green mark.
- **Not right:** the app only says so, without the answer, because speech recognition may have misheard. The user can try again as often as they want, or tap "Show the answer". An answer that is right on a later try counts as right.
- **Show the answer:** the right version is shown and played, with what there is to practice: the words that were wrong or missing, and the kind of grammar mistake. "Next" then adds them to the profile. "I said it right" is for an answer that was misheard, or for another right way to say it, and counts it as right.
- **What is saved after a wrong sentence:** the words that were wrong or missing, and the kind of grammar mistake (section 8). A word is never flagged because of a mistake in the grammar.
- **Skip:** for when something is in the way, such as no sound or no microphone. It moves on and saves nothing.

## 7. Where the AI model is used

| Where | AI model? |
| --- | --- |
| Chat and Guide conversation | Yes |
| Chat and Guide: translating the tutor's sentences | Yes, in the same reply (section 3.2) |
| Chat and Guide: which entry is meant, when a word has several | Yes, before the message appears (section 3.2) |
| Chat and Guide: tapping a word | No (the translation is there already). A word that is not in the dictionary was translated by the AI before the message appeared |
| "How do I say it?": a word that is in the dictionary | No (dictionary lookup in code) |
| "How do I say it?": a sentence, or a word that is not in the dictionary | Yes |
| "How do I say it?": which entry is meant, when a word of the sentence has several | Yes, after the sentence is shown (section 5.9) |
| Session summary and weak-spot notes | Yes, once at the end of a session |
| Drills: playing words and sentences | No (Phonon and the browser voice) |
| Drills: checking word answers | No (dictionary lookup in code) |
| Drills: checking sentence answers | No (compared in code with the stored right answers, section 6.2) |
| Drills: choosing the next exercise and item | No (algorithm in code) |
| Drills: supplying sentences and their right answers | Generated ahead of time in chunks, then stored |

## 8. Learner profile and progress

Only learning progress is stored, on the device. The conversation transcript is discarded at the end of each session.

- **Flagged words:** word, language, meaning, example sentence, source (tapped, how-do-I-say-it, model-detected, missed in Drills), two scores ("understands" and "can say"), and when it is next due for review.
- **Weak spots:** notes the model writes after each session, such as a grammar pattern, a missing word, or a topic to avoid. Each note records whether the problem was understanding or speaking. The kinds of grammar mistakes made in Drills sentences, such as a missing "is" or a wrong tense, are kept here too. My words shows them under "Grammar to work on", the tutor in Chat and Guide works on them, and each one goes away after a few right sentences in a row that use the same grammar.
- **Settings.**
- **Later, optional:** preferences and hobbies for more personal conversations.

**Storage:** IndexedDB on the device, with no accounts. (The demo used localStorage; the real app moves to IndexedDB.) Every item gets an ID and a last-modified time so cloud sync can be added later. A backup export and import button is included, because browser data can be cleared.

**Spaced repetition:** tracked per word and per direction (understanding vs. speaking), never per sentence. Words the user knows appear less often, and difficult words come back sooner. Time is counted in drills answered, not in days: a word answered right waits 3, then 10, 30, 100, 300 and 1,000 drills before it comes back; a missed word comes back at once. A word not practiced for a while does not come back sooner because of the days that passed.

**Scope of feedback:** the tutor works from the speech-to-text transcript, so it judges vocabulary and grammar well. Pronunciation judgments are limited.

## 9. Settings

- Target language and native language.
- Subtitles: one setting for the target language (English) and one for the native language (Hebrew), each Show or Hide. A hidden line can be revealed by tapping it. By default, English is shown and Hebrew is hidden.
- Corrections: as we go (default), end of session, off.
- Talking mode: tap to talk (hands-free is added after the first build).
- Tutor speed and voice (the voice is chosen from Phonon's English voices; lower priority).
- **UI language** (later): English or Hebrew. Switching to Hebrew flips the interface to right-to-left and translates all labels and buttons. It changes only the interface; the learning content is unaffected.
- Backup export and import.

## 10. Demo v2 status

Demo v2 is a single-page prototype of the conversation (Chat) screen. It proved the core loop and is a good first step.

**Works:**

- Tap to talk with live transcription of the user's English.
- Structured tutor replies with English, Hebrew and word breakdown.
- English audio through Phonon.
- Independent English and Hebrew subtitle toggles.
- Tap-to-flag with a My Words list.
- "How do I say it?" produces the English phrase and saves it.
- Chat-style layout.
- **Build step 1 (done):** the Hebrew play button uses the browser's Hebrew voice; the speed dial uses Phonon's speaking rate (Normal, Easy, Slow), with browser playback speed for the part Phonon can't reach and as a fallback; "How do I say it?" shows the user's Hebrew live while they speak.

**To fix or build:**

- **Tutor behavior:** add tutor instructions, the learner profile, weak-spot steering and the corrections setting.
- **Progress:** save scores, spaced repetition, the session summary and weak-spot notes (the demo saves a simple word list).
- **Controls:** hands-free mode, slower and repeat buttons, topic cards, backup.
- **Keys and language:** move API keys to the backend and add the Hebrew UI.

## 11. Build order

1. **Fix the demo basics:** the Hebrew play button, a working speed dial (first test Phonon's speaking-rate setting), and live Hebrew text in "How do I say it?".
2. **Backend and real tutor:** the services behind generic interfaces, plus a proper tutor prompt and a basic English language pack.
3. **Chat mode** completed: transcription, subtitles, replay and slower controls, corrections setting.
4. **Profile storage on the device (IndexedDB):** tap-to-flag and "How do I say it?" saved with scores.
5. **Session summary** and weak-spot detection.
6. **Drills content:** choose a free dictionary source, build the two dictionaries in the structure of section 3.3 (dictionary forms, meaning groups, frequency ranks), and generate and tag the first chunk of sentences.
7. **Drills mode:** the next-drill algorithm, the four exercise types, answer checking and spaced repetition.
8. **Settings, backup export and import, PWA install,** and the string table for a Hebrew UI.
9. **Levantine Arabic quality test,** then the Arabic language pack (using the course PDF).
10. **Guide mode:** teacher-style exercises from a predefined list (opinion questions, comprehension questions, answering questions, and so on).

## 12. Risks and early tests

1. **Phonon speed control.** Tested in build step 1: the 31m model supports duration\_delta (positive is slower, 0 is normal). The value is fixed when the model loads, so changing speed reloads the model from the browser cache (about 1 second on a laptop). Measured: 0.2 gives about 0.89x speed and 0.3 about 0.875x; larger values barely slow it further, and Phonon's docs warn they are less reliable. The slowest setting therefore adds browser playback slowdown on top. Still to check: how natural it sounds, and the reload time, on the target phones.
2. **Phonon on phones.** The first load downloads about 65 MB. iPhone browsers use a Phonon build without Relaxed SIMD, which can be slower. Test speed and waiting time on the target phones.
3. **Phonon is new.** Pin exact versions of the package and the model. The demo loads them from public hosts (a code CDN and Hugging Face); the real app can serve the files itself.
4. **Speech recognition for accented English.** Test with a Hebrew speaker's English. When it mishears, a right answer is called wrong, so the learner can always say it again or tap "I said it right" (section 6.7).
5. **Matching Hebrew and English answers by code.** Speech recognition may return a form that is not in the stored list, for example with an article ("the book") or a different spelling. Answers are normalized in code first. When there is still no match, the answer is not right, no AI is asked, and the learner can try again (sections 6.2 and 6.7).
6. **Dictionary content.** The dictionary and frequency sources are chosen (section 3.3). Still to do: the build step must form the synonym groups, add labels and fill missing nikkud, and the most common few thousand words need a human check.
7. **Levantine Arabic quality.** Check whether voices sound natural in a Levantine dialect and whether recognition handles a learner's speech. Test before starting the Arabic pack, and decide which voice and recognition services to use.
8. **Mixed text direction.** Hebrew and Arabic (right-to-left) and English (left-to-right) share one screen, and a Hebrew UI adds more mixing, so layout needs care.
9. **Arabic word flagging.** The code finds the words of a sentence in the dictionary by itself (section 3.2). In Arabic, prefixes and suffixes attach to words, so the code must know how to take them off.
10. **iPhone storage.** Safari can clear site data after about a week of non-use unless the app is installed as a PWA.
11. **Browser speech support.** Browser recognition works well in Chrome and Edge but not everywhere, which matters for iPhone users. Also test whether the browser's Hebrew voice reads text with nikkud more accurately, and whether Phonon reads respellings such as "red" naturally (context inside sentences already works).
12. **What the AI may get wrong in the chat.** The code cannot check the Hebrew sentence, or whether the AI picked the right meaning of a word. Tested with one of the smaller AI models that the app can use, on 36 sentences chosen because they are hard: it picked the right meaning in 33, and without the AI the code is right in 18. The Hebrew sentences of this small model had mistakes, such as "קשת חול" for "sandcastle". Still to check: the bigger models, which the app prefers.

## 13. Open questions

- Which speech recognition to use in the real app, for English and for Hebrew: browser recognition, ElevenLabs Scribe, Whisper or another.
- How the algorithm picks a new group and a word inside it: randomly or in some order.
- Fallback for any word a respelling can't fix: recording those few words once and storing them.
- How the exercise type and direction are chosen: random or repetitive.
- How many sentences to generate, the chunk size, and who triggers a new chunk: the owner by command, the model when the bank runs low, or both.
- Whether API keys stay in the browser for a 3-person app or move to the backend right away.
- The default hands-free sensitivity, for when it is added.
- Topic cards: whether to suggest 2 to 3 cards plus "surprise me" at the start of a session, how many, and where they come from.
- The exact list of Guide exercise types (opinion questions, comprehension questions, answering questions, describing or explaining, role-play, and others).
- Whether to offer a focus view (two lines at the bottom showing only the sentence being spoken, with no history) as an alternative to the chat view.
- Which voice and recognition services to use for Arabic.
- Whether to add more conversation modes later, beyond Chat and Guide.
- Whether to give a small hint after a sentence's translation is revealed, such as "Tap the word you didn't know". Today, revealing a translation flags no words, and a tap on a word does.

## 14. Decisions log

- Only the learner profile is saved; the conversation is discarded at the end of a session.
- Storage is on the device with no accounts, structured for future sync.
- The app trains speaking and listening, weighted 50/50.
- The home screen has three modes: Chat, Guide and Drills. The controls (How do I say it, replay, translate, tap-to-flag) live inside the session.
- In Chat and Guide, the tutor and the user speak English. Hebrew appears through the translation buttons and "How do I say it?".
- Guide uses predefined exercise types that the model navigates freely during a conversation. Guide is built after Chat.
- Drills is one mode with mixed exercises and push-to-talk. It is a full vocabulary course that always introduces new words; weak words from Drills, Chat and Guide get extra weight, and known words return less often.
- Drills run on stored data: two word dictionaries with all accepted translations, and sentences stored with their right answers. All answers are checked in code. Drills use no AI.
- The next drill is chosen by an algorithm in code, not by the AI.
- In Drills, grammar counts, not only meaning.
- In Drills, an answer must be in the form that was asked for: "to go back" is only לַחֲזֹר, and "the book" is not accepted for סֵפֶר.
- In Drills, a new word is learned without a test first, and a wrong answer can be tried again before the right one is shown.
- AI usage is kept to the conversation modes and to generating content ahead of time.
- Spaced repetition applies to flagged words and is mixed with new words.
- The tutor handles transcription errors, so the user does not edit transcripts.
- Subtitles are a Show or Hide setting for the target language and for the native language.
- English voice: Phonon 31m, which runs free on the device. No audio files are stored.
- Hebrew voice: the browser's text-to-speech; low quality is acceptable.
- The Chat and Guide screens use a chat-style view.
- The Hebrew UI language is a planned setting, after the first build.
- Arabic voice and recognition providers are decided after the quality test.

* Tap to talk is the default; hands-free is added after the first build. Transcription continues until the user taps to finish.
* Corrections default to "as we go".
* Dictionary words are stored in their basic dictionary form. Verbs have two entries, past and infinitive, tested separately.
* Every dictionary entry is unique: same-sounding homonyms get labels in brackets, Hebrew entries carry nikkud, and each entry belongs to one group of synonyms that points at exactly one group in the other language. Hebrew past verbs accept every person and gender, and adjectives every gender and number.
* Every word has a frequency rank, and new words come in order of frequency.
* Sentences are tagged with their words and rated for difficulty.
* Dictionary source: English Wiktionary (via kaikki.org). Frequency ranks: OpenSubtitles word counts. Missing nikkud: Dicta's nikkud model, checked by a person. The app is personal and not for sale; sources are credited in the app.

- Labels are in brackets, in the entry's own language: "bat (sports)", קֶרֶן (אוֹר), מֵת (עבר); the same text is shown on screen and sent to the voice.
- Nikkud is shown to the learner.
- Words spelled alike but pronounced differently get an optional "say as" field, only where needed; recording them is only a fallback. Groups are objects holding one or more words. The algorithm picks a group, then one word from it, and an answer matching any word in the target group is correct. Progress is tracked per word inside its group.
- In Chat and Guide, words are translated by our dictionary. When a word has several meanings, the AI picks the entry before the message appears. Nothing is asked at the tap, and the code does not look for words in the Hebrew sentence. The AI translates a single word only when the dictionary does not have it.
- The AI translates each sentence freely, together with the English: exactly what the sentence says, and not with the dictionary's words.
- "How do I say it?": one word comes from our dictionary, with no AI. When it has several meanings, all of them are shown, and only the one that is tapped is flagged. A sentence works like the chat: the AI translates it and picks the meanings, and all its words are flagged, except small grammar words. A word that is not in the dictionary is translated by the AI and not flagged.
- English subtitles are shown by default, and the Hebrew translation is hidden until it is tapped.
- Every common meaning of a word is an entry of its own.
- In the chat, "heavier" is one word to tap, and "more careful" is two. "Most (of)" and "most (the most)" are two entries, and "least" is one of its own.

## 15. Changelog

- **v1:** original spec from the planning chat.
- **v2:** reorganized into one structure; added technology table, tutor behavior, Settings section, demo status, and build step 1; replaced the ElevenLabs default with Phonon and browser voices; added the live Hebrew text in "How do I say it?", the speed dial requirement, and the Hebrew UI option.
- **v3:** defined the three modes (Chat, Guide, Drills) and renamed Practice to Drills; replaced levels with a Show or Hide subtitle setting per language; Drills now run on stored word dictionaries and sentences with a code-based next-drill algorithm, using the AI only to check sentence answers; verified Phonon 31m is free on-device and openly licensed, so stored audio was dropped; reorganized so decided items come first and uncertain items sit in Risks and Open questions.

* **v3.1:** added dictionary forms and the verb rule, meaning groups, frequency ranks, and sentence tags and difficulty to the Drill content; set hands-free after the first build and corrections to "as we go" by default; updated build step 6, risks and open questions.

- **v3.2:** made every dictionary entry unique (labels for same-sounding homonyms, nikkud on all Hebrew entries), one group of synonyms per entry pointing at exactly one group in the other language, and accepted inflected forms for Hebrew past verbs and adjectives.

* **v3.3:** split entries when one word covers two words in the other language ("know"); labels shown and spoken; nikkud shown to the learner; respellings for words spelled alike but pronounced differently.

- **v3.4:** labels stay in English and in brackets, sent to Phonon as written; optional "say as" field only on entries that need it; sentences rely on Phonon's context (tested); one word per prompt from multi-word groups.

* **v3.5:** labels written in brackets and sent to Phonon as written; groups described as objects holding one or more words; progress tracked per word inside its group (for example 201\[0\] and 201\[1\]).

* **v3.6:** build step 1 done; recorded the Phonon speed test results (Technology, Demo status, Risks).

- **v3.6:** chose the dictionary source (English Wiktionary via kaikki.org), the frequency source (OpenSubtitles word counts) and the tool for missing nikkud (Dicta's model); recorded that the app is a personal, non-commercial project.

* **v3.7:** phrases whose meaning is more than their words ("give up") are dictionary entries; other verb forms ("runs", "running") count as the infinitive; chat words carry their dictionary form and the app links them to dictionary entries in code (Architecture).

- **v3.8:** only dictionary entries are saved to My words; the AI is asked which entry is meant only when code cannot tell and the learner taps the word; dictionary phrases are shown as one unit; "How do I say it?" saves the dictionary words inside the phrase; phrase examples "take care", "look up (search)", "look up to".

* **v3.9:** spaced repetition counted in drills, not days; verb answers: the infinitive accepts the present tense, future and command forms only point at the infinitive when tapped; past-only verbs ("deserved" = הִגִּיעַ לוֹ); adjective forms never guessed; everyday full spelling accepted; Hebrew synonyms in a group.

- **v3.10:** labels are written in the entry's own language (Hebrew labels for Hebrew entries), so a label never gives away the translation; Hebrew entries that differ by part of speech are labeled with it in Hebrew (מֵת (עבר), מֵת (תואר)).

* **v3.11:** Drills: each sentence is stored with its right answers and checked in code first, and the AI is asked only about an answer the code cannot settle; grammar counts, not only meaning, and grammar mistakes are saved as weak spots; a new word is learned with "Next", without a test first; a wrong answer can be tried again before the right one is shown; "Skip"; an infinitive accepts only the infinitive; "the book" is not accepted for סֵפֶר. Added the suggestions that are not decided (section 16).

- **v3.12:** Drills use no AI at all: the code compares a sentence answer with the stored right answers and names the kind of grammar mistake itself; an answer in other words is not called wrong ("That is not the answer I have"), and the learner can count it as right. Removed the open question about it. The dictionary grew to 3,858 groups in each language, and the sentences to 1,811.
- **v3.13:** "I have", "he has" and "I had" are entries (section 3.3, Verbs).
- **v3.14:** how translation works now: the tutor's AI writes each sentence in English and in Hebrew, in the same reply; a tapped word is translated by the dictionary; when a word has several entries, the AI picks one before the message appears, and no longer at the tap (sections 3.2, 5.6, 5.8 and 7). "How do I say it?" takes one word from the dictionary, with no AI, and flags all the words of a sentence (section 5.9). The Hebrew translation is hidden until it is tapped, which closes the open question about it (section 5.6). A Hebrew prompt in Drills is always shown. Every common meaning of a word is an entry, and section 3.3 says how "heavier", "more careful" and "most" are handled. The dictionary grew to 4,037 groups in each language.

## 16. Suggestions (not decided)

Ideas for later, written down so they are not lost. **None of them is decided,** and none is part of the build order (section 11). An idea is built only after the owner chooses it and it moves into the sections above. The first idea in each list is the one to start with.

**Drills**

1. Better speech recognition, because a misheard answer is unfairly called wrong. Groq offers one (https://console.groq.com/docs/speech-to-text). It needs a test with a Hebrew speaker's English first. (Section 13 has the open question.)
2. Sentences chosen by the learner's weak grammar. (There are now 1,878 sentences, 87 of them in the future tense.)
3. A list of the answers marked "I said it right", so right answers that are missing from the stored ones can be added.
4. An example sentence for each new word.
5. A choice of session length, an "only my weak words" option, and a progress page.

**Chat**

1. A way to cancel a misheard message and say it again before it is sent. The user still does not edit the text (section 14).
2. Grammar mistakes made in Chat saved under "Grammar to work on" too.
3. A "give me an idea" button and topic suggestions. (Section 13 has an open question about topic cards.)
4. Hands-free talking. (Already planned for after the first build, section 5.4.)

**Guide**

1. Real lessons with a chosen subject, a start, exercises and a recap. Today the AI improvises everything.
2. Exercises with known answers, checked as strictly as in Drills.
3. A lesson list that remembers what was finished.

**Everywhere**

1. A small server that holds the AI key, so other people do not need their own. (Already part of the architecture, section 3.2. When to build it is an open question, section 13.)

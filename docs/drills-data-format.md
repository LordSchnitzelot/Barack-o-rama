# Drills data format

This describes how the Drills content is stored: the two dictionaries and the tagged sentences
from SPEC.md section 3.3. A script checks every rule below (see "Checking the data").

The files live in the English-for-Hebrew-speakers language pack:

| File | What it holds |
| --- | --- |
| `packs/en-he/drills/dictionary-en.json` | The English dictionary (English to Hebrew) |
| `packs/en-he/drills/dictionary-he.json` | The Hebrew dictionary (Hebrew to English) |
| `packs/en-he/drills/sentences.json` | The tagged sentences, English and Hebrew |

All three are plain JSON text files, so the app can load them as they are, with no build step.

## The dictionaries

Each dictionary is a list of **groups**. A group holds one or more words that mean the same thing
(synonyms). Each group has a number (`id`), and **the English group and its Hebrew partner have the
same number**. That is how a group "points at" its partner: group 274 in the English file is
{"big", "large"}, and group 274 in the Hebrew file is {גָּדוֹל}.

```json
{"id": 274, "pos": "adjective", "words": [
  {"id": "en169", "text": "big",   "rank": 295, "accepted": ["big"], "seenAs": ["bigger", "biggest"]},
  {"id": "en170", "text": "large", "rank": 1600, "accepted": ["large"], "seenAs": ["larger", "largest"]}
]}
```

```json
{"id": 274, "pos": "adjective", "words": [
  {"id": "he165", "text": "גָּדוֹל", "rank": 250, "accepted": ["גדול", "גדולה", "גדולות", "גדולים"], "alsoRight": ["great"]}
]}
```

### Group fields

| Field | Meaning |
| --- | --- |
| `id` | The group number. Shared with the partner group in the other dictionary. It can change when words are added, so nothing is saved against it. |
| `pos` | Part of speech: `noun`, `verb`, `adjective`, `adverb`, `pronoun`, `preposition`, `conjunction`, `determiner`, `number`, `question`, `modal` or `interjection`. All words in a group share it. |
| `verbForm` | Verbs only: `infinitive` or `past`. The entries "I have" and "he has" are `present`. |
| `otherForm` | Verbs only: the number of the group with the same verb's other form. "to go" points at "went" and back. With `person`, a list with the numbers of the verb's other entries. |
| `person` | Optional, always `true`: a verb that is shown with one person, "I have" (see "Verbs" below). |
| `words` | The words (entries) in the group. |

### Word (entry) fields

| Field | Meaning |
| --- | --- |
| `id` | A permanent name for the entry, such as `en169` or `he165`. Progress is saved against this, so it never changes, even if the spelling is corrected. |
| `text` | The word as shown on screen and spoken. English: plain, such as `big`. Hebrew: with nikkud, such as `גָּדוֹל`. A label, if needed, goes at the end in brackets: `bat (sports)`. |
| `rank` | The frequency rank: 1 is the most common. New words are taught from rank 1 down. |
| `accepted` | The spellings of this word that are right answers, already **normalized** (lowercase, no punctuation, no nikkud), because that is how spoken answers are compared. In Hebrew the first one is the word itself as people usually write it (בעיה, not בעייה): the app gives that spelling to the AI for the translation of a sentence. |
| `alsoRight` | Optional. When this word is the question: more right answers, in the other language, that are not entries of the partner group. "to say" also takes להגיד. They are never shown. Stored normalized. |
| `seenAs` | Optional. Other forms of this word, which are **not** right answers: "books", "going", "heavier", הולך, אלך, ילדים. They link a word in a sentence or in the chat to this entry, and in Drills they get the hint "Right word, wrong form". A form that is an entry of its own ("better") is not listed. "More careful" and "most careful" are listed for that hint only: in the chat they are two words, "more" and "careful". Stored normalized. |
| `otherKind` | Optional. When this word is the question: the right word as another part of speech, such as אהבה ("love") for "to love". Not a right answer; in Drills it gets the hint "Right word, wrong form". Stored normalized. |
| `sayAs` | Optional. The app sends this spelling to the voice instead of `text`, because the voice misreads the word when it stands alone. Example: "few" has `"sayAs": "phew"`. |

### How a drill uses this

1. The app picks a group, then one word from it, and plays it. Example: English group 274, word "large".
2. The learner answers out loud. The answer is normalized (lowercase, punctuation and nikkud removed),
   and read the way speech recognition may have written it ("3" for "three", "sun" for "son"):
   `packs/en-he/hearing.js` lists those ways, and `answers.js` does the checking.
3. The answer is right if it matches **any accepted form of any word in the partner group**, or one of
   the question's own `alsoRight` answers. For "large", the partner is Hebrew group 274, so גדול,
   גדולה, גדולים or גדולות are all right. A verb or an adjective may also be said with the small word
   that follows it ("to talk to" for לדבר, "מוכן ל" for "ready"), unless the two are a word of their own
   ("to look for" is not "to look"): `links` and `another` in `packs/en-he/hearing.js`.
4. If it is another form of the right word (`seenAs`, the verb's other groups, or `otherKind`), it is not
   right, and the learner is told what to change: "Say the infinitive", "Say it for one, not for many".
5. Progress is saved per word, using its `id`, so "big" and "large" are tracked separately.

### Verbs

Every verb has two group pairs, tested separately: the infinitive and the past.

| Group | English | Hebrew |
| --- | --- | --- |
| infinitive | "to go" (accepts "to go" and "go") | לָלֶכֶת |
| past | "went" | הָלַךְ (accepts הלך, הלכה, הלכתי, הלכת, הלכנו, הלכתם, הלכתן, הלכו) |

Every other form (הולך, אלך, לך; "goes", "going", "gone") is listed in `seenAs`: "to go" is לָלֶכֶת,
not הולך. A verb with no Hebrew infinitive has only a past group with no `otherForm`:
"deserved" = הִגִּיעַ לוֹ.

The two groups point at each other with `otherForm`. A past group's partner is always a past group,
so for הָלַךְ, "to go" is the right verb in the wrong form.

Hebrew present tense (הולך, רוצה) is not a separate entry, because the spec only has past and
infinitive entries. In sentences, present-tense words are tagged with the infinitive entry.

"To have" is not a verb in Hebrew, so it has three entries, each with one person (`person`), and their
groups point at each other with `otherForm`:

| Entry | Stands for | On its card |
| --- | --- | --- |
| "I have" = יֵשׁ לִי | I, you, we and they have; "having", "to have"; יהיה לי | "we have" and יש לנו are "Right word, wrong form" |
| "he has" = יֵשׁ לוֹ | he, she, it and "my brother" has | "he have" and "she has" are "Right word, wrong form" |
| "I had" = הָיָה לִי | everyone had | "we had" and היה לנו are "Right word, wrong form" |

In a sentence the entry is found by its verb: "has" in "My brother has a dog" is "he has". Where the verb only
helps another verb ("I have seen him") it is no entry; the verb after it shows that (`between`, `third` and
`notThird` in `packs/en-he/hearing.js`). "Have to" is another entry, and "she has to" and "I had to" belong to it.

### Labels

A label is needed when two entries are spelled the same but mean different things, such as
`time (occasion)` = פַּעַם and `time (duration)` = זְמַן, or Hebrew `קֶרֶן (אור)` = "ray" and
`קֶרֶן (בעל חיים)` = "horn". A label is written in the entry's own language, so it never gives away
the translation: English labels on English entries, Hebrew labels on Hebrew entries. When one Hebrew
spelling has entries with different parts of speech, the build labels them with the part of speech in
Hebrew: `מֵת (עבר)` = "died", `מֵת (תואר)` = "dead".
A Hebrew past that is spelled like the present gets the same label, so the learner knows which one is
asked: `גָּר (עבר)` = "lived", not "lives".

In English, a label is also needed when a word is spelled like an answer of another group:
`put (past tense)` needs a label because "put" is also an accepted answer for "to put". The same goes for a
word that is spelled like the comparative of another one: `stranger (person)`, because "stranger" is also
"more strange". A verb with two meanings and a past that is spelled like the verb has both in its label:
`hurt (feel pain, past tense)`.

A label picks one meaning, so the entry accepts only answers for that meaning: `to lose (no longer have)`
is לאבד, and להפסיד belongs to `to lose (not win)`. When the learner gives the answer of another entry with
the same spelling, the app says "Another meaning of this word" and points at the brackets.

Hebrew words with the same letters but different nikkud need no label, because the nikkud tells them
apart: שָׁם (there), שָׂם (put) and שֵׁם (name).

## The sentences

```json
{"id": "en-s1", "language": "en", "text": "I want to go home.",
 "tags": [{"text": "I", "word": "en6"}, {"text": "want", "word": "en94"},
          {"text": "to go", "word": "en31"}, {"text": "home", "word": "en225"}],
 "tenses": ["present"], "clauses": 1, "difficulty": 2,
 "answers": "(אני|) רוצה (ללכת|לחזור|לנסוע|לשוב|) (הביתה|לבית שלי|לביתי) / בא לי (ללכת|לחזור|לנסוע|) הביתה"}
```

| Field | Meaning |
| --- | --- |
| `id` | A name for the sentence. It follows the order of the sentences in `sentences.txt`, so new sentences are added at the end. |
| `language` | `en` or `he`. |
| `text` | The sentence as shown and spoken. |
| `tags` | The words of the sentence, in order. `text` is the word as written in the sentence ("likes", "children", "בבית ספר"); `word` is the `id` of the exact dictionary entry it belongs to ("to like", "child", בֵּית סֵפֶר). One tag can cover several words, such as "to go". |
| `tenses` | One or more of `present`, `past`, `future`, `imperative`. |
| `clauses` | How many clauses the sentence has ("I think this is a good idea" has 2). |
| `difficulty` | 1 (easiest) to 5. Calculated from the rarest word's rank, the number of words, the tenses and the clauses (see below). |
| `answers` | The right ways to say the sentence in the other language, as one pattern: `(a\|b)` means either one, `[a]` may be left out, and ` / ` separates whole answers. The first way is the one shown to the learner, without the parts in square brackets: `(אני\|)` may be left out too, but is shown. An answer that fits none of them is not right (see "How a sentence answer is checked"). |

Every word in a sentence must have a tag, except small grammar words. Those are listed once at the
top of the file, in `untaggedWords`: for English "the", "a", "is", "it", "and", "to", "of", "have" and
a few more; for Hebrew את, של, יש, אין, לי, על and a few more. Some of them are only sometimes a grammar
word: "did" is the verb "to do" in "I did it", and only a helper in "Did you sleep?". In
`sentences.txt` such a word gets the label `{-}` where it needs no tag: `Did{-} you sleep?`.
The Hebrew לך ("to you") and בי ("in me") never get a tag without a label, because without one they
would be taken for "go!" and "bye".
"Have", "has" and "had" lead to their entries by themselves, and so do יש לי and היה לנו. Where a helper
seems to be one, the build stops and asks for `{-}`: `I have{-} not seen him`. A Hebrew יש or אין gets the
entry as its label when the person is another word, or when there is none: `לאחי יש{יֵשׁ לוֹ} כלב`,
`אין{יֵשׁ לִי} לנו זמן`.

**Difficulty** starts at 1 and adds points: rarest word rank over 100 (+1), over 300 (+2), over
1000 (+3); more than 5 words (+1), more than 8 (+2), more than 12 (+3); any tense other than present
(+1); each clause after the first (+1). The highest level is 5. These numbers are a first guess and
can be tuned.

### How a sentence answer is checked

No AI is used. `answers.js` compares what was said with the stored right answers, word by word, in
order. Speech recognition can write the same words in several ways, and these count as the same:

- capital letters, commas and question marks make no difference, and neither does nikkud;
- words that sound the same ("son" and "sun"; אם and עם), British and American spelling, and both Hebrew
  spellings (מעניין, מענין). A Hebrew word may also miss one י (חכיתי for חיכיתי), but not when that is
  another word: למדתי is "I learned", לימדתי is "I taught";
- short forms: "I'm" is "I am", "gonna" is "going to", אחה"צ is אחר הצהריים, אינני is אני לא. "She's" is
  "she is" or "she has", but "she has" only before another verb: "She's gone", not "She's a new job";
- a word with a hyphen, written as two words or as one: "T-shirt", "t shirt", "tshirt";
- digits: "3" is "three", 8:00 is "eight", ב-9 is בתשע;
- "um" and אה, a word said twice in a row, and the whole sentence said twice;
- a Hebrew word for "some" that everyday speech adds: ראיתי איזה סרט;
- a Hebrew question without its "you", which everyday speech leaves out: שותה יין? for "Do you drink
  wine?".

The words that sound the same, the short forms and the digits are listed in `packs/en-he/hearing.js`.
A stored answer may be written with a short form too, so that it is shown that way: "Let's go home".

An answer that fits none of the stored ones goes to `mistakes.js`, which finds the stored answer that is
nearest to it and names what is different: a kind of grammar mistake (the list is in
`packs/en-he/pack.js`), or a word that is missing or wrong. When other words were used, it may be one
more right way to say the sentence, so the app says "That is not the answer I have" and the learner
decides.

## Checking the data

The checker (`tools/validate-drills.js`) tests every rule:

- There are exactly two dictionaries, and both have the same set of group numbers, so every group
  points at exactly one group in the other language, in both directions.
- Group numbers are unique, every group has at least one word, and every word `id` appears only
  once, so every entry is in exactly one group.
- Every entry is distinct. Entries spelled the same need labels, in brackets at the end, in the
  entry's own language (English labels on English entries, Hebrew labels on Hebrew entries).
- English entries are English letters only and have no "the", "a" or "an". Hebrew entries are
  Hebrew letters only, and every Hebrew word has nikkud.
- Every entry has a frequency rank (a whole number, 1 or more).
- Every entry has accepted forms, stored normalized, with no repeats. English entries accept the
  word itself, and Hebrew entries have it first (its vowel letters ו and י may differ). English infinitives
  start with "to" and also accept the word without "to". Hebrew infinitives start with ל. Hebrew past
  verbs list every person and gender (at least 7 different
  spellings). Hebrew adjectives list every gender and number (at least 3 different spellings, since
  some forms share a spelling, such as שונה).
- Verb groups have a form (past or infinitive) and point at their other form, which points back. A
  past group's partner is a past group, and an infinitive's partner is an infinitive. A verb with
  `person` is in the present or the past, points at all its other entries, and is found by its verb alone.
- "Say as", when present, is not empty and differs from the word.
- `alsoRight` answers are in the other language, stored normalized, and not repeated from the partner
  group. The same goes for `otherKind`.
- Every sentence has right answers in the other language, with matching brackets.
- Every sentence tag points at an entry in the sentence's own language, the tags follow the
  sentence's word order, and every word is tagged or listed in `untaggedWords`.
- Every sentence has valid tenses and clauses, and its difficulty matches the calculation.
- Unknown field names (usually typos) are reported as warnings.

Some rules can only be checked by a person, not by code: that nouns are singular, that Hebrew nouns
have no attached prefixes (ה, ו, ב, ל, מ, כ, ש), that the nikkud is correct, and that the
translations are right.

**On a computer**, run:

```bash
node tools/validate-drills.js
```

**In a browser**, open `tools/validate-drills.html` on the live site. It shows "All rules pass" or
a list of problems.

`node tools/test-validate-drills.js` proves the checker works: it breaks each rule on purpose in a
copy of the data and checks that the problem is reported.

## How the dictionary is built

The two dictionary files and the sentences file are **built**, not edited by hand. The parts that
need a person's judgment live in plain text files that anyone can read and correct:

| File | What it holds |
| --- | --- |
| `packs/en-he/drills/source/words.txt` | One meaning per line: the English word, its part of speech, the Hebrew word, and a label when needed. Verbs give the Hebrew past and infinitive ("הלך / ללכת"). |
| `packs/en-he/drills/source/forms.txt` | Feminine and plural forms of adjectives that Wiktionary has none for. A spelling without nikkud in brackets follows a form when it differs: `מְזֻיֶּפֶת (מזויפת)`. A line with `+` adds forms that are not answers but belong to the word (they become `seenAs`): `אִשָּׁה \| + אשתי`. |
| `packs/en-he/drills/source/verbs.txt` | Hebrew verbs that Wiktionary has no forms for: the past, the infinitive, and the present, future and command forms (written by Claude; each needs a person's check). When the past has more spellings after a comma, the verb is found by those only: `פִּנָּה, פינה` ("cleared") is not פנה ("turned"). |
| `packs/en-he/drills/source/nikkud.txt` | Nikkud for the few words Wiktionary has none for (written by Claude; each needs a person's check). |
| `packs/en-he/drills/source/answers.txt` | More right answers for the entries of `words.txt`, in both directions: they become `alsoRight`. |
| `packs/en-he/drills/source/phrase-counts.txt` | How often each English phrase is said in one million subtitle lines. Written by `tools/count-phrases.py`, not by hand. |
| `packs/en-he/drills/source/rarer-meanings.txt` | Meanings that a common spelling has only part of the time ("fine", the money you pay: 1%), so they do not come too early. |
| `packs/en-he/drills/source/say-as.txt` | Spellings for the voice (`sayAs`), for words it misreads when they stand alone. |
| `packs/en-he/drills/source/sentences.txt` | The sentences, with their tenses and clauses, and under each one, after `=`, its right answers in the other language. A word with several meanings carries its label in curly brackets: `know{a person}`. For Hebrew, the label is the entry as written (`השם{שֵׁם}`) or its label (`לא{שלילה}`); it can also pick the reading without attached letters: `הבן{בֵּן}` is ה + בֵּן ("the son"), not the command הָבֵן. After two words it can name the pair without its "the": `בסוף השבוע{סוֹף שָׁבוּעַ}` is "weekend". A pair that ends in ש (`בזמן ש`, "while") is found by itself in `בזמן שהיא`. New sentences go at the end of the file. A sentence is asked only when the learner knows every word in it, so beginners depend on the easy ones: 87 sentences use only the 100 most common words. |

`tools/build-dictionary.py` fills in everything else from the sources in spec 3.3: the nikkud, every
Hebrew past form, the infinitive, present and future forms, feminine and plural forms (English
Wiktionary's Hebrew entries, via kaikki.org), English forms such as "runs", "ran" and "running"
(English Wiktionary), and frequency ranks counted over all of a word's forms (OpenSubtitles). English
words with the same Hebrew word are grouped as synonyms; labels are added where two entries are
spelled the same. It also checks every pair against Wiktionary's own translations and writes
`docs/dictionary-review.md`: the entries a person should check. `tools/build-sentences.py` then tags
every word of every sentence with its exact entry and works out the difficulty.

```bash
python3 tools/build-dictionary.py --download DATA_DIR
```

```bash
python3 tools/build-dictionary.py DATA_DIR
```

```bash
python3 tools/build-sentences.py
```

```bash
node tools/validate-drills.js
```

A new meaning of a word that has an entry: add a line at the end of `words.txt` with a label, give the older entry a
label too, and write its part of the use in `rarer-meanings.txt` and one everyday sentence in `tools/meanings-test.txt`
(`dictionary.test.mjs` checks that a tap on the word finds that meaning).

After adding phrases, count them with `tools/count-phrases.py` (its first lines say how) and build again; until then
the build says which phrases have no count and guesses. The first command downloads the sources once (it reads about
3.5 GB and keeps about 100 MB). Word
`id`s are permanent: an entry keeps its id when it keeps its text, and also when only its label changes,
so saved progress is not lost.

Some choices made by the build (not decided by the spec):

- A noun is asked for in the singular: "books" and ספרים are in `seenAs`.
- An English phrase is counted as a whole in one million subtitle lines, because "to take place" is much
  rarer than its words. A Hebrew phrase counts as its rarest word (the app orders words by the English side).
- A rare meaning of a common spelling gets only its part of the count (`rarer-meanings.txt`).
- Hebrew is accepted in both spellings: with and without the vowel letters ו and י (דיבר and דבר).

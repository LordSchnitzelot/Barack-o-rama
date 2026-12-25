#!/usr/bin/env python3
"""Builds the Drills dictionaries (spec 3.3) from packs/en-he/drills/source/words.txt.

words.txt holds the choices that need a person: which meanings, which Hebrew word, labels.
Everything else is filled in from the sources named in the spec:
  - nikkud and Hebrew inflections (every past form, infinitive, present, feminine and plural)
    from English Wiktionary's Hebrew entries (kaikki.org, CC BY-SA 4.0);
  - English inflections (runs, ran, running, plural) from English Wiktionary (kaikki.org);
  - frequency ranks from Hermit Dave's OpenSubtitles word counts (CC BY-SA 4.0), counting every
    form of a word (spec 3.3, Frequency), and for English phrases from phrase-counts.txt, which
    tools/count-phrases.py writes.
Every English-Hebrew pair is also checked against Wiktionary's own translations; pairs it does not
confirm, and lines it cannot fill in, are listed in docs/dictionary-review.md for a person to check.

Usage:
  python3 tools/build-dictionary.py --download DATA_DIR   # once: fetch the sources (about 3.5 GB read, 100 MB kept)
  python3 tools/build-dictionary.py DATA_DIR              # build the two dictionary files
Then run:  node tools/validate-drills.js
"""
import json, os, re, sys, unicodedata, urllib.request, collections

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DRILLS = os.path.join(ROOT, 'packs', 'en-he', 'drills')
SOURCE = os.path.join(DRILLS, 'source', 'words.txt')
NIKKUD_FILE = os.path.join(DRILLS, 'source', 'nikkud.txt')
FORMS_FILE = os.path.join(DRILLS, 'source', 'forms.txt')
ANSWERS_FILE = os.path.join(DRILLS, 'source', 'answers.txt')
VERBS_FILE = os.path.join(DRILLS, 'source', 'verbs.txt')
SAY_AS_FILE = os.path.join(DRILLS, 'source', 'say-as.txt')
PHRASES_FILE = os.path.join(DRILLS, 'source', 'phrase-counts.txt')
RARER_FILE = os.path.join(DRILLS, 'source', 'rarer-meanings.txt')
REVIEW = os.path.join(ROOT, 'docs', 'dictionary-review.md')
URLS = {
    'en_50k.txt': 'https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/en/en_50k.txt',
    'he_50k.txt': 'https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/he/he_50k.txt',
    'he.jsonl': 'https://kaikki.org/dictionary/Hebrew/kaikki.org-dictionary-Hebrew.jsonl',
}
EN_URL = 'https://kaikki.org/dictionary/English/kaikki.org-dictionary-English.jsonl'
POS = {'n': 'noun', 'v': 'verb', 'adj': 'adjective', 'adv': 'adverb', 'pron': 'pronoun', 'prep': 'preposition',
       'conj': 'conjunction', 'det': 'determiner', 'num': 'number', 'q': 'question', 'modal': 'modal', 'intj': 'interjection'}
# Which Wiktionary parts of speech can hold the Hebrew word for each of ours.
WIKI_POS = {'noun': ['noun'], 'verb': ['verb'], 'adjective': ['adj', 'verb'], 'adverb': ['adv', 'adj', 'phrase', 'prep'],
            'pronoun': ['pron', 'det', 'adv'], 'preposition': ['prep', 'adv'], 'conjunction': ['conj', 'adv'],
            'determiner': ['det', 'adj', 'pron', 'adv', 'num'], 'number': ['num'], 'question': ['pron', 'adv', 'det'],
            'modal': ['adj', 'verb'], 'interjection': ['intj', 'phrase', 'adv', 'adj']}
# English past forms, for verbs where Wiktionary puts another verb first ("lead" the metal: leaded)
# or lists forms nobody uses today or that are not right ("sate", "stept", "babysitted"). They count
# for phrases too ("tell a lie" -> "told a lie"). With a label: that meaning only.
PAST = {'lead': ['led'], 'stick': ['stuck'], 'lie (say what is not true)': ['lied'], 'fight': ['fought'], 'tell': ['told'], 'drink': ['drank'],
        'sing': ['sang'], 'sit': ['sat'], 'bless': ['blessed'], 'fix': ['fixed'], 'press': ['pressed'], 'bet': ['bet'], 'quit': ['quit'],
        'ring': ['rang'], 'spit': ['spat', 'spit'], 'hang': ['hung'], 'wake': ['woke'], 'spin': ['spun'], 'forbid': ['forbade'],
        'melt': ['melted'], 'step': ['stepped'], 'bear': ['bore'], 'creep': ['crept'], 'babysit': ['babysat'], 'wring': ['wrung'],
        'blend': ['blended'], 'abide': ['abided'], 'glide': ['glided'], 'slay': ['slew'], 'sweat': ['sweated', 'sweat'],
        'go see': ['went to see', 'went and saw'], 'go visit': ['went to visit', 'went and visited'], 'must': ['had to']}
PARTICIPLE = {'get': ['gotten'], 'lead': ['led'], 'lie (say what is not true)': ['lied']}
# Hebrew has no verb "to have" (I have = יש לי), so it has three entries, each with one person (the owner's
# decision, spec 3.3, Verbs). entry -> (its verb form, the forms that lead to it from a sentence or the chat).
# "Ive got" is how "I've got" is looked up: without its apostrophe.
HAVE_GOT, HAS_GOT = [f'{w} got' for w in 'have ive youve weve theyve'.split()], [f'{w} got' for w in 'has hes shes its whos'.split()]
PERSON = {'I have': ('present', ['have', 'having', 'to have', *HAVE_GOT]), 'he has': ('present', ['has', *HAS_GOT]), 'I had': ('past', ['had'])}
# The same for an entry whose other forms are not in Wiktionary: "She has to go" is "have to", not "he has".
SEEN = {('have to', 'modal'): ['has to', 'had to', 'having to', *(f'{w} to' for w in HAVE_GOT + HAS_GOT)], ('need', 'modal'): ['needs', 'needed', 'needing']}
BAD_TAGS = {'alternative', 'obsolete', 'archaic', 'dialectal', 'nonstandard', 'colloquial', 'table-tags',
            'inflection-template', 'error-unrecognized-form', 'romanization', 'class', 'possessed-form', 'construct',
            'definite', 'Biblical-Hebrew', 'rare', 'misspelling', 'pronunciation-spelling', 'slang', 'informal'}

# Words that were shown with the wrong nikkud once: right -> wrong. The word keeps its permanent id.
REPAIRED = {'סַקְרָן': 'סִקְרֵן', 'לֹא מְשַׁנֶּה': 'לֹא מִשְׁנֶה', 'לִשְׁלֹחַ': 'לְשַׁלְּחוֹ'}

# ---------- Text helpers (match normalize() in drills.js) ----------
NIKKUD = re.compile('[֑-ׇֽֿׁׂׅׄ]')
def normalize(t):
    t = unicodedata.normalize('NFD', str(t))
    t = unicodedata.normalize('NFC', NIKKUD.sub('', t)).lower()
    t = re.sub("['’‘`׳״\"]", '', t)
    t = ''.join(' ' if unicodedata.category(c)[0] in 'PS' else c for c in t)
    return re.sub(r'\s+', ' ', t).strip()
def nfc(t):
    """Clean Hebrew text for an entry: letters, geresh, nikkud and single spaces only (Wiktionary
    spellings sometimes carry a maqaf, meteg or dot: לְיַד־ -> לְיַד). The maqaf stands between two
    words (יוֹם־הֻלֶּדֶת -> יוֹם הֻלֶּדֶת), except after a one-letter prefix (חַף מִ־פֶּשַׁע -> חַף מִפֶּשַׁע)."""
    t = unicodedata.normalize('NFD', t).replace('\u05be', ' ')
    t = re.sub(r"(?<=[א-ת\u05b0-\u05c7])['’׳](?=[א-ת]|$| )", '׳', t)   # the geresh of צ׳יפס
    t = re.sub(r'(^| )([בהוכלמש][\u05b0-\u05c7]*) +(?=\S)', r'\1\2', t)
    # Two old ways of printing a holam: merged with the dot of the next shin (לִדְרשׁ -> לִדְרֹשׁ),
    # or typed as the dot of a sin on another letter.
    t = re.sub(r'([^ש\u05b0-\u05c7][\u05b0-\u05bd]*)\u05c2', lambda m: m.group(1) + HOLAM, t)
    t = re.sub(r'(?<=[\u05b0-\u05c7])([בגדהזחטכלמנסעפצקרת]\u05bc?)(?=ש[\u05b0-\u05bc]*\u05c1( |$))', lambda m: m.group(1) + HOLAM, t)
    t = ''.join(c for c in t if ('\u05d0' <= c <= '\u05ea') or c == '׳' or ('\u05b0' <= c <= '\u05c7' and c not in '\u05bd\u05be\u05c0\u05c3\u05c6') or c == ' ' or not '\u0590' <= c <= '\u05ff' and c.isalpha())
    return unicodedata.normalize('NFC', re.sub(r'\s+', ' ', t).strip())
def has_nikkud(word): return any('ְ' <= c <= 'ׇ' and c not in '־׀׃׆' for c in word)
def is_pointed(text): return all(has_nikkud(w) for w in text.split(' '))   # every word has nikkud

SHEVA, HIRIQ, HOLAM, HOLAM_VAV, QUBUTZ, DAGESH = 'ְ', 'ִ', 'ֹ', 'ֺ', 'ֻ', 'ּ'
PATAH = '\u05b7'
FULL_VOWELS = '\u05b1\u05b2\u05b3\u05b5\u05b6\u05b7\u05b8\u05b9'  # hataf vowels, tsere, segol, patah, qamatz, holam
# Words that are not spelled by the rules of plene, mostly because their first letter is a small word: מִתַּחַת is not מיתחת.
AS_IT_IS = set("""לא שלא הלא ללא בלא הנה כל מתוך מתחת מסביב מחוץ מזה מפשע מכאן מדי מיד ביחד בימינו ליד מצרים ירושלים איפשהו""".split())
SPELLED = {'עֲדַיִן': 'עדיין', 'מִנַּיִן': 'מניין'}
def plene(pointed, usual=False):
    """The full spelling (with the vowel letters ו and י) that speech recognition writes:
    דִּבֵּר -> דיבר, לְוַתֵּר -> לוותר, לִכְתֹּב -> לכתוב. A rough version of the Academy's rules;
    both spellings are always accepted, so a rare miss does no harm.
    usual: with more of the rules, for the one spelling that people use most: לא, not לוא, and בעיה, not בעייה."""
    out = []
    for word in unicodedata.normalize('NFD', pointed).split(' '):
        if usual and (normalize(word) in AS_IT_IS or nfc(word) in SPELLED): out.append(SPELLED.get(nfc(word)) or normalize(word)); continue
        clusters, cur = [], None
        for c in word:
            if 'א' <= c <= 'ת':
                cur = [c, '']; clusters.append(cur)
            elif cur is not None:
                cur[1] += c
        res = ''
        last = len(clusters) - 1
        for i, (letter, marks) in enumerate(clusters):
            nxt = clusters[i + 1] if i < last else None
            vowels = marks.replace(DAGESH, '').replace('ׁ', '').replace('ׂ', '')
            before = clusters[i - 1] if i else ('', '')
            silent = usual and nxt and not nxt[1] and (nxt[0] == 'ה' if i + 1 == last else nxt[0] == 'א')   # the א of רֹאשׁ and the ה of אֵיפֹה
            res += letter
            # A consonant vav (with its own vowel) inside a word is written twice: לְוַתֵּר -> לוותר.
            if letter == 'ו' and 0 < i < last and vowels and HOLAM not in marks and HOLAM_VAV not in marks:
                res += 'ו'
            # A consonant yod inside a word is written twice when it is doubled (dagesh) or carries a
            # vowel other than hiriq: מְסַיֵּם -> מסיים, טִיֵּל -> טייל; but בַּיִת, חַיִּים stay as they are.
            # The usual spelling has one beside another vowel letter (אוֹיֵב, מְזֻיָּף, מִילְיַארְד), and at the end two
            # only in "ִיָּה": שְׁהִיָּה -> שהייה, but בְּעָיָה -> בעיה.
            vav = QUBUTZ in before[1] or before[0] == 'ו' and not before[1].strip(DAGESH + HOLAM + HOLAM_VAV)
            one = usual and (vav or HOLAM in marks or QUBUTZ in marks or nxt and nxt[0] == 'א' or silent and not (HIRIQ in before[1] and DAGESH in marks) or i == 1 and before[0] == 'ה' and PATAH in before[1])
            if letter == 'י' and 0 < i < last and HIRIQ not in marks and nxt[0] not in 'וי' and (DAGESH in marks or any(v in marks for v in FULL_VOWELS)) and not one:
                res += 'י'
            # The ending of a pair: יָדַיִם -> ידיים, שְׁנַיִם -> שניים; but מַיִם stays as it is.
            if usual and letter == 'י' and HIRIQ in marks and i + 1 == last > 2 and nxt[0] == 'ם' and PATAH in before[1] and before[0] != 'י':
                res += 'י'
            # Holam and qubutz get a vav: לִכְתֹּב -> לכתוב, סֻכָּר -> סוכר.
            if HOLAM in marks and letter not in 'וא' and not (nxt and nxt[0] == 'ו') and not silent:
                res += 'ו'
            if QUBUTZ in marks:
                res += 'ו'
            # Hiriq gets a yod, except before a sheva (a closed syllable) or a final letter with no
            # vowel: דִּבֵּר -> דיבר, but מִשְׁפָּחָה and אִם stay as they are. So does הִגִּיעַ in the usual spelling.
            if HIRIQ in marks and nxt and nxt[0] != 'י' and SHEVA not in nxt[1] and not silent and not (usual and i == 0 and letter == 'ה' and (HIRIQ in nxt[1] or PATAH in nxt[1])):
                nxt_vowels = nxt[1].replace(DAGESH, '').replace('ׁ', '').replace('ׂ', '')
                if i + 1 < last or nxt_vowels:
                    res += 'י'
        out.append(res)
    return normalize(' '.join(out))
def spellings(pointed):
    pointed = nfc(pointed)
    return {normalize(pointed), plene(pointed)} - {''}
HE_WORDS = collections.Counter()   # Hebrew spelling -> how often it is used
EVERYDAY = collections.defaultdict(set)   # full spelling -> the Hebrew words and forms (with nikkud) spelled so
def answer_spellings(pointed, source=None):
    """The spellings that count as an answer: the full one, and the short one unless it is how another
    word is spelled: מסכן ("poor") is not מסוכן ("dangerous"), and חדש ("new") is not חודש ("month").
    source: the spelling in words.txt, which always counts; the others only if they are no other word."""
    pointed = nfc(pointed); short, full = normalize(pointed), plene(pointed)
    another = lambda text: any(x != y and EVERYDAY[x] - {w} for x, y, w in zip(text.split(' '), (source or full).split(' '), pointed.split(' ')))
    if source: return {source, plene(pointed, True)} | {x for x in (short, full) if len(x.split(' ')) != len(source.split(' ')) or not another(x)} - {''}
    return {full, plene(pointed, True)} | (set() if short == full or another(short) else {short}) - {''}
def everyday(text, pointed):
    """How people write a word without vowel signs, which is what the app tells the AI: as it stands in words.txt,
    or by the rules when it has its vowel signs there."""
    return plene(nfc(pointed), True) if is_pointed(text) else normalize(text)

# ---------- Loading the sources ----------
def download(data):
    os.makedirs(data, exist_ok=True)
    for name, url in URLS.items():
        print('Downloading', url); urllib.request.urlretrieve(url, os.path.join(data, name))
    top = set(l.split()[0] for l in open(os.path.join(data, 'en_50k.txt'), encoding='utf-8'))
    print('Reading', EN_URL, '(3.4 GB; only the needed entries are kept)')
    with urllib.request.urlopen(EN_URL) as r, open(os.path.join(data, 'en_filtered.jsonl'), 'w', encoding='utf-8') as out:
        for line in r:
            e = json.loads(line)
            words = e.get('word', '').lower().replace('-', ' ').split()
            if e.get('lang_code') != 'en' or not words or len(words) > 4 or not all(x in top for x in words): continue
            keep = {'word': e['word'], 'pos': e.get('pos'),
                    'forms': [{'form': f.get('form'), 'tags': f.get('tags', [])} for f in e.get('forms', [])][:30],
                    'senses': [{'glosses': s.get('glosses', [])[:1], 'tags': s.get('tags', []), 'form_of': [x.get('word') for x in s.get('form_of', [])]} for s in e.get('senses', [])][:12],
                    'he': [{'sense': t.get('sense', ''), 'word': t.get('word')} for t in e.get('translations', []) + [t for s in e.get('senses', []) for t in s.get('translations', [])] if t.get('lang_code') == 'he']}
            if len(words) > 1 and not keep['he']: continue
            out.write(json.dumps(keep, ensure_ascii=False) + '\n')

def load(data):
    freq = {lang: collections.Counter() for lang in ('en', 'he')}
    for lang in freq:
        for l in open(os.path.join(data, lang + '_50k.txt'), encoding='utf-8'):
            w, c = l.split(); freq[lang][w] += int(c)
    HE_WORDS.update(freq['he'])
    he = collections.defaultdict(list)          # unpointed spelling -> Hebrew entries
    to_inf = {}                                 # unpointed past form -> pointed infinitive
    for l in open(os.path.join(data, 'he.jsonl'), encoding='utf-8'):
        e = json.loads(l)
        glosses = [(s.get('glosses') or [''])[0] for s in e.get('senses', [])]
        canon = [f['form'] for f in e.get('forms', []) if 'canonical' in f.get('tags', [])]
        canon = [c.split(' \\ ')[0].split(' / ')[0].strip() for c in canon if has_nikkud(c)]
        m = next((re.match(r'to-infinitive of (\S+)', g) for g in glosses if g.startswith('to-infinitive of')), None)
        if m and canon: to_inf.setdefault(normalize(m.group(1)), canon[0])
        if not canon or all(g.startswith(('defective spelling', 'Masculine singular', 'Feminine', 'Plural', 'to-infinitive', 'plural of', 'feminine')) for g in glosses): continue
        entry = {'pos': e['pos'], 'canon': canon[0], 'glosses': ' '.join(glosses).lower(), 'forms': [f for f in e.get('forms', []) if f.get('form') and not set(f.get('tags', [])) & BAD_TAGS]}
        # Most infinitives come with an "unrecognized" tag, which is why the forms above leave them out.
        if e['pos'] == 'verb': entry['inf'] = [f['form'] for f in e.get('forms', []) if 'error-unrecognized-form' in f.get('tags', []) and f['form'].startswith('ל') and has_nikkud(f['form'])]
        for key in {normalize(e['word'])} | spellings(canon[0]):
            he[key].append(entry)
        for f in [canon[0]] + [x['form'] for x in entry['forms']]:
            for w in re.split(r' / | \\ ', f):
                if has_nikkud(w) and ' ' not in w.strip(): EVERYDAY[plene(nfc(w))].add(nfc(w))
    en = collections.defaultdict(list)
    for l in open(os.path.join(data, 'en_filtered.jsonl'), encoding='utf-8'):
        e = json.loads(l); en[e['word'].lower()].append(e)
    return freq, he, to_inf, en

# ---------- Reading words.txt ----------
def read_source():
    lines, seen = [], set()
    for n, raw in enumerate(open(SOURCE, encoding='utf-8'), 1):
        raw = raw.split('#')[0].strip()
        if not raw: continue
        parts = [p.strip() for p in raw.split('|')]
        if len(parts) < 3 or parts[1] not in POS: sys.exit('words.txt line %d: expected "english | pos | hebrew | label": %s' % (n, raw))
        en_word, pos, hebrew = parts[0], POS[parts[1]], parts[2]
        label = parts[3] if len(parts) > 3 and parts[3] else None
        key = (en_word, pos, hebrew, label)
        if key in seen: continue
        seen.add(key)
        lines.append({'line': n, 'en': en_word, 'pos': pos, 'he': hebrew, 'label': label})
        verb = re.match(r'^(\S+) / (\S+)( \(.*\))?$', hebrew)
        if pos == 'verb' and verb and verb.group(2) != '-': SOURCE_PAST[normalize(verb.group(2))] = normalize(verb.group(1))
    return lines

# ---------- Reading answers.txt and say-as.txt ----------
HAND_PAST = {}   # infinitive -> past ("he ..."), from answers.txt, for verbs Wiktionary has no past for
SOURCE_PAST = {} # the same, from the verbs of words.txt
def read_answers(lines):
    """answers.txt -> {line of words.txt: (more Hebrew answers, more English answers)}. A line that
    names no entry of words.txt stops the build, so a typing mistake cannot go unnoticed."""
    by_key = collections.defaultdict(list)
    for L in lines: by_key[(L['en'] + (' (%s)' % L['label'] if L['label'] else ''), L['pos'])].append(L['line'])
    out = {}
    for n, raw in enumerate(open(ANSWERS_FILE, encoding='utf-8'), 1):
        raw = raw.split('#')[0].strip()
        if not raw: continue
        cols = [c.strip() for c in raw.split('|')]
        if cols[0] == 'past' and len(cols) == 2:
            HAND_PAST.update(tuple(normalize(x) for x in pair.split('=')) for pair in cols[1].split(',')); continue
        if len(cols) != 4 or cols[1] not in POS: sys.exit('answers.txt line %d: expected "english | pos | hebrew answers | english answers": %s' % (n, raw))
        more = [[x.strip() for x in c.split(',') if x.strip()] for c in cols[2:]]
        for key in cols[0].split(' + '):
            if (key.strip(), POS[cols[1]]) not in by_key: sys.exit('answers.txt line %d: "%s" (%s) is not in words.txt' % (n, key, cols[1]))
            for line in by_key[(key.strip(), POS[cols[1]])]:
                have = out.setdefault(line, ([], []))
                for i in (0, 1): have[i].extend(more[i])
    return out

def read_say_as():
    """say-as.txt: "entry as shown | how to spell it for the voice"."""
    out = {}
    for n, raw in enumerate(open(SAY_AS_FILE, encoding='utf-8'), 1):
        raw = raw.split('#')[0].strip()
        if not raw: continue
        shown, bar, spoken = (x.strip() for x in raw.partition('|'))
        if not bar or not spoken or shown in out: sys.exit('say-as.txt line %d: expected "entry | how to say it", once per entry: %s' % (n, raw))
        out[shown] = spoken
    return out

# ---------- English forms ----------
def en_forms(en, word, pos):
    """{'past': [...], 'pp': [...], 'other': [...], 'plural': [...]} from Wiktionary, or built from the
    first word of a phrase ("give back" -> "gave back")."""
    out = collections.defaultdict(list)
    for e in en.get(word.lower(), []):
        if e['pos'] != {'verb': 'verb', 'adjective': 'adj'}.get(pos, 'noun'): continue
        for f in e['forms']:
            t = set(f['tags']); form = f['form']
            # A form with a note in brackets is not a word: "costed (see usage note)".
            if not form or t & BAD_TAGS or '(' in form: continue
            if form.lower() == word.lower() and not (pos == 'verb' and 'past' in t): continue
            if pos == 'verb':
                if 'past' in t and 'participle' not in t: out['past'].append(form)
                elif 'past' in t: out['pp'].append(form)
                elif 'third-person' in t or 'present' in t: out['other'].append(form)
            elif t == {'plural'}: out['plural'].append(form)
            elif pos == 'adjective' and t & {'comparative', 'superlative'}: out['degree'].append(form)
        if out: break
    if pos == 'verb' and not out.get('past') and ' ' in word:
        head, rest = word.split(' ', 1)
        sub = en_verb(en, head)
        for k, v in sub.items(): out[k] = [x + ' ' + rest for x in v]
    for k in out: out[k] = [x for x in dict.fromkeys(out[k]) if normalize(x)]
    return out

def en_verb(en, word, label=None):
    """en_forms for a verb, with the past forms of PAST where Wiktionary's do not fit."""
    out = en_forms(en, word, 'verb')
    head, _, rest = word.partition(' ')
    if rest and head in PAST: out['past'] = [x + ' ' + rest for x in PAST[head]]
    for key in (word, '%s (%s)' % (word, label)):
        if key in PAST: out['past'] = list(PAST[key])
        if key in PARTICIPLE: out['pp'] = list(PARTICIPLE[key])
    return out

# ---------- Hebrew: finding the pointed word and its forms ----------
review = collections.defaultdict(list)

def find_he(he, word, pos, english, line, part=False):
    """The Wiktionary entry for an unpointed Hebrew word, preferring our part of speech and an
    English gloss that mentions our English word. part: one word of a phrase put together word by
    word, which has its own review section."""
    pointed = is_pointed(word) and nfc(word)   # written with nikkud: that nikkud is used
    if pointed: word = normalize(word)
    cands = he.get(normalize(word), [])
    if pointed: cands = [e for e in cands if nfc(e['canon']) == pointed] or cands
    if not cands: return None
    wanted = WIKI_POS[pos]
    ranked = sorted(cands, key=lambda e: (e['pos'] not in wanted, wanted.index(e['pos']) if e['pos'] in wanted else 9,
                                          not re.search(r'\b' + re.escape(english.split(' ')[-1].lower()) + r'\b', e['glosses'])))
    best = ranked[0]
    if best['pos'] not in wanted and pos not in ('adverb', 'interjection', 'determiner', 'pronoun', 'question', 'preposition', 'conjunction', 'modal'): return None
    if best['pos'] not in wanted and not pointed and not part:
        # Small words are often filed under another part of speech in Wiktionary (שֶׁלִּי as a
        # preposition), but the same letters can also be another word: מְעֻבָּר ("pregnant") for
        # "across" (מֵעֵבֶר), עׇצְמָה ("power") for "herself" (עַצְמָהּ). So a person checks these.
        note = 'line %d: %s = %s — Wiktionary has it as a %s: "%s"' % (line, english, best['canon'], best['pos'], best['glosses'][:70])
        if note not in review['otherpos']: review['otherpos'].append(note)
    same = [e for e in ranked if e['pos'] == best['pos'] and normalize(e['canon']) == normalize(best['canon']) and e['canon'] != best['canon']]
    if same and not pointed and not re.search(r'\b' + re.escape(english.lower()) + r'\b', best['glosses']):
        note = 'line %d: %s = %s — chose %s from several spellings (%s)' % (line, english, word, best['canon'], ', '.join(e['canon'] for e in same))
        if note not in review['choice']: review['choice'].append(note)
    return best

HAND = {}   # words.txt spelling -> nikkud written by hand in nikkud.txt (listed for review)
LOOSE = {}  # the same, by a looser spelling (see skeleton), used only when there is no exact match
FULL = {}   # the same, by the everyday full spelling only (wins over HAND)
def add_hand(x, first=False):
    FULL[plene(x)] = nfc(x) if first else FULL.get(plene(x), nfc(x))
    for key in spellings(x): HAND[key] = nfc(x) if first else HAND.get(key, nfc(x))
    LOOSE.setdefault(skeleton(x), nfc(x))
def load_hand():
    for raw in open(NIKKUD_FILE, encoding='utf-8'):
        raw = raw.split('#')[0].strip()
        if not raw: continue
        # A line holds one phrase (up to 4 words), or a list of single words.
        items = [raw] if len(raw.split(' ')) <= 4 else raw.split(' ')
        for x in items: add_hand(x)
def skeleton(t):
    """Spelling without the vowel letters ו and י inside a word, so תיאטרון finds תֵּאַטְרוֹן.
    A final י stays, so טיפשי and טיפש stay apart."""
    return ' '.join(w[:1] + re.sub('[וי]', '', w[1:-1]) + w[-1:] if len(w) > 1 else w for w in normalize(t).split(' '))
FORMS = {}  # adjective -> accepted spellings of its other forms, from forms.txt
FORMS_OF = {}   # the same, by the masculine form with its nikkud
OTHER = {}  # any word (with nikkud) -> other forms of it that are not answers, from the "+" lines of forms.txt
def load_forms():
    """forms.txt: "masculine | form (spelling), form, spelling". A form without brackets counts as
    itself without nikkud (and in its everyday full spelling); a word with no nikkud is an extra
    accepted spelling. After "+" the forms are not answers, only other forms of the word."""
    for raw in open(FORMS_FILE, encoding='utf-8'):
        raw = raw.split('#')[0].strip()
        if not raw: continue
        main, _, rest = (x.strip() for x in raw.partition('|'))
        if rest.startswith('+'): OTHER[nfc(main)] = {normalize(x) for x in rest[1:].split(',')} - {''}; continue
        acc = []
        for item in (x.strip() for x in rest.split(',') if x.strip()):
            m = re.match(r'^(.*?)\s*\(([^)]*)\)$', item)
            # The everyday full spelling is accepted too (טִפְּשִׁית -> טיפשית).
            acc += [normalize(m.group(2))] if m else sorted(answer_spellings(item)) if has_nikkud(item) else [normalize(item)]
        FORMS[skeleton(main)] = acc
        FORMS_OF[nfc(main)] = acc
        add_hand(main, first=True)
        for a in acc: HAND[a] = nfc(main) if a not in HAND else HAND[a]

VERBS = {}  # (past "he", infinitive) -> a verb of verbs.txt, for verbs Wiktionary has no forms for
def load_verbs():
    """verbs.txt: "past[, other spelling] | infinitive[, other spelling] | present forms | future and
    command forms", the first two with nikkud. The other past forms follow from the first (past_forms)."""
    for n, raw in enumerate(open(VERBS_FILE, encoding='utf-8'), 1):
        raw = raw.split('#')[0].strip()
        if not raw: continue
        cols = [c.strip() for c in raw.split('|')]
        pasts, infs = [[x.strip() for x in c.split(',')] for c in cols[:2]] if len(cols) == 4 else ([''], [''])
        if not is_pointed(pasts[0]) or not is_pointed(infs[0]): sys.exit('verbs.txt line %d: expected "past | infinitive | present forms | future forms", the first two with nikkud: %s' % (n, raw))
        words = [x for x in pasts[1:]] or sorted(answer_spellings(pasts[0]))   # the "he" form, as it is spelled
        verb = {'past': nfc(pasts[0]), 'he': words, 'inf': nfc(infs[0]), 'inf_acc': answer_spellings(infs[0]) | {normalize(x) for x in infs}, 'present': [x.strip() for x in cols[2].split(',') if x.strip()], 'seen': [x.strip() for x in cols[3].split(',') if x.strip()]}
        # With another spelling the verb is found only by that: פינה ("cleared") is not פנה ("turned").
        VERBS.update({(past, inf): verb for past in {normalize(x) for x in pasts[1:]} or spellings(pasts[0]) for inf in verb['inf_acc']})
        for inf in verb['inf_acc']: HAND_PAST.setdefault(inf, normalize(words[-1]))

def hand(text, english, line):
    p = FULL.get(normalize(text)) or HAND.get(normalize(text)) or LOOSE.get(skeleton(text))
    if p: review['hand'].append('line %d: %s = %s' % (line, english, p) + ('' if normalize(text) in FULL or normalize(text) in HAND else ' (for the spelling %s, so check that it is the same word)' % text))
    return p

def point_phrase(he, text, pos, english, line):
    """Pointed text for a Hebrew word or phrase, or None. Phrases are looked up whole first,
    then in nikkud.txt, then word by word (listed for review). Text already written with nikkud
    in words.txt is used as it is."""
    if is_pointed(text):
        review['hand'].append('line %d: %s = %s (written with nikkud in words.txt)' % (line, english, text))
        return text
    whole = find_he(he, text, pos, english, line)
    if whole: return whole['canon']
    h = hand(text, english, line)
    if h: return h
    if ' ' not in text: return None
    parts = []
    for w in text.split(' '):
        e = find_he(he, w, 'adverb', english, line, True) or find_he(he, w, 'noun', english, line, True)
        if not e: return None
        parts.append(e['canon'])
    review['assembled'].append('line %d: %s = %s — nikkud put together word by word: %s' % (line, english, text, ' '.join(parts)))
    return ' '.join(parts)

def he_forms(entry, want):
    return [f['form'] for f in entry['forms'] if want(set(f.get('tags', [])))]

def he_verb(he, to_inf, past_text, inf_text, english, line):
    """Pointed past (3rd person masculine) and infinitive of a Hebrew verb, with the accepted forms
    of each. Multi-word verbs ("שם לב") conjugate the first word and keep the rest; after "לא" the
    second word is the verb."""
    first, _, rest = past_text.partition(' ')
    inf_first, _, inf_rest = inf_text.partition(' ')
    if first == 'לא':
        v = he_verb(he, to_inf, rest, inf_rest, english, line)
        no = lambda x: 'לא ' + x
        return v and dict(v, past='לֹא ' + v['past'], inf='לֹא ' + v['inf'], entry=None, **{k: [no(x) for x in v[k]] for k in ('past_acc', 'inf_acc', 'form', 'seen_as')})
    by_hand = VERBS.get((normalize(first), normalize(inf_first)))
    if by_hand:
        tail = point_phrase(he, rest, 'adverb', english, line) if rest else ''
        if rest and not tail: return None
        if rest:
            plain = lambda xs: [normalize(x) + ' ' + normalize(rest) for x in xs]
            by_hand = dict(by_hand, past=by_hand['past'] + ' ' + tail, inf=by_hand['inf'] + ' ' + tail, inf_acc=set(plain(by_hand['inf_acc'])), present=plain(by_hand['present']), seen=plain(by_hand['seen']))
        end = ' ' + normalize(rest) if rest else ''
        review['hand'].append('line %d: %s = %s / %s (verbs.txt)' % (line, english, by_hand['past'], by_hand['inf']))
        inf_acc = sorted(by_hand['inf_acc'] | {normalize(inf_text)})
        form = sorted({normalize(x) for x in by_hand['present']} - set(inf_acc))
        return {'past': by_hand['past'], 'past_acc': sorted({f + end for x in {normalize(x) for x in by_hand['he']} | {normalize(first)} for f in past_forms(x)}),
                'inf': by_hand['inf'], 'inf_acc': inf_acc, 'form': form, 'seen_as': sorted({normalize(x) for x in by_hand['seen']} - set(inf_acc) - set(form)), 'entry': None}
    e = find_he(he, first, 'verb', english, line, bool(rest))
    if not e or e['pos'] != 'verb': return None
    tail = ''
    if rest:
        tail = point_phrase(he, rest, 'adverb', english, line)
        if not tail: return None
        tail = ' ' + tail
    past = he_forms(e, lambda t: 'past' in t and 'participle' not in t)
    pointed = lambda xs: [y.strip() for x in xs for y in re.split(r' / | \\ ', x) if has_nikkud(y)]
    inf = [inf_first] if is_pointed(inf_first) else pointed(he_forms(e, lambda t: 'infinitive' in t))
    if not inf and normalize(first) in to_inf: inf = [to_inf[normalize(first)]]
    if not inf:
        inf = pointed([i['canon'] for i in he.get(normalize(inf_first), [])])
    if not inf:
        h = hand(inf_first, english, line)
        if h: inf = [h]
    if not inf: return None
    # The owner's rule (December 2026): "to go back" is לחזור, not חוזר. The present, future and command
    # forms are not answers, but they point at the infinitive when they appear in a sentence or in
    # the chat ("אלך" -> לָלֶכֶת), and Drills use them to say "right word, but another form".
    present = he_forms(e, lambda t: 'present' in t and 'participle' not in t)
    seen = he_forms(e, lambda t: bool(t & {'future', 'imperative'}) and 'negative' not in t)
    # "היה תלוי": also הייתה תלויה, היו תלויים.
    adj = find_he(he, rest, 'adjective', english, line, True) if normalize(first) == 'היה' and rest and ' ' not in rest else None
    tails = [tail] + [' ' + f for f in (he_forms(adj, lambda t: bool(t & {'feminine', 'plural'})) if adj and adj['pos'] == 'adj' else [])]
    # words.txt has the short spelling (הגיע): it is the everyday one, so the other forms keep it too (הגיעו).
    spelled = spellings if normalize(first) == normalize(e['canon']) else answer_spellings
    acc = lambda forms, *extra: sorted({f + t for x in forms for f in spelled(x) for y in tails for t in ({''} if not y else {' ' + z for z in answer_spellings(y.strip())})} | {normalize(x) for x in extra})
    past_acc = acc([e['canon']] + past, past_text)
    # The everyday spelling keeps the י of the "he" form everywhere (בישל, בישלה, בישלו), and Wiktionary's
    # forms do not always have it. So does נהיה, נהייתה.
    bare, full = normalize(e['canon']), plene(e['canon'])
    more = past_forms(full) if full[1] == 'י' != bare[1] and full.replace('וו', 'ו') == bare[0] + 'י' + bare[1:] else {bare[:-1] + 'יתה'} if bare.endswith('יה') else set()
    past_acc = sorted(set(past_acc) | {f + t for f in more for y in tails for t in ({''} if not y else {' ' + z for z in answer_spellings(y.strip())})})
    past_acc = [f.replace('ווו', 'וו') for f in past_acc if f.replace('ווו', 'וו') == f or f.replace('ווו', 'וו') not in past_acc]   # קיוו
    if len(past_acc) < 7: return None
    inf_acc = acc(inf, inf_text)
    form = sorted(set(acc(present)) - set(inf_acc))
    seen_as = sorted(set(acc(seen)) - set(inf_acc) - set(form))
    if is_pointed(first): e = dict(e, canon=first)   # words.txt has its nikkud
    return {'past': nfc(e['canon'] + tail), 'past_acc': past_acc,
            'inf': nfc(inf[0] + tail), 'inf_acc': inf_acc, 'form': form, 'seen_as': seen_as, 'entry': e}

def he_word(he, text, extras, pos, english, line):
    pointed = point_phrase(he, text, pos, english, line)
    if not pointed: return None
    e = find_he(he, text, pos, english, line)
    if e and is_pointed(text) and nfc(e['canon']) != nfc(text):
        # Written with nikkud in words.txt, and Wiktionary's word with these letters is another word
        # (פָּנִים "face" for פְּנִים "inside"): its forms and meanings are not used.
        review['homograph'].append('line %d: %s = %s — Wiktionary\'s %s is another word: "%s"' % (line, english, nfc(text), e['canon'], e['glosses'][:60]))
        e = None
    forms, other = [pointed], []
    # An adjective that is a verb form ("born" = נולד): its past and present, not its future or a command.
    if e and pos == 'adjective': forms += he_forms(e, lambda t: bool(t & {'feminine', 'plural'}) and not t & {'future', 'imperative', 'infinitive'})
    known = len(forms) > 1   # Wiktionary has its other forms
    if pos == 'adjective' and plene(pointed).endswith('י') and ' ' not in text: forms.append(plene(pointed) + 'ים')   # אפשריים, also where Wiktionary has only אפשרים
    if e and pos == 'noun': other = he_forms(e, lambda t: 'plural' in t)   # "dog" is כלב, not כלבים
    made = noun_plurals(text) if pos == 'noun' and not other else set()
    if e and pos in ('modal',): forms += he_forms(e, lambda t: 'present' in t)
    short = normalize(text) == normalize(pointed)   # words.txt has the short spelling: the forms keep theirs too
    acc = set().union(*[answer_spellings(f, normalize(f) if short else None) for f in forms]) | {normalize(x) for x in [text] + extras}
    other = set().union(*[spellings(f) for f in other]) - acc - {''}
    if pos == 'adjective' and extras:
        review['adjective_hand'].append('line %d: %s = %s — other forms or spellings written by hand in words.txt: %s' % (line, english, text, ', '.join(extras)))
    by_hand = FORMS_OF.get(nfc(pointed)) or (not known and FORMS.get(skeleton(text)))
    if pos == 'adjective' and by_hand:
        acc |= set(by_hand)
        review['forms'].append('line %d: %s = %s — forms from forms.txt' % (line, english, pointed))
    if pos == 'adjective' and len(acc) < 3:
        review['adjective'].append('line %d: %s = %s' % (line, english, pointed))
        return 'no-forms'
    return {'text': nfc(pointed), 'acc': sorted(acc - {''}), 'plain': everyday(text, pointed), 'form': other, 'made': made - acc, 'entry': e}

FINAL = dict(zip('ךםןףץ', 'כמנפצ'))
def noun_plurals(word):
    """The plural spellings of a Hebrew noun that Wiktionary has no plural for, without nikkud: the
    regular endings, and the one for pairs (עין -> עיניים), kept only when people use the word."""
    word = normalize(word)
    if ' ' in word or word[-2:] in ('ים', 'ות'): return set()
    stem = word[:-1] + FINAL.get(word[-1], word[-1])
    made = [word[:-1] + x for x in ('ות', 'ים', 'יות')] if word[-1] == 'ה' else [word[:-1] + 'ות', word + 'ות'] if word[-1] == 'ת' else [stem + x for x in ('ים', 'ות', 'יים')] + ([word + 'ם'] if word[-1] == 'י' else [])
    return {x for x in made if HE_WORDS[x]}

# Answers for an English adjective that have no feminine or plural of their own: nouns ("military" = צבא),
# phrases with a verb ("over" = הסתיים), names of languages, and words that already have an ending.
NOT_INFLECTED = set("""משלו משלי משלך משלה משלנו משלהם שלי שלו אותו אותה אותם אותן אחלה יופי סבבה ימין ימינה שמאל
שמאלה זיוף פייק ייתכן יתכן אפשר יפהפייה יפהפיה יפיפיה בחיים יקירי יקירתי אהובי אהובתי יריד חוץ כל כולו דירה סיבוב
תחילה בהתחלה השנייה השניה שנייה שניה שליש באיחור עוד תוספת אקסטרה סהכ סכום רוע רשעות רישעות מוטב עדיפה מיטב
ערך נולדת נולדתי נולדה נולדו צבא כנראה מוזהבת יקרה יקרים יקרות הסתיים הסתיימה הסתיימו ברוטו כמו מול ממול צרפתית רוסית
ספרדית גרמנית איטלקית סינית בדיכאון בסיכון בחיפזון בסדר""".split())
NOUNS = set()   # spellings of the nouns in Wiktionary, without nikkud, filled when first needed
def adjective_forms(word, he):
    """The feminine and plural spellings of a Hebrew adjective, without nikkud, for the extra answers of
    answers.txt: from forms.txt, from Wiktionary, and by the regular endings. An ending that is only a
    guess is left out when it makes a noun: דלת (door) is no form of דל (poor)."""
    word = normalize(word)
    first, _, rest = word.partition(' ')
    if rest:   # לא נכון, ממש טוב, קטן מאוד, בעל ניסיון
        if first in ('לא', 'בלתי', 'ממש', 'הכי', 'יותר'): return {first + ' ' + f for f in adjective_forms(rest, he)}
        if rest in ('מאוד', 'יותר'): return {f + ' ' + rest for f in adjective_forms(first, he)}
        if first in ('בעל', 'חסר', 'מחוסר'): return {first + end + ' ' + rest for end in ('', 'ת', 'י', 'ות')}
        return {word}
    if word in NOT_INFLECTED or len(word) < 2: return {word}
    if word in ('השני', 'השלישי', 'הראשון', 'היחיד', 'הקודם', 'האהוב', 'הימני', 'השמאלי'): return {'ה' + f for f in adjective_forms(word[1:], he)}
    if not NOUNS:
        for e in {id(e): e for es in he.values() for e in es if e['pos'] == 'noun'}.values():
            for f in [e['canon']] + he_forms(e, lambda t: 'plural' in t): NOUNS.update(s for y in re.split(r' / | \\ ', f) if has_nikkud(y) for s in spellings(y))
    out = {word}.union(*[acc for main, acc in FORMS_OF.items() if plene(main) == word])
    # Only the word itself, or a word it is the short spelling of (אמתי for אמיתי), when there is no other:
    # מסכן is also how מְסֻכָּן ("dangerous") may be written, and מציק looks like מוּצָק without its vowels.
    same = [e for e in he.get(word, []) if e['pos'] == 'adj']
    for e in [e for e in same if plene(e['canon']) == word] or [e for e in same if len(plene(e['canon'])) > len(word)]:
        for f in he_forms(e, lambda t: bool(t & {'feminine', 'plural'}) and not t & {'future', 'imperative', 'infinitive'}): out |= answer_spellings(f)
    stem = word[:-1] + FINAL.get(word[-1], word[-1])
    if word.endswith('ה'): sure, guess = {word[:-1] + 'ים', word[:-1] + 'ות'}, set()                        # קשה, קשים, קשות
    elif word.endswith('וי'): sure, guess = {word + end for end in ('ה', 'ים', 'ות')}, {word + 'ם'}           # שגויה
    elif word.endswith('י'): sure, guess = {word + end for end in ('ת', 'ים', 'ות')}, {word + 'ם'} | ({word + 'ה', word + 'יה'} if len(word) < 5 else set())   # אמיתית, נקייה
    else:
        sure, guess = {stem + 'ים', stem + 'ות'}, {stem + 'ה'}
        if word.endswith('יסט') or word.endswith('ן') and len(word) > 3: guess.add(stem + 'ית')              # חשדנית
        if len(word) > 3 and (word[0] in 'מנ' or word[1] == 'ו') and (word[-2] != 'י' or word[-3] in 'וי' or word.endswith('ונין')): guess.add(stem + 'ת')   # מסודרת, עוזרת, מזויפת, but מדהימה
    return (out | sure | {x for x in guess if x not in NOUNS or stem + 'ה' == x}) - {''}

def infinitives(he, to_inf):
    """Unpointed infinitive -> Wiktionary's verbs with it, to find the past of an answer like להגיד."""
    out = collections.defaultdict(list)
    for e in {id(e): e for es in he.values() for e in es if e['pos'] == 'verb'}.values():
        inf = [y.strip() for x in he_forms(e, lambda t: 'infinitive' in t) + e['inf'] for y in re.split(r' / | \\ ', x) if has_nikkud(y)]
        if not inf and normalize(e['canon']) in to_inf: inf = [to_inf[normalize(e['canon'])]]
        for k in set().union(*[spellings(f) for f in inf]) if inf else (): out[k].append(e)
    return out

def past_forms(past):
    """Every person of a past verb, from the "he" form, all without nikkud: הבחין -> הבחנתי, הבחינה..."""
    if past.endswith('ה'):
        stem = past[:-1]; return {past, stem + 'תה', stem + 'ו'} | {stem + 'י' + end for end in ('תי', 'ת', 'נו', 'תם', 'תן')}
    full = past[:-1] + FINAL.get(past[-1], past[-1])
    # הִפְעִיל loses its י before תי, ת, נו: הבהיל -> הבהלתי.
    short = full[:-2] + full[-1] if past.startswith('ה') and not past.startswith('הת') and full[-2] == 'י' else full
    we = short[:-1] + 'נו' if short.endswith('נ') else short + 'נו'
    if short.endswith('ת'): short = short[:-1]   # הִתְעַמֵּת -> הִתְעַמַּתִּי, with one ת
    return {past, full + 'ה', full + 'ו', we} | {short + end for end in ('תי', 'ת', 'תם', 'תן')}

NOT_INFINITIVES = {'לשעבר', 'לבוש', 'לינק', 'לחן'}   # nouns and adjectives ("former") spelled like an infinitive
def more_hebrew(he, by_inf, items, x):
    """The spellings accepted for the extra Hebrew answers of one entry x. An infinitive is no answer to
    a noun or an adjective (לרצוח for "murder"): it goes to x['kind'], see other_kind in build()."""
    out = set()
    for item in items:
        if x['pos'] in ('noun', 'adjective') and item.startswith('ל') and normalize(item) not in NOT_INFINITIVES and by_inf.get(normalize(item).split(' ')[0]):
            x.setdefault('kind', set()).add(normalize(item)); continue
        if x['pos'] == 'verb' and not x.get('person'):
            no = 'לא ' if item.startswith('לא ') else ''
            first, _, rest = item[len(no):].partition(' ')
            tail = ' ' + normalize(rest) if rest else ''
            if x['verbForm'] == 'infinitive': out.add(normalize(item)); continue
            verbs = by_inf.get(normalize(first), [])
            if normalize(first) in HAND_PAST: out |= {no + f + tail for f in past_forms(HAND_PAST[normalize(first)])}
            elif not verbs and normalize(first) in SOURCE_PAST: out |= {no + f + tail for f in past_forms(SOURCE_PAST[normalize(first)])}
            elif not verbs: review['answers'].append('line %d: %s — no past forms found for %s' % (x['line'], x['base'], item))
            for e in verbs:
                past = [e['canon']] + he_forms(e, lambda t: 'past' in t and 'participle' not in t)
                out |= {no + f + tail for p in past for f in answer_spellings(p)}
        elif x['pos'] == 'adjective': out |= adjective_forms(item, he)
        else: out.add(normalize(item))
    return out - {''}

def more_english(en, items, x):
    """The extra English answers of one entry x: [(answer, the only Hebrew word it fits, or None)]."""
    out = []
    for item in items:
        m = re.match(r'^(.*?)\s*\(([^)]*)\)$', item)
        text, only = (m.group(1), normalize(m.group(2))) if m else (item, None)
        if x['verbForm'] == 'infinitive': forms = ['to ' + text, text]
        elif x['verbForm'] == 'past' and not x.get('person'):
            forms = ['did ' + text] if text.startswith('not ') else en_verb(en, text).get('past')
            if not forms and re.match(r'^[a-z]+[a-z](e|[^aeiouwy])$', text): forms = [text + ('d' if text.endswith('e') else 'ed')]   # a rare word, so a regular one
            if not forms: review['answers'].append('line %d: %s — no past form found for %s' % (x['line'], x['base'], text)); continue
        else: forms = [text]
        out += [(normalize(f), only) for f in forms]
    return out

def confirmed(en, e, english, he_text):
    """Does Wiktionary itself pair this English word with this Hebrew word?"""
    targets = spellings(he_text)
    for x in en.get(english.lower(), []):
        for t in x['he']:
            if t.get('word') and spellings(t['word'].split(' \\ ')[0]) & targets: return True
    return bool(e) and bool(re.search(r'\b' + re.escape(english.lower()) + r'\b', e['glosses']))

# ---------- Building ----------
def load_phrase_counts(freq):
    """phrase -> how often it is said, on the scale of the word list (see tools/count-phrases.py)."""
    counts = {}
    if os.path.exists(PHRASES_FILE):
        for line in open(PHRASES_FILE, encoding='utf-8'):
            if line.strip() and not line.startswith('#'):
                phrase, n = line.rsplit('|', 1); counts[phrase.strip()] = int(n)
    scale = sum(freq.values()) / counts.pop('all words', sum(freq.values()))
    return {p: n * scale for p, n in counts.items()}


def load_shares():
    """entry as shown -> its part of the spelling's use, 0 to 1 (rarer-meanings.txt)."""
    if not os.path.exists(RARER_FILE): return {}
    lines = [l.rsplit('|', 1) for l in open(RARER_FILE, encoding='utf-8') if l.strip() and not l.startswith('#')]
    return {entry.strip(): int(percent) / 100 for entry, percent in lines}


def shown_past(forms, freq):
    """The past form shown on screen when Wiktionary gives several: the first listed, which is the
    usual one, unless it never appears in the subtitles and another does ("fixt" and "blest", old
    spellings Wiktionary lists before "fixed" and "blessed"). All of them are still accepted."""
    seen = [f for f in forms if freq['en'].get(normalize(f).split(' ')[0], 0)]
    return forms[0] if not seen or seen[0] == forms[0] else seen[0]

def build(data):
    freq, he, to_inf, en = load(data)
    load_hand(); load_forms(); load_verbs()
    lines = read_source()
    answers, say_as = read_answers(lines), read_say_as()
    entries = []   # one per English entry: {en_text, en_acc, label, pos, verbForm, he_text, he_acc, he_label, line, pair}
    for L in lines:
        heb, he_label = L['he'], None
        m = re.match(r'^(.*?)\s*\(([^)]+)\)\s*$', heb)
        if m: heb, he_label = m.group(1), m.group(2)
        items = [x.strip() for x in heb.split(',') if x.strip()]
        main, extras = items[0], items[1:]
        word = L['en']
        if L['pos'] == 'verb' and word in PERSON:
            pointed, (form, seen) = point_phrase(he, main, 'verb', word, L['line']), PERSON[word]
            entries.append(dict(en_text=word, en_acc=[normalize(word)], en_form=set(seen), label=L['label'], pos='verb', verbForm=form, person=True,
                                he_text=nfc(pointed), he_acc=sorted({normalize(x) for x in items}), he_plain=everyday(main, pointed), he_label=he_label,
                                line=L['line'], pair=None, base='have', verb=(pointed, None),
                                kind={w for x in items for w in normalize(x).split(' ') if not w.startswith('ל')}))   # יש, without the person
        elif L['pos'] == 'verb' and main.partition('/')[2].strip() == '-':
            # A verb with no Hebrew infinitive ("deserved" = הִגִּיעַ לוֹ): only its past entry,
            # accepting the spellings listed after it.
            past_he = main.partition('/')[0].strip()
            pointed = point_phrase(he, past_he, 'verb', word, L['line'])
            f = en_verb(en, word, L['label'])
            if not pointed or not f.get('past'):
                review['missing'].append('line %d: %s = %s — no nikkud or English past form, so it was left out' % (L['line'], word, past_he)); continue
            entries.append(dict(en_text=shown_past(f['past'], freq), en_acc=sorted({normalize(x) for x in f['past']}), label=L['label'], pos='verb', verbForm='past',
                                he_text=nfc(pointed), he_acc=sorted({normalize(past_he)} | {normalize(x) for x in extras}), he_plain=everyday(past_he, pointed), he_label=he_label,
                                line=L['line'], pair=None, base=word, verb=(pointed, None)))
        elif L['pos'] == 'verb':
            past_he, _, inf_he = (x.strip() for x in main.partition('/'))
            v = he_verb(he, to_inf, past_he, inf_he, word, L['line'])
            if not v:
                review['missing'].append('line %d: %s = %s — Wiktionary has no nikkud or past forms for it, so it was left out' % (L['line'], word, main)); continue
            f = en_verb(en, word, L['label'])
            if not f.get('past'):
                review['missing'].append('line %d: %s — no English past form found, so it was left out' % (L['line'], word)); continue
            pp = [x for x in f.get('pp', []) if x not in f['past']]
            inf_acc = sorted({normalize('to ' + word), normalize(word)})
            # "goes", "going" and "gone" are other forms of "to go", not answers (see he_verb).
            inf_form = {normalize(x) for x in f.get('other', []) + pp} - set(inf_acc)
            past_acc = sorted({normalize(x) for x in f['past']})
            if not confirmed(en, v['entry'], word, v['past']): review['unconfirmed'].append('line %d: %s = %s' % (L['line'], word, v['past']))
            pair = len(entries)
            verb = (v['past'], v['inf'])
            entries.append(dict(en_text='to ' + word, en_acc=inf_acc, en_form=inf_form, label=L['label'], pos='verb', verbForm='infinitive', he_text=v['inf'], he_acc=v['inf_acc'], he_plain=everyday(inf_he, v['inf']), he_form=set(v['form']), he_seen=v['seen_as'], he_label=he_label, line=L['line'], pair=pair + 1, base=word, verb=verb))
            entries.append(dict(en_text=shown_past(f['past'], freq), en_acc=past_acc, label=L['label'], pos='verb', verbForm='past', he_text=v['past'], he_acc=v['past_acc'], he_plain=everyday(past_he, v['past']), he_label=he_label, line=L['line'], pair=pair, base=word, verb=verb))
        else:
            # Hebrew synonyms in one group: "כועס + עצבני" (spec 3.3, Groups).
            main, *more = [x.strip() for x in main.split('+')]
            h = he_word(he, main, extras, L['pos'], word, L['line'])
            if h == 'no-forms': continue   # listed under "Adjectives without forms"
            syn = [he_word(he, m, [], L['pos'], word, L['line']) for m in more]
            if any(not isinstance(x, dict) for x in syn):
                review['missing'].append('line %d: %s = %s — a Hebrew synonym has no nikkud or forms, so it was left out' % (L['line'], word, ' + '.join(more))); continue
            if not h:
                review['missing'].append('line %d: %s = %s — Wiktionary has no nikkud (or forms) for it, so it was left out' % (L['line'], word, main)); continue
            acc = {normalize(word)}
            plural = {normalize(x) for x in en_forms(en, word, 'noun').get('plural', [])} - acc if L['pos'] == 'noun' and ' ' not in word else set()
            # Comparatives and superlatives ("heavier", "most expensive") are not accepted as drill answers, but
            # get a hint: "seenAs". In the chat "heavier" points at the adjective ("most expensive" is two words there).
            seen = {normalize(x) for x in en_forms(en, word, 'adjective').get('degree', [])} if L['pos'] == 'adjective' and ' ' not in word else set(SEEN.get((word, L['pos']), ()))
            if not confirmed(en, h['entry'], word, h['text']): review['unconfirmed'].append('line %d: %s = %s' % (L['line'], word, h['text']))
            entries.append(dict(en_text=word, en_acc=sorted(acc), en_form=plural, en_seen=seen, label=L['label'], pos=L['pos'], verbForm=None, he_text=h['text'], he_acc=h['acc'], he_plain=h['plain'], he_form=h['form'], he_made=h['made'], he_label=he_label, line=L['line'], pair=None, base=word, he_more=syn))

    # More right answers (answers.txt).
    by_inf = infinitives(he, to_inf)
    for x in entries:
        he_items, en_items = answers.get(x['line'], ((), ()))
        x['he_also'], x['en_also'] = more_hebrew(he, by_inf, he_items, x), more_english(en, en_items, x)

    # Groups: English words with the same Hebrew word (and meaning) are synonyms (spec 3.3).
    groups = collections.OrderedDict()
    for i, x in enumerate(entries):
        key = (x['pos'], x['verbForm'], x['he_text'], x['he_label'], x.get('verb'))
        groups.setdefault(key, []).append(i)
    for key, idx in groups.items():   # one English entry per spelling inside a group
        seen = {}
        for i in list(idx):
            t = entries[i]['en_text'].lower()
            if t in seen: idx.remove(i); entries[i]['dropped'] = True
            else: seen[t] = i
    gid_of = {}
    for key, idx in groups.items():
        for i in idx: gid_of[i] = key

    # The same English spelling as another kind of word: "work" is עֲבוֹדָה, "to work" is לַעֲבֹד, and
    # "closed" is סָגוּר or סָגַר. An answer to the other one is "the right word, in another form".
    spelled = collections.defaultdict(list)
    for x in entries: spelled[(x['base'] if x['verbForm'] == 'infinitive' else x['en_text']).lower()].append(x)
    for same in spelled.values():
        for x in same:
            for y in same:
                if (x['pos'] == 'verb') != (y['pos'] == 'verb'): x.setdefault('kind', set()).update(y['he_acc'])

    POS_LABEL = {'noun': 'noun', 'verb': 'verb', 'adjective': 'adjective', 'adverb': 'adverb', 'pronoun': 'pronoun',
                 'preposition': 'preposition', 'conjunction': 'conjunction', 'determiner': 'determiner', 'number': 'number',
                 'question': 'question', 'modal': 'modal', 'interjection': 'exclamation'}
    def en_label(i):
        x = entries[i]
        # "Hit" and "hurt" are spelled the same in the past: "hurt (feel pain, past tense)".
        if x['verbForm'] == 'past' and normalize(x['en_text']) in [normalize(x['base']), normalize('to ' + x['base'])]:
            several = {gid_of[j] for j, y in enumerate(entries) if y['verbForm'] == 'past' and y['en_text'] == x['en_text'] and not y.get('dropped')}
            return ', '.join(filter(None, [x['label'] if len(several) > 1 else None, 'past tense']))
        return x['label'] or ('past tense' if x['verbForm'] == 'past' else POS_LABEL[x['pos']])

    # Frequency: every form counts (spec 3.3). An English phrase is counted as a whole (phrase-counts.txt),
    # and a Hebrew one as its rarest word. "I have" is counted by its verb: every "have", "we have" too.
    # A rare meaning of a common spelling gets its part (rarer-meanings.txt).
    said, uncounted = load_phrase_counts(freq['en']), set()
    def count(lang, forms):
        best = 0
        for f in sorted(forms):   # in a fixed order, so that two builds never differ by a rounding
            words = f.split(' ')
            if lang == 'en' and words[0] == 'to' and len(words) > 1: continue
            if len(words) == 1: best += freq[lang].get(f, 0); continue
            rarest = min(freq[lang].get(w, 0) for w in words)
            if lang == 'en' and f not in said: uncounted.add(f)
            best += rarest if lang == 'he' else said.get(f, rarest / 20)
        return best
    live = [i for i in range(len(entries)) if not entries[i].get('dropped')]
    shares, share_of, found = load_shares(), {}, set()
    for i in live:
        text = entries[i]['en_text']
        for name in (text, '%s (%s)' % (text, en_label(i))):   # the line with the label is the more exact one
            if name in shares: share_of[i] = shares[name]; found.add(name)
    if set(shares) - found: print('Not in the dictionary (rarer-meanings.txt):', ', '.join(sorted(set(shares) - found)))
    order = {}
    for lang, acc in (('en', 'en_acc'), ('he', 'he_acc')):
        counted = lambda x: {f for f in x['en_form'] if ' ' not in f} if lang == 'en' and x.get('person') else set(x[acc]) | x.get(acc[:3] + 'form', set())
        size = {i: count(lang, counted(entries[i])) for i in live}
        if lang == 'en': size = {i: n * share_of.get(i, 1) for i, n in size.items()}
        ranked = sorted(live, key=lambda i: -size[i])
        order[lang] = {i: r + 1 for r, i in enumerate(ranked)}

    if uncounted: print('Phrases without a count (run tools/count-phrases.py and build again):', ', '.join(sorted(uncounted)))

    # Group numbers, most common first.
    keys = sorted(groups, key=lambda k: min(order['en'][i] for i in groups[k]))
    gnum = {k: n + 1 for n, k in enumerate(keys)}

    # Labels (spec 3.3): needed when two entries are spelled the same, or when an English entry
    # is spelled like an answer of another group. The label from words.txt is used when there is one.
    HE_POS = {'noun': 'שם עצם', 'adjective': 'תואר', 'adverb': 'תואר הפועל', 'past': 'עבר', 'infinitive': 'שם הפועל',
              'pronoun': 'כינוי גוף', 'preposition': 'מילת יחס', 'conjunction': 'מילת חיבור', 'determiner': 'כמת',
              'number': 'מספר', 'question': 'מילת שאלה', 'modal': 'פועל עזר', 'interjection': 'מילת קריאה', 'verb': 'פועל'}
    by_text = collections.defaultdict(set)
    for i in live: by_text[entries[i]['en_text'].lower()].add(gid_of[i])
    accepted_by = collections.defaultdict(set)
    # "Stranger" is a person, and also "more strange", so it needs its label too. Not "better": it is טוב יותר itself.
    compares = set().union(*[set(e['en_acc']) for e in entries if re.search('יותר|הכי', ' '.join(e['he_acc']))])
    for i in live:
        for a in set(entries[i]['en_acc']) | entries[i].get('en_form', set()) | (entries[i].get('en_seen', set()) - compares): accepted_by[a].add(gid_of[i])
    for i in live:
        x = entries[i]; t = normalize(x['en_text'])
        clash = len(by_text[x['en_text'].lower()]) > 1 or accepted_by[t] - {gid_of[i]} or (x['verbForm'] == 'past' and t == normalize(x['base']))
        x['en_label'] = en_label(i) if clash else None
    # Entries that still share a spelling and label get the label of their Hebrew word's meaning.
    full = collections.defaultdict(list)
    for i in live:
        x = entries[i]; full[(x['en_text'].lower(), x['en_label'])].append(i)
    for (t, lab), idx in full.items():
        if len({gid_of[i] for i in idx}) > 1:
            review['labels'].append('%s: same spelling and label in several groups (%s) — give each its own label in words.txt' % (t, ', '.join('line %d' % entries[i]['line'] for i in idx)))
            for n, i in enumerate(idx):
                if n: entries[i]['en_label'] = (lab or 'meaning') + ' ' + str(n + 1)

    # Hebrew: one entry per group; same spelling in several groups needs an English label.
    he_text = {k: k[2] for k in groups}
    he_bare = collections.defaultdict(list)
    for k in groups: he_bare[k[2]].append(k)
    # Hebrew labels are written in Hebrew, so a label never gives away the English answer
    # (spec 3.3): the label from words.txt, else the Hebrew name of the part of speech.
    he_lab = {}
    for bare, ks in he_bare.items():
        if len(ks) == 1 and not ks[0][3]: continue
        for k in ks:
            first = entries[groups[k][0]]
            he_lab[k] = k[3] or (HE_POS['past' if first['verbForm'] == 'past' else 'infinitive' if first['verbForm'] else first['pos']] if len(ks) > 1 else None)
        labs = collections.Counter(he_lab[k] for k in ks)
        for k in ks:
            if labs[he_lab[k]] > 1:
                review['labels'].append('%s (%s): several Hebrew entries with the same spelling and label — give each its own Hebrew label in words.txt' % (bare, he_lab[k]))

    # גָּר and נִכְנַס are "lived" and "came in", but also "lives" and "comes in": such a past verb says that it is the past.
    for k in keys:
        first = entries[groups[k][0]]
        if first['verbForm'] == 'past' and first['pair'] is not None and normalize(he_text[k]) in entries[first['pair']].get('he_form', set()) and HE_POS['past'] not in (he_lab.get(k) or ''):
            he_lab[k] = ', '.join(filter(None, [HE_POS['past'], he_lab.get(k)]))

    # Permanent ids: reuse the starter set's id for the same text, so saved progress is kept.
    old_ids = {}
    squeezed = lambda text: 'repaired:' + nfc(text).replace(' ', '')   # an id also survives a repaired space or vowel (see nfc)
    bare = lambda text: nfc(re.sub(r' \([^)]*\)$', '', text)).replace(' ', '').lower()
    old = {}
    for lang in ('en', 'he'):
        try: old[lang] = json.load(open(os.path.join(DRILLS, 'dictionary-%s.json' % lang), encoding='utf-8'))['groups']
        except FileNotFoundError: old[lang] = []
        for g in old[lang]:
            for w in g['words']:
                old_ids[(lang, w['text'])] = w['id']
                if lang == 'he': old_ids[(lang, squeezed(w['text']))] = w['id']
    # A word that gets a label, or another one, because of a new word ("fan" -> "fan (admirer)") is
    # still the same word: it is found by its spelling without the label, its kind and its translation.
    relabeled = collections.defaultdict(list)
    for lang, other in (('en', 'he'), ('he', 'en')):
        meaning = {g['id']: {bare(w['text']) for w in g['words']} for g in old[other]}
        for g in old[lang]:
            for w in g['words']: relabeled[(lang, bare(w['text']), g['pos'], g.get('verbForm'))].append((w['id'], w['text'], meaning.get(g['id'], set())))
    next_id = {lang: 1 + max([int(v[2:]) for (l, _), v in old_ids.items() if l == lang] or [0]) for lang in ('en', 'he')}
    taken = set()
    en_shown = lambda i: entries[i]['en_text'] + (' (%s)' % entries[i]['en_label'] if entries[i]['en_label'] else '')
    he_shown = lambda k: he_text[k] + (' (%s)' % he_lab[k] if he_lab.get(k) else '')
    shown_now = {'en': {en_shown(i) for i in live}, 'he': {he_shown(k) for k in keys} | {m['text'] for i in live for m in entries[i].get('he_more') or []}}
    def word_id(lang, text, g=None, meaning=()):
        nonlocal next_id
        i = old_ids.get((lang, text)) or old_ids.get((lang, squeezed(text))) or old_ids.get((lang, REPAIRED.get(text)))
        if not i and g:
            same = [x for x in relabeled[(lang, bare(text), g['pos'], g.get('verbForm'))] if x[1] not in shown_now[lang] and x[2] & {bare(m) for m in meaning}]
            if len(same) == 1: i = same[0][0]
        if i and i not in taken: taken.add(i); return i
        i = '%s%d' % (lang, next_id[lang]); next_id[lang] += 1; taken.add(i); return i

    out = {'en': [], 'he': []}
    persons = [k for k in keys if entries[groups[k][0]].get('person')]
    # "Sixth" in the plural is spelled like "sixty" (שישים), which is what people read there.
    numbers = set().union(*[set(e['he_acc']) for e in entries if e['pos'] == 'number'])
    for e in entries:
        if e['pos'] == 'adjective': e['he_acc'] = sorted(set(e['he_acc']) - (numbers - answer_spellings(e['he_text'])))
    # A plural made by the regular endings is left out when it is another word of the dictionary.
    he_accepted = set().union(*[set(e['he_acc']) for e in entries])
    # A comparative that is an entry of its own ("better", "best") points only at that entry.
    en_accepted = compares
    for k in keys:
        idx = groups[k]; first = entries[idx[0]]
        g = {'id': gnum[k], 'pos': first['pos']}
        if first['verbForm']:
            g['verbForm'] = first['verbForm']
            if first['pair'] is not None: g['otherForm'] = gnum[gid_of[first['pair']]]
            if first.get('person'): g.update(otherForm=[gnum[x] for x in persons if x != k], person=True)
        en_words = []
        for i in sorted(idx, key=lambda i: order['en'][i]):
            x = entries[i]
            text = en_shown(i)
            w = {'id': word_id('en', text, g, [he_text[k]]), 'text': text, 'rank': order['en'][i], 'accepted': x['en_acc']}
            also = x['he_also'] - set().union(*[set(entries[j]['he_acc']) for j in idx]) - set().union(*[set(m['acc']) for j in idx for m in entries[j].get('he_more') or []])
            if also: w['alsoRight'] = sorted(also)
            other_kind = x.get('kind', set()) - also - set().union(*[set(entries[j]['he_acc']) for j in idx])
            if other_kind: w['otherKind'] = sorted(other_kind)
            if text in say_as: w['sayAs'] = say_as.pop(text)
            seen_en = sorted((x.get('en_seen', set()) - en_accepted) | (x.get('en_form', set()) - set(x['en_acc'])))
            if seen_en: w['seenAs'] = seen_en
            en_words.append(w)
        out['en'].append(dict(g, words=en_words))
        htext = he_shown(k)
        first_is = lambda acc, plain: [plain] + [x for x in acc if x != plain]   # how people write it stands first
        hacc = first_is(sorted(set().union(*[set(entries[i]['he_acc']) for i in idx])), first['he_plain'])
        hrank = min(order['he'][i] for i in idx)
        he_words = [{'id': word_id('he', htext, g, [entries[i]['en_text'] for i in idx]), 'text': htext, 'rank': hrank, 'accepted': hacc}]
        en_right = set().union(*[set(entries[i]['en_acc']) for i in idx])
        def also_english(word):
            keys = spellings(word)
            return sorted({a for i in idx for a, only in entries[i]['en_also'] if not only or only in keys} - en_right)
        if also_english(he_text[k]): he_words[0]['alsoRight'] = also_english(he_text[k])
        made = lambda i: OTHER[he_text[k]] if he_text[k] in OTHER else entries[i].get('he_made', set()) - he_accepted
        seen = sorted(set().union(*[set(entries[i].get('he_seen') or []) | set(entries[i].get('he_form') or []) | made(i) for i in idx]) - set(hacc))
        if seen: he_words[0]['seenAs'] = seen
        # Hebrew synonyms share the group's rank (DEFAULT: they are not ranked on their own).
        for syn in {x['text']: x for i in idx for x in entries[i].get('he_more') or []}.values():
            if syn['text'] != he_text[k]:
                he_words.append({'id': word_id('he', syn['text']), 'text': syn['text'], 'rank': hrank, 'accepted': first_is(syn['acc'], syn['plain'])})
                if also_english(syn['text']): he_words[-1]['alsoRight'] = also_english(syn['text'])
        out['he'].append(dict(g, words=he_words))
    for text in list(say_as):   # a word that got a label since: "iron" is now shown as "iron (noun)"
        same = [w for g in out['en'] for w in g['words'] if w['text'].startswith(text + ' (')]
        if len(same) == 1: same[0]['sayAs'] = say_as.pop(text)
    lost = [w for w in OTHER if w not in he_text.values()]
    if lost: sys.exit('forms.txt: no Hebrew entry is written ' + ', '.join(lost))
    if say_as: sys.exit('say-as.txt: no entry is shown as ' + ', '.join('"%s"' % x for x in say_as))

    source = ('Built by tools/build-dictionary.py from packs/en-he/drills/source/words.txt. Nikkud and inflections: '
              'English Wiktionary via kaikki.org (CC BY-SA 4.0). Frequency ranks: Hermit Dave\'s OpenSubtitles word lists '
              '(CC BY-SA 4.0), and phrases counted in OPUS-100. Shared under CC BY-SA 4.0.')
    for lang, other in (('en', 'he'), ('he', 'en')):
        with open(os.path.join(DRILLS, 'dictionary-%s.json' % lang), 'w', encoding='utf-8') as f:
            f.write('{\n  "language": "%s",\n  "otherLanguage": "%s",\n  "source": %s,\n  "groups": [\n' % (lang, other, json.dumps(source)))
            f.write(',\n'.join('    ' + json.dumps(g, ensure_ascii=False) for g in out[lang]))
            f.write('\n  ]\n}\n')
    n_en = sum(len(g['words']) for g in out['en'])
    print('%d groups, %d English entries, %d Hebrew entries, from %d lines' % (len(keys), n_en, len(keys), len(lines)))
    write_review(len(lines))

def write_review(n):
    parts = ['# Dictionary: entries for a person to check',
             '',
             'Written by `tools/build-dictionary.py`. The spec (3.3 and section 12, Risks) asks for a person to check',
             'the most common few thousand words. These are the places the build could not confirm on its own.',
             'Fix a line in `packs/en-he/drills/source/words.txt` and run the build again.',
             '']
    sections = [('missing', 'Left out: no nikkud or forms in Wiktionary', 'These lines are not in the dictionary yet. Fill in the nikkud by hand (spec: Dicta\'s nikkud model, checked by a person) or choose another Hebrew word.'),
                ('unconfirmed', 'Translation not confirmed by Wiktionary', 'Wiktionary does not list this pair. Most are fine (Wiktionary is incomplete); check the meaning.'),
                ('assembled', 'Nikkud put together word by word', 'Phrases not in Wiktionary as a whole. Check the nikkud of each word (for example construct forms like בֵּית).'),
                ('adjective', 'Adjectives without feminine and plural forms in Wiktionary', 'Left out until their forms are added. Add them after the Hebrew in words.txt, separated by commas: "lazy | adj | עצלן, עצלנית, עצלנים, עצלניות".'),
                ('adjective_hand', 'Adjective forms written by hand', 'Check these extra forms and spellings.'),
                ('forms', 'Adjective forms from forms.txt', 'Feminine and plural forms given by the owner; the masculine plurals there were added by Claude.'),
                ('hand', 'Nikkud written by hand (nikkud.txt)', 'Wiktionary had no nikkud for these, so Claude wrote it. Check each one.'),
                ('choice', 'Several Hebrew spellings to choose from', 'The build picked one; check it is the right word.'),
                ('homograph', 'Another word with the same letters', 'Written with nikkud in words.txt because Wiktionary\'s word with the same letters is a different word, so none of its forms are used. Check the nikkud, and that the forms written in words.txt are complete.'),
                ('otherpos', 'Nikkud from another part of speech', 'Wiktionary has these letters only as another part of speech, so the nikkud comes from there. Usually the same word (שֶׁלִּי is filed as a preposition); check it is not a different word with the same letters. To fix one, write the Hebrew with nikkud in words.txt.'),
                ('answers', 'Extra answers with no past form', 'The build found no past forms for these verbs of answers.txt, so they count only for the infinitive.'),
                ('labels', 'Labels to improve', '')]
    for key, title, note in sections:
        items = review.get(key, [])
        parts += ['## %s (%d)' % (title, len(items)), '', note, ''] + ['- ' + x for x in items] + ['']
    open(REVIEW, 'w', encoding='utf-8').write('\n'.join(parts))
    print('Review list: %s (%s)' % (os.path.relpath(REVIEW, ROOT), ', '.join('%s %d' % (k, len(v)) for k, v in review.items())))

if __name__ == '__main__':
    if len(sys.argv) == 3 and sys.argv[1] == '--download': download(sys.argv[2])
    elif len(sys.argv) == 2: build(sys.argv[1])
    else: print(__doc__)

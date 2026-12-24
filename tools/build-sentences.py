#!/usr/bin/env python3
"""Builds packs/en-he/drills/sentences.json from packs/en-he/drills/source/sentences.txt (spec 3.3,
Sentences and Sentence tags). Every word is tagged with its exact dictionary entry, found in code:
the longest run of words that an entry accepts, left to right. Hebrew words may carry attached
letters (ו, ה, ב, ל, מ, כ, ש), which are stripped to find the entry ("בבית ספר" -> בֵּית סֵפֶר).
A word with several entries needs its label in curly brackets in sentences.txt: "know{a person}".
"Have", "has" and "had" are the entries "I have", "he has" and "I had", unless they help another verb.
The line under each sentence, starting with =, holds its right answers in the other language.
Difficulty is calculated as in docs/drills-data-format.md.

Usage:  python3 tools/build-sentences.py      then   node tools/validate-drills.js
"""
import json, os, re, sys, unicodedata, importlib.util

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DRILLS = os.path.join(ROOT, 'packs', 'en-he', 'drills')
spec = importlib.util.spec_from_file_location('build_dictionary', os.path.join(ROOT, 'tools', 'build-dictionary.py'))
B = importlib.util.module_from_spec(spec); spec.loader.exec_module(B)
normalize = B.normalize

# Words that need no tag: grammar words with no entry of their own, and words that are only sometimes
# a grammar word. One of those with an entry is left untagged by a label with a line, {-}: "did" in
# "Did{-} you sleep?", but not in "I did it". A label may also name the entry of one that has none of its
# own: "לאחי יש{יֵשׁ לוֹ} כלב" ("my brother has a dog").
UNTAGGED = {'en': ['the', 'a', 'an', 'is', 'am', 'are', 'it', 'and', 'in', 'at', 'will', 'do', 'does', 'to', 'of',
                   'have', 'has', 'had', 'did', 'there'],
            'he': ['את', 'של', 'אל', 'יש', 'אין', 'לי', 'לך', 'לו', 'לה', 'לנו', 'לכם', 'להם', 'בי', 'בך', 'בה', 'אליי', 'אליך',
                   'עליי', 'עליך', 'על', 'להפוך', 'צדק', 'בעוד']}
PREFIXES = ['ו', 'ה', 'ב', 'ל', 'מ', 'כ', 'ש', 'וה', 'וב', 'ול', 'ומ', 'וכ', 'וש', 'שה', 'שב', 'של', 'כש', 'מה', 'לה', 'בה', 'כה']
PERSONS = 'לי לך לו לה לנו לכם לכן להם להן'.split()   # after יש and אין: who has it
MAX_WORDS = 4
# Words that may stand between a helper and its verb: "I have never seen him", "Has she called?"
BETWEEN = 'not never ever always already just only also really still finally i you he she it we they'.split()

def difficulty(words, max_rank, tenses, clauses):
    p = 0 if max_rank <= 100 else 1 if max_rank <= 300 else 2 if max_rank <= 1000 else 3
    p += 0 if words <= 5 else 1 if words <= 8 else 2 if words <= 12 else 3
    if any(t != 'present' for t in tenses): p += 1
    p += max(0, clauses - 1)
    return min(5, 1 + p)

def load_dict(lang):
    by_form, rank, by_text = {}, {}, {}
    for g in json.load(open(os.path.join(DRILLS, 'dictionary-%s.json' % lang), encoding='utf-8'))['groups']:
        for w in g['words']:
            rank[w['id']], by_text[w['text']] = w['rank'], w
            w['verbForm'], w['person'], other = g.get('verbForm'), g.get('person'), w.get('seenAs', [])
            # "I have" is found by its verb alone, so that "I have to go" is "I", "have to" and "go".
            for a in w['accepted'] + other:
                if not (w['person'] and a.split(' ')[-1] in other and a not in other): by_form.setdefault(a, []).append(w)
    return by_form, rank, by_text

def fits(entry, hint):
    """Does a label from sentences.txt name this entry: its whole text, or its label in brackets?"""
    return entry['text'] == hint or entry['text'].endswith('(%s)' % hint)

def helps(word, by_form):
    """Is this a verb in its past or its third form, as after a helper ("I have seen him")?"""
    return word != 'got' and any(w['verbForm'] == 'past' or (w['verbForm'] == 'infinitive' and word not in w['accepted'] and not re.search('(s|ing)$', word)) for w in by_form.get(word, []))

def tag(lang, text, hints, by_form, by_text, tenses):
    """[(text as written, entry)], or raises with the problem."""
    raw = re.findall(r"[\w'’֐-׿]+", text)
    toks = [normalize(t) for t in raw]
    tags, i = [], 0
    while i < len(toks):
        hit = None
        # The Hebrew object marker את stays untagged, even though את is also "you".
        if toks[i] == 'את' and lang == 'he': i += 1; continue
        if hints.get(i) == '-':
            if toks[i] not in UNTAGGED[lang]: raise ValueError('"%s" has the label {-} but is not in UNTAGGED' % raw[i])
            i += 1; continue
        for n in range(min(MAX_WORDS, len(toks) - i), 0, -1):
            forms = [' '.join(toks[i:i + n])]
            if lang == 'he': forms += [p_strip for p in PREFIXES if forms[0].startswith(p) for p_strip in [forms[0][len(p):]] if p_strip]
            # "While" is בזמן ש, and the ש is written together with the next word: בזמן שהיא.
            if lang == 'he' and i + n < len(toks) and toks[i + n].startswith('ש'):
                forms = [f + ' ש' for f in forms if f + ' ש' in by_form] or forms
            # הַשָּׁבוּעַ in סוף השבוע ("the weekend"): only where the label names the entry, because
            # היום הראשון ("the first day") is not יום ראשון ("Sunday").
            if lang == 'he' and n > 1 and toks[i + n - 1].startswith('ה') and i + n - 1 in hints:
                forms += [' '.join(f.split(' ')[:-1] + [f.split(' ')[-1][1:]]) for f in forms]
            found = [c for c in (list({w['id']: w for w in by_form.get(f, [])}.values()) for f in forms) if c]
            if found:
                # The word as written comes first. A label picks the entries it names, also from a
                # reading with the attached letters removed: הבן{בֵּן} is ה + בֵּן ("the son"), not
                # the command הָבֵן. A label that names none of them is a mistake in sentences.txt.
                hint, chosen = hints.get(i + n - 1), found[0]
                if hint:
                    named = next((m for m in ([w for w in c if fits(w, hint)] for c in found) if m), None)
                    if not named and n > 1: continue   # "I see{to see}": not the phrase "I see"
                    if not named:
                        raise ValueError('the label {%s} on "%s" fits none of its entries (%s)' % (hint, ' '.join(raw[i:i + n]), ', '.join(w['text'] for c in found for w in c)))
                    chosen = named
                hit = (n, chosen); break
        if not hit:
            if toks[i] not in UNTAGGED[lang]: raise ValueError('"%s" is not in the dictionary' % raw[i])
            if i in hints:
                if hints[i] not in by_text: raise ValueError('the label {%s} on "%s" is no entry' % (hints[i], raw[i]))
                tags.append({'text': raw[i], 'word': by_text[hints[i]]['id']})
            elif toks[i] == 'אין' and i + 1 < len(toks) and toks[i + 1] in PERSONS:
                raise ValueError('"%s %s" is no form of an entry: add {יֵשׁ לִי}, {יֵשׁ לוֹ} or {-} to "%s"' % (raw[i], raw[i + 1], raw[i]))
            i += 1; continue
        n, cands = hit
        # Helper verbs stay untagged, and so do לך "to you" and בי "in me", which are not "go!" and "bye"
        # unless a label says so.
        if n == 1 and i not in hints and toks[i] in {'en': ('do', 'does', 'will', 'is', 'am', 'are'), 'he': ('לך', 'בי')}[lang]:
            i += 1; continue
        # The same spelling as a past form and as another verb form (צחקו): the sentence's tense decides.
        if len(cands) > 1 and all(w['verbForm'] for w in cands):
            want = 'past' if 'past' in tenses else 'infinitive'
            cands = [w for w in cands if w['verbForm'] == want] or cands
        if len(cands) > 1:
            fit = []
            if len(fit) != 1:
                raise ValueError('"%s" has several entries (%s): add one in curly brackets' % (' '.join(raw[i:i + n]), ', '.join(w['text'] for w in cands)))
            cands = fit
        if cands[0]['person'] and lang == 'en' and i not in hints:
            verb = next((t for t in toks[i + n:] if t not in BETWEEN), '')
            if helps(verb, by_form): raise ValueError('"%s" seems to help the verb "%s": add {-}, or {%s} if it does not' % (raw[i], verb, cands[0]['text']))
        tags.append({'text': ' '.join(raw[i:i + n]), 'word': cands[0]['id']})
        i += n
    return tags, len(toks)

def answers_problem(text, lang):
    """What is wrong with a line of right answers, or None. Its brackets must pair up, and it must be
    in the language the sentence is answered in."""
    open_, pair = [], {')': '(', ']': '['}
    for c in text:
        if c in '([': open_.append(c)
        elif c in ')]' and (not open_ or open_.pop() != pair[c]): return 'a bracket that does not match'
    if open_: return 'a bracket that is not closed'
    if re.search('[א-ת]' if lang == 'en' else '[A-Za-z]', text): return 'letters of the wrong language'
    if not text or any(not part.strip() for part in text.split(' / ')): return 'an empty answer'
    return None

def build():
    dicts = {lang: load_dict(lang) for lang in ('en', 'he')}
    out, problems, count = [], [], {'en': 0, 'he': 0}
    for n, line in enumerate(open(os.path.join(DRILLS, 'source', 'sentences.txt'), encoding='utf-8'), 1):
        line = line.split('#')[0].strip()
        if not line: continue
        if line.startswith('='):
            text = re.sub(r'\s+', ' ', line[1:]).strip()
            if not out or 'answers' in out[-1]: problems.append('line %d: right answers without a sentence above them' % n); continue
            wrong = answers_problem(text, 'he' if out[-1]['language'] == 'en' else 'en')
            if wrong: problems.append('line %d (%s): %s' % (n, out[-1]['text'], wrong))
            out[-1]['answers'] = text
            continue
        lang, tenses, clauses, sentence = [x.strip() for x in line.split('|', 3)]
        # Hints: "know{a person}" -> word index 1 gets the label "a person".
        hints, clean, words_before = {}, '', 0
        for part in re.split(r'(\{[^}]*\})', sentence):
            if part.startswith('{'):
                hints[words_before - 1] = unicodedata.normalize('NFC', part[1:-1].strip())
            else:
                clean += part
                words_before = len(re.findall(r"[\w'’֐-׿]+", clean))
        try:
            tags, wc = tag(lang, clean, hints, dicts[lang][0], dicts[lang][2], [t.strip() for t in tenses.split(',')])
        except ValueError as e:
            problems.append('line %d (%s): %s' % (n, clean, e)); continue
        count[lang] += 1
        tl = [t.strip() for t in tenses.split(',')]
        max_rank = max([dicts[lang][1][t['word']] for t in tags] or [0])
        out.append({'id': '%s-s%d' % (lang, count[lang]), 'language': lang, 'text': clean, 'tags': tags,
                    'tenses': tl, 'clauses': int(clauses), 'difficulty': difficulty(wc, max_rank, tl, int(clauses))})
    problems += ['"%s" has no right answers: add them on the next line, after =' % s['text'] for s in out if 'answers' not in s]
    if problems:
        print('\n'.join(problems)); sys.exit('%d sentence(s) could not be tagged' % len(problems))
    with open(os.path.join(DRILLS, 'sentences.json'), 'w', encoding='utf-8') as f:
        f.write('{\n  "untaggedWords": %s,\n  "sentences": [\n' % json.dumps(UNTAGGED, ensure_ascii=False))
        f.write(',\n'.join('    ' + json.dumps(s, ensure_ascii=False) for s in out))
        f.write('\n  ]\n}\n')
    print('%d sentences (%d English, %d Hebrew)' % (len(out), count['en'], count['he']))

if __name__ == '__main__': build()

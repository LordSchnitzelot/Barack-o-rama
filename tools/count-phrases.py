#!/usr/bin/env python3
"""Counts how often people really say each English phrase of the dictionary ("good morning", "to get over").
Its frequency rank (spec 3.3) comes from this count, because a phrase is much rarer than its words.

Usage:  python3 tools/count-phrases.py LINES.txt      a text file with one subtitle line on each line
It writes packs/en-he/drills/source/phrase-counts.txt, which tools/build-dictionary.py reads. For new phrases in
words.txt: build the dictionary, run this, and build again.

The counts in that file come from the one million English lines of OPUS-100 en-he, which are mostly film and TV
subtitles (https://huggingface.co/datasets/Helsinki-NLP/opus-100, file en-he/train-00000-of-00001.parquet).
"""
import collections, json, os, re, sys

DRILLS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'packs', 'en-he', 'drills')
SHORT = [(r"\bcan't\b", 'can not'), (r"\bwon't\b", 'will not'), (r"n't\b", ' not'), (r"'m\b", ' am'), (r"'re\b", ' are'),
         (r"'s\b", ' is'), (r"'ll\b", ' will'), (r"'ve\b", ' have'), (r"'d\b", ' would')]
# "Turn it off" is "to turn off" too, and "changed his mind" is "changed your mind".
SPLIT = {'up', 'down', 'on', 'off', 'out', 'back', 'away', 'over', 'in', 'around'}
OBJECTS = ['me', 'you', 'him', 'her', 'it', 'us', 'them', 'this', 'that']
OWNERS = ['my', 'your', 'his', 'her', 'its', 'our', 'their']


def words_of(text):
    text = text.lower().replace('’', "'")
    for a, b in SHORT: text = re.sub(a, b, text)
    return re.findall(r'[a-z]+', text)


def ways(phrase, pos):
    """The phrase as it can be said: its words, and with something in the middle."""
    t = words_of(phrase); out = {tuple(t)}
    if pos == 'verb' and len(t) == 2 and t[1] in SPLIT and not t[0].startswith(('get', 'got')): # "get you out" is another meaning
        out |= {(t[0], o, t[1]) for o in OBJECTS}
    if 'your' in t[1:]: out |= {tuple(o if w == 'your' else w for w in t) for o in OWNERS}
    return out


def main(corpus):
    phrases = {}
    for g in json.load(open(os.path.join(DRILLS, 'dictionary-en.json'), encoding='utf-8'))['groups']:
        for w in g['words']:
            shown = re.sub(r'\s*\([^)]*\)', '', w['text']) # the answers have no apostrophes: "dont worry"
            for f in w['accepted'] + w.get('seenAs', []):
                said = shown if f == shown.lower().replace("'", '') else f
                if ' ' in f and not f.startswith('to '): phrases.setdefault(f, set()).update(ways(said, g['pos']))
    wanted = {w for s in phrases.values() for w in s}
    longest, seen, total = max(map(len, wanted)), collections.Counter(), 0
    for line in open(corpus, encoding='utf-8'):
        total += len(re.findall(r'[a-z]+', line.lower()))
        t = words_of(line)
        for n in range(2, longest + 1):
            for i in range(len(t) - n + 1):
                if (x := tuple(t[i:i + n])) in wanted: seen[x] += 1
    with open(os.path.join(DRILLS, 'source', 'phrase-counts.txt'), 'w', encoding='utf-8') as out:
        out.write('# How often each English phrase is said in one million subtitle lines, for its frequency rank.\n'
                  '# Written by tools/count-phrases.py; do not edit by hand.\n')
        out.write('all words | %d\n' % total)
        for f in sorted(phrases): out.write('%s | %d\n' % (f, sum(seen[x] for x in phrases[f])))
    print(len(phrases), 'phrases,', total, 'words')


if __name__ == '__main__':
    if len(sys.argv) == 2: main(sys.argv[1])
    else: print(__doc__)

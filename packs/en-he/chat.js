/* The words of the tutor's sentences: how the app finds and translates them by itself, in code
   (dictionary.js; spec 3.2, Linking chat words to the dictionary). A tapped word gets its translation from
   the dictionary. This file has the little that the dictionary leaves out, written by hand. Part of the
   English-for-Hebrew-speakers pack. Lists are words with a space between them.

   What the small words mean:
     small     grammar words that are no dictionary entries, because Hebrew writes them together with the next
               word, or shows them in the verb. With ^ before it, only at the start of a sentence. Several
               meanings are separated by a comma: the one that is in the sentence's translation is shown first
     none      words that Hebrew does not say at all
     also      grammar words with more uses than the one in the dictionary. These are shown after it
     forms     forms of a word that the dictionary does not list, and the form that it does
     more, most, not, will   how to say "heavier", "heaviest", "couldn't" and "I'll" with the dictionary's word (X)
     quiet     kinds of words that are not underlined in a sentence. They can be tapped, too
     quietForms   more words that are not underlined
     foreign   letters of the learner's own language: such a word needs no translation
     loose     words that a whole translation may leave out: "the old one" is הישן, "half past two" is שתיים וחצי, "poor thing" is מסכנה
     names     dictionary words that are also somebody's name: "my friend Mark" is not סימן. nameWords: such words that
               may begin a sentence as themselves, too ("Hope is important"). nameThen: what follows a name there
     language  a language that is nearly always meant, also before a noun: "an English lesson"
     vague     the brackets of an entry name what it goes with: "I wear glasses" is "to wear (glasses)", and "the trunk of the
               car" is "trunk (of a car)". These nouns say nothing there. notThis: brackets with this word say what is not
               meant. someone: "it worries me" is "to worry (trouble someone)"
     person    the end of the label of an entry that is only said about a person: "you are right" is אתה צודק, and "that is
               right" is זה נכון. things: words for something, not somebody. between: what may stand between "are" and "right"
     owner     what "my" and "your" put at the end of a Hebrew noun: אחותי, אחותך, and ילדיו for "his children"
     verbAttached   the letters that may be written together with a verb. The others stand only before other words
     itself    labels of verbs that a thing does by itself, with no word after them: "the bank opens at nine" is נפתח, and
               "I open the door" is פותח
     travel    the start of the label of "go" when it is לנסוע: it is, before the name of a place ("we go to Eilat")

   What a word is in its sentence:
     do        the verb that only helps another verb in "Do you like it?" and "I do not know". asks: words that
               begin a question ("who" does not: "Who did this?"); subjects: who may follow it there; helpers:
               when one of these comes before it, it is a real verb: "What should we do?"
     inside    what may stand inside a phrase, as in "give it up": a word for somebody or something, or one that
               begins a name for it ("turn the light on"), with at most this many words after it
     closes    small words that end such a phrase whatever comes next. The others are often the start of something
               else ("I read the book on Monday"), so they end it only when the sentence stops there, or with one
               of the words in "then" after them
     goesOn    words after the small word that show it is no part of a phrase: "put it on the table"
     notPhrase two words that are no phrase after these words: "what kind of music" is not "kind of nice"
     alone     phrases only when nothing follows: "I see." is not "I see a bird", and "I mean, …" is not "I mean it"
     noObject  phrases that are none before "a", "my" and the like, or before one of the words in "trips": "go on a trip", "go
               on vacation" and "I went on Monday" are not "go on", להמשיך
     of        words that are "of somebody" before a noun, and otherwise the person: "her heart", "with her"
     before    what may stand before a word, by its kind. It decides between two entries with the same spelling
               ("sound") when the translation of the sentence does not
                 base       a plain verb follows, so "I want to thank you" is not the phrase "thank you"
                 verb       more words that may stand before a verb
                 third      words before a verb with -s
                 noun, adjective   words before a noun, and before an adjective
                 like       "sounds like fun": what comes next is כמו, not a verb
                 notAmount  never before a word for an amount: "the most" is הכי, and "most people" is רוב
     after     what may stand after a word, by its kind: "most of them" */
export default {
  small: {
    the: 'הַ־', and: 'וְ־', in: 'בְּ־', at: 'בְּ־', to: 'לְ־, אֶל', of: 'שֶׁל', it: 'זֶה, הוּא, הִיא', onto: 'עַל, אֶל',
    will: 'עָתִיד (כְּמוֹ: אֵלֵךְ)', would: 'הָיָה… (כְּמוֹ: הָיִיתִי הוֹלֵךְ)', shall: 'הַצָּעָה (כְּמוֹ: נֵלֵךְ?)', oh: 'אָה', oclock: 'שָׁעָה (כְּמוֹ: בְּשָׁעָה חָמֵשׁ)',
    'would like': 'הָיָה רוֹצֶה (בְּנִימוּס)', 'would you like': 'תִּרְצֶה (בְּנִימוּס)', 'used to': 'פַּעַם (בֶּעָבָר), רָגִיל לְ־',
    'there is': 'יֵשׁ', 'there are': 'יֵשׁ', 'there was': 'הָיָה', 'there were': 'הָיוּ', 'there will be': 'יִהְיֶה', '^is there': 'יֵשׁ', '^are there': 'יֵשׁ', '^was there': 'הָיָה', '^were there': 'הָיוּ',
    'there is not': 'אֵין', 'there are not': 'אֵין', '^is not there': 'אֵין', '^are not there': 'אֵין', 'there was not': 'לֹא הָיָה', 'there were not': 'לֹא הָיוּ',
  },
  none: 'a an',
  also: {
    'you (one person)': 'אַתְּ, אַתֶּם, אוֹתְךָ, לְךָ', 'you (several people)': 'אַתָּה, אַתְּ, אֶתְכֶם, לָכֶם', 'your (one person)': 'שֶׁלָּכֶם', 'your (several people)': 'שֶׁלְּךָ',
    me: 'לִי', him: 'לוֹ', 'her (object)': 'לָהּ, שֶׁלָּהּ', 'her (possessive)': 'אוֹתָהּ, לָהּ', us: 'לָנוּ', them: 'לָהֶם', that: 'זֶה, שֶׁ־', no: 'אֵין, שׁוּם', some: 'קְצָת',
    'few': 'כַּמָּה', here: 'הִנֵּה', out: 'בַּחוּץ', might: 'אוּלַי', 'may (possibly)': 'אוּלַי, מֻתָּר, אֶפְשָׁר',
    as: 'כְּמוֹ, כְּשֶׁ־', 'on (on top of)': 'בְּ־', by: 'לְיַד, בְּ־', for: 'לְ־', from: 'מִ־', than: 'מִ־',
  },
  forms: { been: 'be', being: 'be' },
  more: 'X יוֹתֵר', most: 'הֲכִי X', not: 'לֹא X', will: 'X (בֶּעָתִיד)',
  quiet: 'pronoun determiner preposition conjunction question',
  quietForms: 'am is are was were be been being not most least',
  foreign: /[א-ת]/,
  loose: 'one ones own past thing things',
  names: 'mark bill rose sue pearl ray rob drew grant hunter chase angel penny cliff rich gene melody miss', nameWords: 'hope joy faith dawn', nameThen: 'is was has had and',
  language: 'english',
  vague: 'noun verb past tense person people thing things way kind part', notThis: 'not', someone: 'me you him her us them someone somebody everyone everybody',
  person: 'of a person', things: 'it this that these those what something anything nothing everything', between: 'not so very really too also probably completely totally absolutely quite pretty always never still just',
  verbAttached: 'ו ש וש כש',
  itself: 'become open, become closed, become broken, come to an end, be on fire, feel pain',
  travel: 'by car',
  owner: 'י ך ו ה נו כם כן ם ן יך יו יה ינו יכם יהם',

  do: { forms: 'do does did', asks: 'what where when why how which whom', subjects: 'you we they i he she', helpers: 'will would can could should must may might shall is are was were am have has had to' },
  inside: { objects: 'it him her them me you us this that these those everything something everyone someone myself yourself himself herself ourselves themselves', starts: 'the a an my your his our their its this that these those some', words: 2 },
  closes: 'up down out off away back over',
  then: 'and or but so because when if before after while until please now again then today tomorrow tonight yesterday for to at with',
  goesOn: 'the a an my your his her our their this that these those some any every each of which whom',
  notPhrase: { 'kind of': 'what which this that a any some every each no one same other another right new different favorite' },
  alone: 'I see, I mean',
  noObject: 'go on, goes on, going on, went on, gone on', trips: 'vacation holiday holidays tour strike record foot monday tuesday wednesday thursday friday saturday sunday',
  of: 'her',
  before: {
    base: 'to will would can could should must may might do does did not i you we they who',
    verb: 'never always also just please and or',
    third: 'he she it that this who which what everything something nothing everyone someone nobody',
    noun: 'a an the my your his her our their its this that these those some any no every another each of for in on at with from by about whose first last next one two three new good many much more need needs needed want wants wanted',
    adjective: 'am is are was were be been very so too really pretty quite how feel feels felt look looks looked sound sounds sounded seem seems get gets got more most less least',
    like: 'look looks looked sound sounds sounded feel feels felt taste tastes smell smells be is are was just more',
    notAmount: 'the a an my your his her our their',
  },
  after: { determiner: 'of' },
};

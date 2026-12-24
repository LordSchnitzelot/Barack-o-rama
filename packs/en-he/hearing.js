/* How speech recognition may write what the learner said, so an answer is not marked wrong for the
   way it was written down (answers.js uses this). Part of the English-for-Hebrew-speakers pack.

   For each language:
     same      groups of words that sound the same, or one word with two spellings. A comma separates
               the groups. Only real twins belong here: words the learner could mix up by mistake
               (live and leave, ship and sheep) must stay apart.
     write     short forms and what they stand for; several readings are separated by "/"
     numbers   digits and the words they stand for
     fillers   sounds that are not part of an answer
     subjects  words that may stand before a past verb: "he went" for הָלַךְ
     asked     the words for "you", which everyday speech leaves out of a question: שותה יין? for
               "Do you drink wine?". The first one is in the stored answers of every such question
     articles  words ignored at the start of a one-word answer: "a dog" for כֶּלֶב
     the       the word or letter for "the": a one-word answer is asked for without it
     infinitive  the word before a verb: "to help" is the verb, not the noun "help"
     small     the words for "a" and "the", and the word that comes with "the" (את): a sentence that is
               right but for these is wrong for certain
     some      words for "some" that everyday speech adds to a sentence (ראיתי איזה סרט)
     pointing  words that keep their "the" in that check: "ספר זה" is another way to say "הספר הזה"
     attached  letters written together with the next word (Hebrew), to find a word inside a sentence
     links     small words that may follow a verb or an adjective that was asked for alone: "to talk to" for
               לדבר, "מוכן ל" for "ready"
     of        the one that may follow any word: "a piece of" for חתיכה
     objects   words for "someone" and "something" after a verb: "to help someone" for לעזור
     another   pairs that are a word of their own, so the small word is not ignored: "to put on" is not
               "to put". A pair that is in the dictionary ("to look for") need not be listed
     passive   what a past verb looks like when nobody says who did it (מוזמן or נסגר for "invited" and
               "closed"): the right verb, but not the form that is asked for. The root letters stand in
               round brackets; then what the verb itself has before them (הזמין) and after them (קנה)
     ends      endings of those forms
     silent    letters that are not counted when two such roots are compared
     finals    letters with another shape at the end of a word
     vowels    letters that may be left out inside a word, when that is not another word (חיכיתי, חכיתי)
     grown     endings of a word's forms, to know a form that is not in the dictionary ("goed")
     helpers   "has" and "had": a short form is one of them only before another verb. "He's gone" is "he has gone",
               but "he's a dog" is never "he has a dog". The next three are for finding that verb:
     between   words that may stand before it: "has not gone", "has she gone?"
     third     "been", verbs whose form after a helper is like the first one ("has come"), and "had better"
     notThird  endings of the forms that never come after a helper: "has plans", "has training"
     asks      words before a helper in a question, where somebody stands between it and the verb: "How has
               your day been?"
     owns      the one verb that makes no helper of it: "I have got a dog" is "I have a dog"

   The "same" groups were made from pronunciation lists (CMUdict, and Wiktionary's nikkud), then
   chosen by hand. */
export default {
  en: {
    same: 'a ay, ad add, air heir, aisle isle, all awl, alter altar, an ann, aunt ant, ball bawl, band banned, base bass, ' +
      'be b bee, bear bare, been bin, blew blue, blonde blond, board bored, break brake, but butt, by bye buy, calm com, ' +
      'cell sell, cent sent scent, check cheque, close clothes, council counsel, course coarse, day de, days daze, dear deer, ' +
      'desert dessert, die dye, died dyed, do due dew, doctor dr, dual duel, effect affect, eight ate, eye i aye, fair fare, ' +
      'few phew, fill phil, flea flee, flew flu, flour flower, for four fore, forth fourth, gate gait, great grate, ' +
      'guest guessed, gym jim, hair hare, hall haul, hear here, heard herd, heart hart, hey hay, hi high, hide hyde, him hymn, ' +
      'higher hire, hole whole, hour our, hours ours, in inn, key ki, kernel colonel, knee ni, knew new, knight night, ' +
      'knight nite, knot not, know no, knows nose, law la, lead led, leased least, lesson lessen, loan lone, made maid, ' +
      'mail male, main mane, manner manor, marry mary merry, me mi, meat meet, medal meddle, missed mist, mister mr, ' +
      'misses mrs missus, moose mousse, more moore, morning mourning, need knead, none nun, oh o owe, one won, or oar, ' +
      'page paige, pair pear pare, pale pail, past passed, pause paws, pay pei, peace piece, pi pie, plane plain, pole poll, ' +
      'poor pour, pray prey, principal principle, queue cue q, rain reign, raise rays, rap wrap, read red, read reed, ' +
      'real reel, ring wring, road rode, role roll, root route, rose rows, row roe, sail sale, saint st, scene seen, sea see c, ' +
      'seas sees, sense cents, sight site, size sighs, slay sleigh, so sew sow, some sum, son sun, soul sole, stair stare, ' +
      'stairs stares, steal steel, story storey, straight strait, street st, suite sweet, tail tale, tea t tee, their there, ' +
      'threw through, throne thrown, tide tied, tie thai, time thyme, to too two, toe tow, told tolled, wade weighed, wait weight, ' +
      'war wore, warn worn, waste waist, way weigh, we wee, weak week, wear where, weather whether, web webb, which witch, ' +
      'whine wine, who hoo, who\'s whose, why y, woe whoa, wood would, write right, yay yea, you u, ' +
      'seize sees seas, berry bury, gene jean, shown shone, steak stake, packed pact, coal cole, sink sync, ' +
      'carry kerry carrie, aide aid, corps core, cereal serial, lane lain, heel heal, sunny sonny, vein vain vane, ' +
      'cellar seller, bazaar bizarre, cane cain, profit prophet, dough doe, peer pier, fairy ferry, idol idle, ' +
      'shoe shoo, maize maze, grown groan, capital capitol, bore boar, check cheque czech, hostile hostel, ' +
      'reigned rained reined, mini minnie, forest forrest, overdo overdue, earn urn, ensure insure, ensured insured, ' +
      'wrung rung, shoot chute, allowed aloud, bread bred, cast caste, versus vs, cord chord, toad towed, sore soar, ' +
      'finish finnish, pain pane, socks sox, gauge gage, road rode rowed, very vary, beats beets, lightning lightening, ' +
      'knit nit, horse hoarse, fur fir, faint feint, cheap cheep, birth berth, veil vale, tax tacks, sundae sunday, ' +
      'peel peal, patience patients, muscle mussel, liar lyre, leak leek, jam jamb, ' +
      'holy wholly holey, guilt gilt, freeze frees, find fined, phase faze, currant current, cite sight site, ' +
      'cash cache, bust bussed, boulder bolder, border boarder, bite byte, bell belle, beat beet, beach beech, ' +
      'seed cede, tense tents, taught taut, tear tier, team teem, ' +
      'flew flu flue, complement compliment, choose chews, carrot karat carat, ' +
      'warrior worrier, tough tuff, sword soared, stayed staid, seam seem, rough ruff, praise prays preys, pleas please, ' +
      'missile missal, mince mints, mall maul, load lode, earnest ernest, bad bade, ass arse, whale wail, ' +
      'ceiling sealing, draft draught, bald bawled, symbol cymbal, instance instants, bow beau bough, ' +
      /* one word, two spellings */
      'cause cuz, madam madame, till til, marvelous marvellous, mustache moustache, judgment judgement, rumor rumour, ' +
      'rumors rumours, harbor harbour, counselor counsellor, inquiry enquiry, mold mould, traveler traveller, ' +
      'phony phoney, meter metre, tire tyre, curb kerb, jail gaol, guise guys, cruise crews cruz, liter litre, ' +
      'dialog dialogue, airplane aeroplane, skeptical sceptical, kilometer kilometre, odor odour, savior saviour, ' +
      'vapor vapour, criticize criticise, criticized criticised, memorize memorise, memorized memorised, ' +
      'summarize summarise, summarized summarised, emphasize emphasise, emphasized emphasised, symbolize symbolise, ' +
      'utilize utilise, utilized utilised, visualize visualise, visualized visualised, publicize publicise, ' +
      'publicized publicised, idolize idolise, idolized idolised, penalize penalise, penalized penalised, ' +
      'minimize minimise, minimized minimised, organization organisation, civilization civilisation, ' +
      'quarreled quarrelled, enroll enrol, offense offence, mommy mummy, favorable favourable, favored favoured, ' +
      'colored coloured, humorous humourous, counseled counselled, dialed dialled, focused focussed, ' +
      'benefited benefitted, worshiped worshipped, kidnapped kidnaped, mrs missus missis, ' +
      'apologize apologise, apologized apologised, behavior behaviour, canceled cancelled, center centre, color colour, ' +
      'cozy cosy, defense defence, favor favour, favorite favourite, flavor flavour, gray grey, grandad granddad, honor honour, ' +
      'humor humour, jewelry jewellery, labor labour, license licence, mom mum, neighbor neighbour, neighbors neighbours, ' +
      'neighborhood neighbourhood, ok okay k, organize organise, organized organised, pajamas pyjamas, practice practise, ' +
      'practiced practised, program programme, realize realise, realized realised, recognize recognise, ' +
      'recognized recognised, theater theatre, traveled travelled, traveling travelling, tv television, whiskey whisky, ' +
      'yeah yes yep',
    write: {
      "i'm": 'i am', im: 'i am', "can't": 'can not', cant: 'can not', cannot: 'can not', "won't": 'will not', wont: 'will not', dont: 'do not',
      doesnt: 'does not', didnt: 'did not', isnt: 'is not', arent: 'are not', wasnt: 'was not', werent: 'were not', "ain't": 'is not/am not',
      ive: 'i have', "let's": 'let us', lets: 'let us/lets', gonna: 'going to', wanna: 'want to', gotta: 'have got to/got to', outta: 'out of', lotta: 'lot of', ya: 'you', gimme: 'give me', lemme: 'let me',
      dunno: 'do not know', kinda: 'kind of', "y'all": 'you all', "'cause": 'because', cuz: 'because', "it's": 'it is/it has/its', its: 'its/it is',
      alright: 'all right', everyday: 'every day/everyday', anymore: 'any more/anymore', awhile: 'a while', alot: 'a lot',
      "we'll": 'we will/wheel', "he'll": 'he will/heel', "you're": 'you are/your', your: 'your/you are', "they're": 'they are/their', "we're": 'we are/were', whats: 'what is', thats: 'that is',
      "he's": 'he is/he has', "she's": 'she is/she has', "that's": 'that is/that has', "there's": 'there is/there has', "here's": 'here is',
      "what's": 'what is/what has', "who's": 'who is/who has', "where's": 'where is/where has', "how's": 'how is/how has', "when's": 'when is',
    },
    /* Endings of short forms: he's -> he is, he has, or "his friend's". */
    endings: { "n't": ' not', "'re": ' are', "'ve": ' have', "'ll": ' will', "'d": ' would/ had/ did', "'s": ' is/ has/s', "'m": ' am' },
    numbers: {
      0: 'zero', 1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six', 7: 'seven', 8: 'eight', 9: 'nine', 10: 'ten', 11: 'eleven', 12: 'twelve',
      13: 'thirteen', 14: 'fourteen', 15: 'fifteen', 16: 'sixteen', 17: 'seventeen', 18: 'eighteen', 19: 'nineteen', 20: 'twenty', 30: 'thirty', 40: 'forty',
      50: 'fifty', 60: 'sixty', 70: 'seventy', 80: 'eighty', 90: 'ninety', 100: 'hundred/one hundred/a hundred', 1000: 'thousand/one thousand/a thousand',
      1000000: 'million/one million/a million', 1000000000: 'billion/one billion/a billion', '1st': 'first', '2nd': 'second', '3rd': 'third', '4th': 'fourth',
      '5th': 'fifth', '6th': 'sixth', '7th': 'seventh', '8th': 'eighth', '9th': 'ninth', '10th': 'tenth', '1/2': 'half/a half/one half', '½': 'half/a half/one half', '%': 'percent', $: 'dollar',
    },
    fillers: 'um uh umm uhm erm hmm mm mhm',
    subjects: 'i you he she it we they',
    articles: 'a an',
    the: 'the',
    infinitive: 'to',
    small: 'a an the',
    links: 'to at for with about of on in from against',
    of: 'of',
    objects: 'someone somebody something anyone anybody anything',
    another: 'put on, take on, take in, take for, try on, get on, get in, get at, get to, get with, get of, get about, go on, ' +
      'go in, go for, go at, go about, carry on, hold on, hang on, move on, move in, come on, come in, come at, come about, ' +
      'keep on, keep at, keep to, keep from, pass on, pass for, turn on, turn in, call for, call on, call in, look for, look on, ' +
      'look to, look about, see to, see about, ask for, stand for, fall for, bring in, bring on, bring about, break in, ' +
      'break with, give in, let in, let on, let of, pick on, pick at, settle for, set in, set on, set about, set to, sign in, ' +
      'sign on, sign for, check in, catch on, fill in, hand in, kick in, throw in, drop in, fit in, cut in, pull in, log in, ' +
      'log on, trade in, cash in, tune in, pitch in, close in, sink in, step in, deal in, care for, provide for, answer for, ' +
      'account for, wait on, tell on, hit on, feel for, grow on, count on, used to, sick of, kind of, sort of',
    grown: 'ing ed d es s er est',
    helpers: 'has had',
    between: 'not never ever always already just only also really still finally i you he she it we they',
    third: 'been come become overcome run better',
    notThird: 's ing',
    asks: 'what where when why how long often much',
    owns: 'got',
  },
  he: {
    same: 'לא לו, אני עני, אתה עתה, על אל, עליי עלי אליי אלי, עליו אליו, עליה אליה, עליך אליך, עלינו אלינו, עליהם אליהם, כן קן, ' +
      'כל כול קול, עם אם, אז עז, אותו אוטו, כמה קמה, אף עף, קרה קרא, קורה קורא, קרו קראו, מחר מכר, בא בה, בת באת, נורא נורה, ' +
      'עזרה עזרא, ראה רעה, ידע ידה, מן מין, אח אך, בנו באנו, הודעה הודאה, עבד אבד, עבדה אבדה, עבדו אבדו, עובד אובד, עובדת אובדת, ' +
      'עובדים אובדים, ארוך ערוך, שמע שמה, אור עור, צבע צבא, קלה כלה, מסע משא, ענה אנא אנה, מערב מארב, איטי איתי אתי, עט את עת, ' +
      'אמצע אמצא, טופס תופס, סערה שערה, נשא נסע, נשאה נסעה, נשאו נסעו, נשאתי נסעתי, ניסה ניסע, ענו אנו, נעים נאים, טעים תאים, שיער שער, ' +
      'מצא מצה, תיק טיק, לחכות לחקות, מחכה מחקה, חיכה חיקה, חיכתה חיקתה, חכה חקה, לראות לירות, קר כר, אביב אביו, תבע טבע, שר סר, ' +
      'שותה שוטה, שמח סמח, כאילו כאלו, אלה אלא, סם שם, צו צב, אלים עלים, להעיר להאיר, רקע ריקה, סמך שמח, סמכתי שמחתי, סמכה שמחה, ' +
      'קרע קרא קרה, קרעה קראה, קרעו קראו, קרעתי קראתי, קרעת קראת, קרענו קראנו, תקרה תקרא, לח לך, לחי לכי, אדים עדים, אסר עשר, ' +
      'בחירה בכירה, בחירות בכירות, ' +
      /* one word, two spellings */
      'אמא אימא, הכל הכול, מאוד מאד, עכשיו עכשו, אישה אשה, אשתו אישתו, אשתי אישתי, מילה מלה, מילים מלים, מיטה מטה, מוח מח, כוח כח, ' +
      'נוח נח, צהריים צהרים, שתיים שתים, שניים שנים, כיסא כסא כיסה, כיתה כתה, תוכנית תכנית, אמיתי אמתי, אמיתית אמתית, ציפור צפור, ' +
      'מוזיקה מוסיקה, תיאטרון תאטרון, תיאוריה תאוריה, דוגמה דוגמא, סבא סבה, סבתא סבתה, אכפת איכפת, תכף תיכף, שירותים שרותים, ' +
      'שיעור שעור, ניקיון נקיון, ניסיון נסיון, זיכרון זכרון, ביטחון בטחון, איתנו אתנו, איתך אתך, איתו אתו, איתם אתם, חוכמה חכמה, ' +
      'תיכנס תכנס, תיכנסי תכנסי, תיכנסו תכנסו, תישאר תשאר, תישארי תשארי, תישארו תשארו, ניפגש נפגש, להיכנס להכנס, עיפרון עפרון, ' +
      'קיבלתי קבלתי, איבדתי אבדתי, סיפרה ספרה, כולם כלם, חיה חייה, אוקיי אוקי, טלפון טלפן, מזוודה מזודה, מטריה מטרייה, גלידה גלידא, ' +
      'אימי אמי, אפילו אפלו, פתאום פתאם, עיתון עתון, מיליון מליון, פתרון פיתרון, רצפה ריצפה, הנה הינה, יחדיו יחדו, ניצחה נצחה, ' +
      'תכנן תיכנן, שכנע שיכנע, פספס פיספס, בזבז ביזבז, גלגל גילגל, זעזע זיעזע, צלצל צילצל, לבוא לבא, תבוא תבא, לאכול לאכל, ' +
      'מדי מידי, להישאר להשאר, להיזכר להזכר, להיפרד להפרד, להיפגש להפגש, להיפטר להפטר, ' +
      'להיכנע להכנע, תהיה תיהיה, תראה תיראה, תראי תיראי, תראו תיראו, תשמע תישמע, תשמעי תישמעי, תשמעו תישמעו, תפתח תיפתח, ' +
      'תפתחי תיפתחי, תפתחו תיפתחו',
    write: { ככ: 'כל כך', כלכך: 'כל כך', בדכ: 'בדרך כלל', אחכ: 'אחר כך', אחהצ: 'אחר הצהריים', לפנהצ: 'לפני הצהריים', ביהס: 'בית הספר', לביהס: 'לבית הספר', בביהס: 'בבית הספר', מביהס: 'מבית הספר', ביהח: 'בית החולים',
      לביהח: 'לבית החולים', בביהח: 'בבית החולים', מביהח: 'מבית החולים', סופש: 'סוף שבוע', הסופש: 'סוף השבוע', בסופש: 'בסוף השבוע/בסוף שבוע',
      לסופש: 'לסוף השבוע/לסוף שבוע', סופשבוע: 'סוף שבוע', הסופשבוע: 'סוף השבוע', בסופשבוע: 'בסוף השבוע/בסוף שבוע', לסופשבוע: 'לסוף השבוע/לסוף שבוע',
      /* the bookish "not", which has the person inside */
      אינני: 'אני לא', איני: 'אני לא', אינך: 'אתה לא/את לא', איננו: 'אנחנו לא/הוא לא/לא', אינו: 'הוא לא/לא', אינה: 'היא לא/לא', איננה: 'היא לא/לא',
      אינם: 'הם לא/לא', אינן: 'הן לא/לא', אינכם: 'אתם לא', אינכן: 'אתן לא',
      בנאדם: 'בן אדם', הבנאדם: 'הבן אדם', הזאתי: 'הזאת', זאתי: 'זאת',
      'או קיי': 'אוקיי', 'או קי': 'אוקיי', ok: 'אוקיי', okay: 'אוקיי' },
    numbers: {
      0: 'אפס', 1: 'אחת/אחד', 2: 'שתיים/שניים/שני/שתי', 3: 'שלוש/שלושה', 4: 'ארבע/ארבעה', 5: 'חמש/חמישה', 6: 'שש/שישה', 7: 'שבע/שבעה', 8: 'שמונה', 9: 'תשע/תשעה',
      10: 'עשר/עשרה', 11: 'אחת עשרה/אחד עשר', 12: 'שתים עשרה/שנים עשר',
      13: 'שלוש עשרה/שלושה עשר', 14: 'ארבע עשרה/ארבעה עשר', 15: 'חמש עשרה/חמישה עשר', 16: 'שש עשרה/שישה עשר', 17: 'שבע עשרה/שבעה עשר',
      18: 'שמונה עשרה/שמונה עשר', 19: 'תשע עשרה/תשעה עשר', 20: 'עשרים', 30: 'שלושים', 40: 'ארבעים', 50: 'חמישים', 60: 'שישים', 70: 'שבעים',
      80: 'שמונים', 90: 'תשעים', 100: 'מאה', 1000: 'אלף', 1000000: 'מיליון', 1000000000: 'מיליארד', '½': 'חצי', '1/2': 'חצי', '%': 'אחוז', $: 'דולר',
    },
    fillers: 'אממ אהה אמממ',
    subjects: 'אני אתה את הוא היא אנחנו אנו אתם אתן הם הן זה',
    asked: 'אתה את אתם אתן',
    the: 'ה',
    small: 'את',
    links: 'ל ב מ ש כ את על עם אל של נגד אחרי',
    of: 'של',
    objects: 'מישהו מישהי משהו',
    another: 'לעבור על, לעמוד על, לרדת על, ללכת על',
    passive: [['מו(..?.?)', 'ה'], ['הו(..?.?)', 'ה'], ['מ(.)ו(..?.)'], ['(.)ו(..)'], ['(..)ו(.)'], ['(..)וי', '', 'ה'], ['נ(...)']],
    ends: 'ת ה ים ות ו תי נו תם תן',
    silent: 'ו י',
    finals: 'םמ ןנ ץצ ףפ ךכ',
    some: 'איזה איזו איזשהו איזושהי',
    pointing: 'הזה הזאת הזו האלה האלו ההוא ההיא ההם ההן',
    attached: 'ו ה ב ל מ כ ש וה וב ול ומ וש שה שב של כש מה',
    vowels: 'י',
  },
};

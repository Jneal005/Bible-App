"""Makes the file behind the Dictionary: what each word of the King James Bible means, and who its people and places are.

It is kept in the repository (words/dictionary.json.gz), so the site never depends on these downloads. Run this only to refresh it:
    python build_dictionary.py
SOURCES   WordNet 3.1, Princeton University (free to use, with its notice), from the npm package wordnet-db: today's English
          Easton's Bible Dictionary 1897, Smith's Bible Dictionary 1863 and Hitchcock's Bible Names 1874 (all public domain),
          as prepared at huggingface.co/datasets/JWBickel/BibleDictionaries
The old meanings of King James words (app/words.py) are added by build_db.py, because they are written by hand.
"""
import gzip
import io
import json
import re
import sqlite3
import tarfile
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import quote

import httpx

ROOT = Path(__file__).parent
WORDNET = "https://registry.npmjs.org/wordnet-db/-/wordnet-db-3.1.14.tgz"
BIBLE = "https://huggingface.co/datasets/JWBickel/BibleDictionaries/resolve/main/"
WORD = re.compile(r"[A-Za-z\u00c6\u00e6]+(?:-[A-Za-z]+)*")
PARTS = {"noun": "noun", "verb": "verb", "adj": "adjective", "adv": "adverb"}
RUDE = {"obscenity", "vulgarism", "dirty_word", "ethnic_slur", "disparagement", "slang", "derogation", "depreciation"}
MODERN = re.compile(r"^\((baseball|computer science|football|American football|basketball|cricket|golf|tennis|ice hockey|boxing|physics|chemistry|mathematics|linguistics|grammar|genetics|electronics|sports|trademark|card games|bridge|chess|geology|biology|botany|psychiatry|psychoanalysis|photography|nautical|music|statistics|logic)\)")

# forms the rules below can't work out
ODD = """spake:speak brake:break bare:bear sware:swear clave:cleave drave:drive gat:get begat:beget forgat:forget wast:be wert:be art:be hath:have hast:have hadst:have doth:do dost:do doest:do didst:do
saith:say saidst:say shalt:shall wilt:will canst:can wouldest:would couldest:could shouldest:should mayest:may mightest:might oughtest:ought wist:know wot:know wotteth:know holpen:help digged:dig builded:build
shew:show shewed:show sheweth:show shewing:show shewest:show shewn:show catched:catch stank:stink sang:sing sung:sing sank:sink sunk:sink rang:ring wrung:wring hid:hide hidden:hide slew:slay slain:slay smote:smite smitten:smite
men:man women:woman children:child oxen:ox feet:foot teeth:tooth geese:goose mice:mouse lice:louse brethren:brother kine:cow pence:penny dice:die
was:be were:be been:be is:be are:be am:be had:have has:have did:do done:do went:go gone:go goeth:go said:say made:make came:come took:take taken:take gave:give given:give saw:see seen:see knew:know known:know brought:bring thought:think
bought:buy sought:seek taught:teach caught:catch fought:fight told:tell sold:sell kept:keep slept:sleep wept:weep left:leave dwelt:dwell felt:feel dealt:deal meant:mean sent:send spent:spend lent:lend bent:bend rent:rend built:build
stood:stand understood:understand withstood:withstand sat:sit lay:lie lain:lie laid:lay lied:lie lying:lie dying:die tying:tie ran:run began:begin begun:begin drank:drink drunk:drink swam:swim sprang:spring sprung:spring shrank:shrink
wrote:write written:write rode:ride ridden:ride rose:rise risen:rise arose:arise arisen:arise drove:drive driven:drive strove:strive strive:strive abode:abide chose:choose chosen:choose froze:freeze frozen:freeze spoke:speak spoken:speak broke:break broken:break stole:steal stolen:steal
wore:wear worn:wear tore:tear torn:tear bore:bear born:bear borne:bear swore:swear sworn:swear forsook:forsake forsaken:forsake shook:shake shaken:shake ate:eat eaten:eat fell:fall fallen:fall befell:befall befallen:befall grew:grow grown:grow blew:blow blown:blow threw:throw thrown:throw overthrew:overthrow overthrown:overthrow drew:draw drawn:draw withdrew:withdraw flew:fly flown:fly
held:hold beheld:behold upheld:uphold withheld:withhold withholden:withhold holden:hold beholden:behold found:find bound:bind wound:wind ground:grind hung:hang stuck:stick struck:strike stricken:strike dug:dig won:win shone:shine shot:shoot lost:lose bled:bleed fed:feed led:lead fled:flee met:meet bred:breed sped:speed read:read spread:spread
heard:hear paid:pay slid:slide bit:bite bitten:bite forgave:forgive forgiven:forgive became:become overcame:overcome overtook:overtake undertook:undertake mistook:mistake awoke:awake woke:wake clad:clothe shod:shoe trod:tread trode:tread trodden:tread hewn:hew sown:sow mown:mow shorn:shear swollen:swell molten:melt graven:engrave engraven:engrave gotten:get got:get forgotten:forget begotten:beget bidden:bid bade:bid forbad:forbid forbidden:forbid
baken:bake waxen:wax washen:wash strawed:strew wreathen:wreathe broidered:embroider girt:gird burnt:burn spilt:spill dreamt:dream leapt:leap lept:leap crept:creep swept:sweep laden:lade loaden:load unladen:unlade folden:fold proven:prove stricken:strike
better:good best:good worse:bad worst:bad elder:old eldest:old less:little least:little lesser:little further:far furthest:far liest:lie lieth:lie dieth:die diest:die tieth:tie
enquire:inquire enquired:inquire enquirest:inquire enquiry:inquiry intreat:entreat intreated:entreat intreaty:entreaty stablish:establish stablished:establish stablisheth:establish marvelled:marvel marvellous:marvelous counsellor:counselor counsellors:counselor musick:music physick:physic publick:public traffick:traffic
honour:honor labour:labor favour:favor neighbour:neighbor saviour:savior colour:color savour:savor vapour:vapor armour:armor rumour:rumor valour:valor behaviour:behavior endeavour:endeavor ardour:ardor rigour:rigor clamour:clamor harbour:harbor odour:odor succour:succor parlour:parlor splendour:splendor humour:humor
plow:plow plowing:plow plowed:plow plowman:plowman centre:center sepulchre:sepulcher sceptre:scepter grey:gray defence:defense offence:offense pretence:pretense recompence:recompense judgement:judgment fulfil:fulfill skilful:skillful wilful:willful wilfully:willfully instal:install enrol:enroll
cloke:cloak jubile:jubilee throughly:thoroughly stedfast:steadfast stedfastly:steadfastly stedfastness:steadfastness ancle:ankle ancles:ankle fulness:fullness alway:always astonied:astonished subtil:subtle subtilty:subtlety subtilly:subtly plaister:plaster plaistered:plaster vail:veil vails:veil caterpiller:caterpillar cuckow:cuckoo morter:mortar rereward:rearguard rerward:rearguard basons:basin bason:basin grisled:grizzled gray:gray
ancients:ancient cieled:ceiled lothe:loathe lothed:loathe lotheth:loathe sope:soap flotes:float ambassage:embassy asswage:assuage asswaged:assuage bewray:betray bewrayeth:betray graffed:graft graff:graft hoised:hoist houshold:household pilled:peel prised:prize sneesed:sneeze sodden:seethe sod:seethe straiten:straiten twined:twine aswage:assuage unperfect:imperfect unrighteous:unrighteous
agone:ago sith:since ware:aware apothecaries:apothecary ensign:ensign isles:isle labourers:labourer caterpillers:caterpiller oughtest:ought forbare:forbear minish:diminish minished:diminish magnifical:magnificent fats:vat winefat:winepress winefats:winepress presses:press garner:garner leasing:falsehood chapiter:capital chapiters:capital knop:knob knops:knob tache:clasp taches:clasp ouches:setting habergeon:hauberk emerods:hemorrhoid""".split()
ODD = dict(p.split(":") for p in ODD)
ODD.update({w.replace("our", "our") + s: b for w, b in list(ODD.items()) if w.endswith("our") for s in ("s", "ed", "eth", "est", "ing", "able", "ably", "er", "ers")
            for b in [b if s in ("s", "ed", "eth", "est", "ing") else b + {"ers": "er"}.get(s, s)]})
PLAIN = dict(line.split(": ", 1) for line in (ROOT / "words" / "plain.txt").read_text("utf-8").splitlines() if line[0] != "#")
SAME = dict(p.split(":") for p in """Mizpeh:Mizpah Melchisedec:Melchizedek Benjamite:Benjamin Benjamites:Benjamin Aijalon:Ajalon Gomorrha:Gomorrah Josedech:Josedec Beth-lehem:Bethlehem Beth-lehem-judah:Bethlehem Booz:Boaz Phares:Perez
    Roboam:Rehoboam Timna:Timnah Tekoah:Tekoa Grecia:Greece Persians:Persia Persian:Persia Samaritan:Samaria Thessalonians:Thessalonica Ephesians:Ephesus Nineve:Nineveh Osee:Hosea Syriack:Syria Italian:Italy Manassites:Manasseh Galil\u00e6an:Galilee Galil\u00e6ans:Galilee
    Galilaean:Galilee Eloth:Elath Sina:Sinai Arimath\u00e6a:Arimathea Arimathaea:Arimathea Jesurun:Jeshurun Pharaoh-nechoh:Pharaoh Pharaoh-necho:Pharaoh Pharaoh-hophra:Pharaoh Babylonish:Babylon Chald\u00e6ans:Chaldea Siloah:Siloam Noe:Noah Jonas:Jonah Jeremias:Jeremiah Eliseus:Elisha Hebrewess:Hebrew JEWS:Jew""".split())
SKIP_BIBLE = {"on", "Jesus", "no", "so", "ha", "mark", "non", "ram", "shamed", "ephah", "bear", "lie"}      # everyday words that the Bible dictionaries list as names, or in another sense


def get(url: str) -> bytes:
    return httpx.get(url, timeout=180, follow_redirects=True).raise_for_status().content


def key(word: str) -> str:
    return re.sub(r"[^a-z]", "", word.lower().replace("\u00e6", "ae"))


def wordnet(raw: bytes) -> tuple[dict, dict]:
    """word: {part of speech: [meanings, the commonest first]}, and how often each is used"""
    files = {}
    with tarfile.open(fileobj=io.BytesIO(raw)) as tar:
        for m in tar.getmembers():
            at = m.name.split("/dict/")
            if len(at) == 2:
                files[at[1]] = tar.extractfile(m).read().decode("latin-1")
    used = {}
    for line in files["index.sense"].splitlines():
        sense, offset, _, count = line.split()
        lemma, rest = sense.split("%")
        used[(lemma, {"1": "noun", "2": "verb", "3": "adj", "4": "adv", "5": "adj"}[rest[0]], offset)] = int(count)
    nouns, synsets = {}, defaultdict(dict)
    for part in PARTS:
        for line in files[f"data.{part}"].splitlines():
            if line[0] == " ":
                continue
            facts, _, gloss = line.partition(" | ")
            f = facts.split()
            n = int(f[3], 16)
            names = f[4:4 + 2 * n:2]
            at = 5 + 2 * n
            points = [(f[at + 4 * i], f[at + 4 * i + 1]) for i in range(int(f[at - 1]))]
            synsets[part][f[0]] = (names, points, gloss)
            if part == "noun":
                nouns[f[0]] = names
    out, weight = defaultdict(dict), Counter()
    for part in PARTS:
        for line in files[f"index.{part}"].splitlines():
            if line[0] == " ":
                continue
            f = line.split()
            lemma, offsets = f[0], f[-int(f[2]):]
            keep = []
            for i, o in enumerate(offsets):
                names, points, gloss = synsets[part][o]
                count = used.get((lemma, part, o), 0)
                weight[lemma, part] += count
                if any(p == "@i" for p, _ in points) or any(p == ";u" and RUDE & {x.lower() for x in nouns.get(t, [])} for p, t in points):
                    continue
                said = [re.sub(r"\(.*\)$", "", n) for n in names]
                if lemma not in said or MODERN.match(gloss) or (keep and not count):
                    continue                                   # only known with a capital, a game or a science, or rare
                keep.append(" ".join(re.split(r'; "|;? *"', gloss.replace('`', '\u2018'))[0].split()).strip(" ;:"))
            if keep:
                out[lemma][part] = keep
    return out, weight


def lemmas(word: str, known) -> list[str]:
    """The words this could be a form of, the likeliest first: loveth -> love"""
    if word in ODD:
        return [ODD[word]]
    tries = [word]
    def stem(s):
        both = [s + "e", s] if re.search(r"([aeiou][^aeiouwxyl]|[^aeiou]l|[cgsvzu])$", s) else [s, s + "e"]
        return ([s[:-1]] if re.search(r"([bdgklmnprt])\1$", s) and not s.endswith("ll") else []) + both + ([s[:-1]] if s.endswith("ll") else []) + ([s[:-1] + "y"] if s.endswith("i") else [])
    for end in ("edst", "eth", "est", "ing", "ed", "er", "ers"):
        if word.endswith(end) and len(word) > len(end) + 1:
            tries += stem(word[:-len(end)])
    if word.endswith("ies"):
        tries.append(word[:-3] + "y")
    if word.endswith("ves"):
        tries += [word[:-3] + "f", word[:-3] + "fe"]
    if re.search(r"(s|x|z|ch|sh|o)es$", word):
        tries.append(word[:-2])
    if word.endswith("s") and not word.endswith("ss"):
        tries.append(word[:-1])
    for end in ("est", "st"):
        if word.endswith(end) and word[:-len(end)] in ODD:     # gavest -> gave -> give
            return [ODD[word[:-len(end)]]]
    if word.endswith("men"):
        tries.append(word[:-3] + "man")
    if word.endswith("ick"):
        tries.append(word[:-1])
    for end in ("st", "th", "dst"):
        if word.endswith(end) and len(word) > len(end) + 2:
            tries.append(word[:-len(end)])
    if word.endswith("edness"):
        tries.append(word[:-4])
    return [t for t in dict.fromkeys(tries) if t in known or t in PLAIN]


def tribe(name: str, known) -> str | None:
    """The place or family behind a people's name: Assyrians -> Assyria, Gadites -> Gad, Moabitess -> Moab"""
    if name in SAME:
        return SAME[name]
    for end in ("itish", "itess", "ites", "ite", "ians", "ian", "eans", "ean", "ans", "an", "s"):
        if name.endswith(end):
            stem = name[:-len(end)]
            for t in (stem, stem + "ite", stem + "ites", stem + "ia", stem + "a", stem + "ea", stem + "ah", stem + "i", stem + "us", stem + "e", stem[:-1] if stem[-1:] == stem[-2:-1] else stem):
                if len(t) > 2 and key(t) in known and t != name:
                    return known[key(t)][0]
    return None


def tidy(text: str) -> str:
    """The dictionaries' own links and marks are for other programs"""
    text = re.sub(r"\[\[\d+\]([^\]]*)\]", r"(see \1)", text)
    text = re.sub(r"\[\d+\]", "", text)
    text = re.sub(r"\b([A-Z]{2})([A-Z'-]+)\b(?=[^.]{0,3}\)|;)", lambda m: m[0][0] + m[0][1:].lower() if len(m[0]) > 3 else m[0], text)
    text = text.replace("Mohammedans", "Muslims").replace("Mohammedan", "Muslim").replace(", or from old Egypt, the negro", "").replace("they are all of the type of the true negro", "they are shown as Africans")
    text = re.sub(r" ?\(q\.v\.\)|,? q\.v\.(?=[,;)])", "", text)
    return " ".join(text.replace("--", " \u2013 ").replace(" ,", ",").split()).strip()


def bible(name: str) -> dict:
    out = {}
    for line in get(BIBLE + quote(name)).decode("utf-8").splitlines():
        e = json.loads(line)
        said = [tidy(t) for t in e["definitions"]]
        said = [t for t in said if len(re.sub(r"\([^)]*\)", "", t).strip(" .")) > 2]
        if said:
            had = out.setdefault(key(e["term"]), [e["term"].strip(), []])
            had[1] += [t for t in said if t not in had[1]]
    return out


def main():
    low, cap = Counter(), Counter()
    for (text,) in sqlite3.connect(ROOT / "data" / "bible.db").execute("SELECT text FROM verses"):
        for m in WORD.finditer(re.sub(r"[\u2019']s\b", "", text)):
            if len(m[0]) > 1 and m[0].isupper() and m[0] != "JEWS":
                continue                                       # LORD, JESUS: written large, not another word
            first = not re.search(r"[\w,;] $", text[:m.start()][-2:])
            if m[0][0].islower():
                low[m[0]] += 1
            elif not first:
                cap[m[0]] += 1
            else:
                cap[m[0]] += 0
    english, weight = wordnet(get(WORDNET))
    easton, smith, names = bible("Easton's Bible Dictionary.jsonl"), bible("Smith's Bible Dictionary.jsonl"), bible("Hitchcock's Bible Names Dictionary.jsonl")
    forms, entries, missing = {}, {}, Counter()

    def english_for(word):
        if word in PLAIN:
            return [["", PLAIN[word]]]
        parts = sorted(english.get(word, {}).items(), key=lambda p: -weight[word, p[0]])
        return [[PARTS[p], m] for p, ms in parts[:3] if p == parts[0][0] or weight[word, p] * 8 >= weight[word, parts[0][0]] > 0 for m in ms[:3 if p == parts[0][0] else 1]][:5]

    everyday = {w for w in low} | {w.lower() for w in cap if w.lower() in PLAIN}
    for w in sorted(everyday):
        bases = [w] if w in PLAIN else lemmas(w, english)
        if not bases:
            if key(w) in easton or key(w) in smith:
                bases = [w]
            elif "-" not in w:
                missing[w] = low[w]
                continue
            else:
                continue
        base = bases[0]
        forms[w] = [base, *[b for b in bases[1:] if b != base][:1]] if w != base and base not in ODD.values() else [base]
        if w == base and len(bases) > 1 and english.get(w) and sum(weight[bases[1], p] for p in PARTS) > 20 * (1 + sum(weight[w, p] for p in PARTS)):
            forms[w] = [bases[1], w]                           # "horses" has a sense of its own, but it is nearly always more than one horse
        for b in forms[w]:
            entries.setdefault(b, {"word": b, "english": english_for(b)})
    for w in list(entries):                                    # everyday things the Bible dictionaries explain: altar, bread, shepherd
        for source, book in (("easton", easton), ("smith", smith)):
            if key(w) in book and w not in SKIP_BIBLE:
                if cap[w.capitalize()] and not low[w] and w not in PLAIN:
                    continue
                entries[w]["bible"], entries[w]["from"] = book[key(w)][1], source
                break
    people = {w for w in cap if cap[w] and w.lower() not in low and w.lower() not in PLAIN or not low[w.lower()] and w.lower() not in PLAIN and key(w) in {**easton, **smith}}
    people |= {w for w in cap if cap[w] > 2 and low[w.lower()] and (key(w) in names) and w.lower() not in PLAIN}
    people |= {"On", "No", "So"} | {w for w in PLAIN if w[0].isupper()}
    for w in sorted(people):
        k = key(w)
        found = next(((s, b[k]) for s, b in (("easton", easton), ("smith", smith)) if k in b), None)
        if not found and k not in names:
            near = tribe(w, {**easton, **smith})
            if near:
                forms[w] = [near]
                people_entry(entries, near, easton, smith, names)
            elif w.lower() not in forms:
                l = lemmas(w.lower(), english)
                if l:
                    forms[w.lower()] = l[:1]
                    entries.setdefault(l[0], {"word": l[0], "english": english_for(l[0])})
                else:
                    missing[w] = cap[w]
            continue
        people_entry(entries, w, easton, smith, names)
        forms[w] = [w]
    stones = entries["lot"]["bible"]                            # one article covers the lots people cast and Abraham's nephew
    entries["lot"]["bible"], entries["Lot"]["bible"] = stones[:2], stones[2:]
    have = {key(e) for e in entries}
    for book in (easton, smith):                               # the rest, for looking through: Ark of the covenant, Dead Sea
        for k, (term, _) in book.items():
            if k not in have and len(term) < 60:
                have.add(k)
                people_entry(entries, term, easton, smith, names)
    entries = {w: e for w, e in entries.items() if e.get("english") or e.get("bible") or e.get("name")}
    forms = {f: [b for b in bs if b in entries] for f, bs in forms.items()}
    forms = {f: bs for f, bs in forms.items() if bs and bs != [f]}
    print(len(entries), "entries,", len(forms), "forms; without an entry:", len(missing), sum(missing.values()), " ".join(f"{w}:{n}" for w, n in missing.most_common(400)))
    with gzip.GzipFile(ROOT / "words" / "dictionary.json.gz", "wb", mtime=0) as f:
        f.write(json.dumps({"entries": list(entries.values()), "forms": forms}, ensure_ascii=False, separators=(",", ":")).encode())


def people_entry(entries, w, easton, smith, names):
    k, e = key(w), entries.setdefault(w, {"word": w, "english": []})
    for source, book in (("easton", easton), ("smith", smith)):
        if k in book and "bible" not in e and w not in SKIP_BIBLE:
            e["bible"], e["from"] = book[k][1], source
    if w in PLAIN:
        e["english"] = [["", PLAIN[w]]]
    if k in names and w[0].isupper():
        e["name"] = names[k][1][0]


if __name__ == "__main__":
    main()

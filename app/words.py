"""Words: what an old King James word means, and the Hebrew or Greek word behind the English one.

  OLD WORDS     a hand-written list (OLD below) of words that have changed their meaning or dropped out of use. Many can
                still carry today's meaning in some places, so each note says what the word often or can mean, no more.
  HEBREW, GREEK which word stands behind which comes from the King James text with Strong's numbers, and the meanings
                from Strong's dictionaries. build_words.py prepares both files and build_db.py loads them.
No AI is involved.
"""
import re

from . import home
from .search import verse_link

# word, or several forms of it: what to say. Order does not matter; they are shown in the order of the verse.
OLD = {
    "abase abased abaseth abasing": "to bring low, to humble", "abhor abhorred abhorreth": "to hate, to be disgusted by",
    "abide abideth abiding abode": "to stay, to live in, to remain", "afore": "before", "alms": "gifts to the poor", "anon": "at once",
    "apparel": "clothing", "asunder": "apart", "ought": "should; in some places, anything", "bade": "told, ordered",
    "beget begat": "to become the father of", "begotten": "born of a father; \u201conly begotten\u201d means \u201cone and only\u201d", "behold beheld": "look, see", "beseech beseeching besought": "to beg, to ask earnestly",
    "betwixt": "between", "bewail bewailed": "to weep over", "bowels": "often means the heart: deep feeling or compassion", "brethren": "brothers; often fellow believers, or people of the same nation",
    "brimstone": "sulphur, which burns", "buckler": "a small shield", "charity": "in the King James Bible this means love", "chasten chasteneth chastened chastening": "to correct or discipline, as a parent does",
    "chide": "to scold, to argue", "cleave cleaveth clave": "to hold on to; in some places, to split", "closet": "a private room", "comely": "beautiful, fitting", "concupiscence": "strong wrong desire",
    "contrite": "deeply sorry, humbled", "conversation": "in the King James Bible this often means the way a person lives", "covet coveteth covetous covetousness": "to want badly; usually to want what belongs to someone else",
    "cubit cubits": "about 18 inches (45 cm), the length of a forearm", "damsel": "a girl, a young woman", "penny pence": "a silver coin, about a day\u2019s pay", "divers": "various, many kinds of",
    "doth doeth": "does", "dwell dwelleth dwelt": "to live somewhere", "edify edifieth edifying edification": "to build up, to strengthen", "ensample ensamples": "example",
    "ere": "before", "espoused": "promised in marriage", "esteem esteemed esteemeth": "to think of as, to value", "exhort exhorted exhorting exhortation": "to encourage, to urge", "fain": "gladly",
    "firmament": "the sky", "forbear forbearing forbearance": "to hold back, to be patient", "forsake forsaken forsook": "to leave, to abandon", "forthwith": "at once", "froward": "stubborn, wanting one\u2019s own way", "fowl fowls": "birds of any kind",
    "gentile gentiles": "people who are not Jewish", "ghost": "spirit; the Holy Ghost is the Holy Spirit", "gird girded girt": "to fasten clothing with a belt, to get ready", "grievous": "heavy, painful, serious",
    "habitation": "a home, a place to live", "hallow hallowed": "to keep holy, to honour as holy", "haply": "perhaps", "hath": "has", "hearken hearkened hearkeneth": "to listen closely", "heathen": "the other nations; people who did not know the God of Israel",
    "hence": "from here, away", "hither": "here, to this place", "husbandman husbandmen": "a farmer, someone who tends vines", "iniquity iniquities": "sin, wrongdoing", "jot": "the smallest letter",
    "kindred kindreds": "family, relatives, or tribe", "kine": "cows, cattle", "lasciviousness": "shameless, uncontrolled behaviour", "laud": "to praise", "leaven leavened": "yeast, which makes dough rise", "lest": "so that it does not happen that",
    "longsuffering": "great patience", "lucre": "money, gain", "magnify magnified": "to make great, to praise", "mammon": "wealth, money",
    "manifest manifested": "to show plainly; plain to see", "manna": "the bread God sent from heaven in the desert", "meat meats": "in the King James Bible this usually means food of any kind", "meek meekness": "gentle and humble, not proud", "meet": "can mean \u201cright, fitting\u201d",
    "mete": "to measure out", "mite mites": "a tiny coin", "multitude multitudes": "a great crowd", "naught nought": "nothing; worthless", "nigh": "near", "oblation oblations": "an offering",
    "parable parables": "a story told to teach something", "passover": "the yearly feast that remembers God freeing Israel from Egypt", "peculiar": "in the King James Bible this means \u201cbelonging specially to someone\u201d, not \u201codd\u201d", "peradventure": "perhaps", "perdition": "ruin, destruction",
    "pestilence": "a deadly disease that spreads", "pharisee pharisees": "a group known for keeping the Jewish law strictly", "prevent prevented": "in the King James Bible this means \u201cto go before, to meet\u201d", "privily": "secretly", "propitiation": "a sacrifice that takes away sin and makes peace with God",
    "publican publicans": "a tax collector", "quick": "can mean \u201cliving\u201d", "quicken quickened quickeneth quickening": "to make alive, to give life", "raiment": "clothing", "ransom": "the price paid to set someone free", "redeem redeemed redeemeth redemption redeemer": "to buy back, to set free by paying the price",
    "remission": "forgiveness, letting a debt go", "rend rent": "to tear", "repent repented repentance repenteth": "to turn around: to change one\u2019s mind and turn back", "reproach reproached": "shame; to shame or insult", "reprove reproved": "to correct, to show someone they are wrong",
    "reverence": "deep respect", "righteous righteousness": "right with God; doing what is right", "sabbath": "the day of rest", "sackcloth": "rough cloth worn to show sorrow", "sanctify sanctified sanctifieth sanctification": "to set apart for God, to make holy", "scribe scribes": "an expert in the Jewish law",
    "sepulchre sepulchres": "a tomb", "shew shewed sheweth shewing": "show", "sojourn sojourned sojourner": "to live somewhere for a while", "sore": "can mean \u201cvery, greatly\u201d", "staff": "a long stick to lean on or guide with", "statutes statute": "laws, rules", "steadfast stedfast stedfastly": "firm, not moving", "straightway": "at once",
    "strait straitly": "narrow; strictly", "subtil subtilty": "crafty, sly", "succour": "to help", "suffer suffered suffereth": "can mean \u201cto allow\u201d, as well as to feel pain", "sup supped": "to eat supper", "supplication supplications": "a humble, earnest request", "synagogue synagogues": "a place where Jewish people meet to worship",
    "tabernacle tabernacles": "a tent; the tent where God met with Israel", "tares": "weeds that look like wheat", "tarry tarried tarrieth": "to wait, to stay", "temperance temperate": "self-control", "tempt tempted tempteth temptation temptations": "can mean \u201cto test\u201d, as well as to draw someone toward wrong", "thence": "from there", "thither": "there, to that place",
    "tittle": "a tiny stroke of a letter", "transgress transgression transgressions transgressed": "to break a law, to cross a line", "travail travailed travaileth": "hard labour; the pain of giving birth", "tribulation tribulations": "great trouble", "twain": "two", "unleavened": "made without yeast", "upbraid upbraided upbraideth": "to scold", "usury": "interest on a loan",
    "vain": "empty, useless", "vanity vanities": "emptiness, something that does not last", "vaunt vaunteth": "to boast, to show off", "verily": "truly", "vesture": "clothing", "victuals": "food", "virtue": "goodness; in some places, power", "visage": "face, appearance", "want wanted wanteth": "usually means \u201cto lack, to be without\u201d", "wax waxed waxeth": "can mean \u201cto grow, to become\u201d",
    "whence": "from where", "wherefore": "why; for this reason", "whit": "the smallest bit", "whither": "where, to what place", "whosoever": "anyone who", "winebibber": "a heavy drinker", "wist wot wotteth": "knew, know", "withal": "with it; as well", "woe": "great sorrow or trouble", "wroth": "very angry", "wrought": "made, did, worked", "yea": "yes; even", "yoke": "a wooden bar that joins two animals to pull together", "yonder": "over there",
}
LAST = {"thee thou thy thine": "you, your: said to one person", "ye": "you: said to more than one person"}      # in so many verses that they come after the rest
_MEANING = {form: (words.split()[0], note) for words, note in (OLD | LAST).items() for form in words.split()}
ENOUGH = 20                 # verses shown at a time for one Hebrew or Greek word


def old_words(text: str) -> list[dict]:
    found, late = {}, {}
    for word in re.findall(r"[a-z]+", text.lower()):
        if word in _MEANING:
            group, note = _MEANING[word]
            (late if group in ("thee", "ye") else found).setdefault(group, {"word": word, "meaning": note})
    return [*found.values(), *late.values()]


def _usual(con, code: str) -> list[dict]:
    """How the King James Bible usually puts this word into English."""
    forms = {}
    for r in con.execute("SELECT english, COUNT(*) n FROM words WHERE code = ? GROUP BY english ORDER BY n DESC, english", (code,)):
        said = forms.setdefault(r["english"].lower(), {"english": r["english"], "times": 0})      # Love and love are one; the commoner form is shown
        said["times"] += r["n"]
    return sorted(forms.values(), key=lambda f: -f["times"])[:5]


def _entry(row) -> dict:
    return {"code": row["code"], "language": "Hebrew" if row["code"][0] == "H" else "Greek", "word": row["word"],
            "sounds": row["sounds"], "meaning": row["meaning"]}


def ready(con) -> bool:
    return bool(con.execute("SELECT 1 FROM sqlite_master WHERE name = 'words'").fetchone())


def verse(con, reference: str) -> dict | None:
    v = home.lookup(con, reference)
    if not v:
        return None
    out = {"reference": v["reference"], "text": v["text"], "link": v["link"], "old": old_words(v["text"]), "words": []}
    if not ready(con):
        return out
    rows = con.execute("""SELECT w.english, m.* FROM words w JOIN meanings m ON m.code = w.code WHERE w.verse_id =
                          (SELECT v.id FROM verses v JOIN books b ON b.id = v.book_id WHERE b.name = ? AND v.chapter = ? AND v.verse = ?) ORDER BY w.place""",
                       (v["book"], v["chapter"], v["verse"])).fetchall()
    seen = {}
    for r in rows:
        if r["code"] not in seen:
            seen[r["code"]] = {**_entry(r), "english": [], "usual": _usual(con, r["code"])}
        if r["english"] not in seen[r["code"]]["english"]:
            seen[r["code"]]["english"].append(r["english"])
    return {**out, "words": list(seen.values())}


def places(con, code: str, page: int) -> dict | None:
    """Every verse with one Hebrew or Greek word, in Bible order."""
    m = ready(con) and con.execute("SELECT * FROM meanings WHERE code = ?", (code,)).fetchone()
    if not m:
        return None
    total = con.execute("SELECT COUNT(DISTINCT verse_id) FROM words WHERE code = ?", (code,)).fetchone()[0]
    rows = con.execute("""SELECT b.name, v.chapter, v.verse, v.text, GROUP_CONCAT(DISTINCT w.english) AS said FROM words w JOIN verses v ON v.id = w.verse_id
                          JOIN books b ON b.id = v.book_id WHERE w.code = ? GROUP BY v.id ORDER BY v.id LIMIT ? OFFSET ?""",
                       (code, ENOUGH, (page - 1) * ENOUGH)).fetchall()
    return {**_entry(m), "total": total, "more": page * ENOUGH < total,
            "verses": [{"reference": f"{r['name']} {r['chapter']}:{r['verse']}", "text": r["text"], "said": r["said"].split(","),
                        "link": verse_link(r["name"], r["chapter"], r["verse"])} for r in rows]}

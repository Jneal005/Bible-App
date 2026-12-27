"""Stories: a library of well-known Bible stories, each pointing at the place in the text where it begins.

The list lives here (not in the page) so the server can check every story against the database:
a story whose starting verse is missing from our KJV is left out rather than shown with a dead link.
Each story names an "art" key; the page draws the matching animated picture for its card.
"""
from .search import verse_link

# title, where it starts (book, chapter, verse), the passage as shown on the card, one plain line, shelf, art key
STORIES = [
    ("Creation", "Genesis", 1, 1, "Genesis 1:1 to 2:3", "God makes the heavens, the earth and everything in them in six days, and rests on the seventh.", "Old Testament", "creation"),
    ("Adam and Eve", "Genesis", 3, 1, "Genesis 3", "In the garden, the serpent tempts Eve, and the first man and woman eat the fruit God forbade.", "Old Testament", "garden"),
    ("Noah's Ark", "Genesis", 6, 9, "Genesis 6:9 to 9:17", "Noah builds an ark, the flood comes, and God sets a rainbow in the cloud as a promise.", "Old Testament", "ark"),
    ("The Tower of Babel", "Genesis", 11, 1, "Genesis 11:1-9", "People build a tower to reach heaven, and God confuses their language and scatters them.", "Old Testament", "tower"),
    ("God's Promise to Abraham", "Genesis", 15, 1, "Genesis 15:1-6", "God tells Abram to count the stars: so shall his descendants be. Abram believes him.", "Old Testament", "stars"),
    ("Joseph and His Coat", "Genesis", 37, 3, "Genesis 37", "Jacob gives Joseph a coat of many colours, and his jealous brothers sell him into Egypt.", "Old Testament", "coat"),
    ("The Burning Bush", "Exodus", 3, 1, "Exodus 3", "Moses sees a bush that burns but is not consumed, and God sends him to bring Israel out of Egypt.", "Old Testament", "bush"),
    ("Crossing the Red Sea", "Exodus", 14, 13, "Exodus 14", "With Pharaoh's army behind them, the sea divides and Israel walks through on dry ground.", "Old Testament", "sea"),
    ("The Ten Commandments", "Exodus", 20, 1, "Exodus 20:1-17", "At Mount Sinai, God speaks the ten commandments to his people.", "Old Testament", "tablets"),
    ("The Walls of Jericho", "Joshua", 6, 1, "Joshua 6", "Israel marches around Jericho for seven days, the trumpets sound, and the wall falls down flat.", "Old Testament", "walls"),
    ("David and Goliath", "1 Samuel", 17, 32, "1 Samuel 17", "A shepherd boy faces a giant with a sling and five smooth stones, trusting in the Lord.", "Old Testament", "sling"),
    ("Daniel in the Lions' Den", "Daniel", 6, 10, "Daniel 6", "Daniel keeps praying to God, is thrown to the lions, and God shuts the lions' mouths.", "Old Testament", "lions"),
    ("Jonah and the Great Fish", "Jonah", 1, 1, "Jonah 1 to 2", "Jonah runs from God, is swallowed by a great fish, and prays from its belly.", "Old Testament", "fish"),
    ("The Birth of Jesus", "Luke", 2, 1, "Luke 2:1-20", "Jesus is born in Bethlehem and laid in a manger, and angels tell shepherds the good news.", "Life of Jesus", "manger"),
    ("Jesus Calms the Storm", "Mark", 4, 35, "Mark 4:35-41", "A great storm fills the boat, and Jesus says to the sea, Peace, be still.", "Life of Jesus", "storm"),
    ("Feeding the Five Thousand", "John", 6, 1, "John 6:1-14", "Jesus feeds a great crowd with five barley loaves and two small fishes.", "Life of Jesus", "loaves"),
    ("Jesus Walks on the Water", "Matthew", 14, 22, "Matthew 14:22-33", "Jesus comes to the disciples walking on the sea, and Peter steps out of the boat.", "Life of Jesus", "water"),
    ("The Resurrection", "Matthew", 28, 1, "Matthew 28:1-10", "At dawn the stone is rolled away, and the angel says: He is not here, for he is risen.", "Life of Jesus", "tomb"),
    ("The Sower", "Matthew", 13, 1, "Matthew 13:1-23", "A sower's seed falls on four kinds of ground, and only the good ground bears fruit.", "Parables", "sower"),
    ("The Good Samaritan", "Luke", 10, 25, "Luke 10:25-37", "A man is left wounded by the road, and the one who stops to help is a stranger.", "Parables", "road"),
    ("The Lost Sheep", "Luke", 15, 1, "Luke 15:1-7", "A shepherd leaves ninety-nine sheep to find the one that is lost, and rejoices over it.", "Parables", "sheep"),
    ("The Prodigal Son", "Luke", 15, 11, "Luke 15:11-32", "A son wastes his inheritance and comes home, and his father runs to meet him.", "Parables", "home"),
    ("The Talents", "Matthew", 25, 14, "Matthew 25:14-30", "A master trusts his servants with talents, and returns to see what each has done with them.", "Parables", "coins"),
    ("Pentecost", "Acts", 2, 1, "Acts 2", "The Holy Ghost comes with a sound like a rushing wind and tongues like as of fire.", "Early Church", "flames"),
    ("The Road to Damascus", "Acts", 9, 1, "Acts 9:1-22", "A light from heaven stops Saul on the road, and the persecutor becomes a preacher.", "Early Church", "light"),
]
SHELVES = ["Old Testament", "Life of Jesus", "Parables", "Early Church"]


def stories(con) -> list[dict]:
    out = []
    for title, book, chapter, verse, passage, blurb, shelf, art in STORIES:
        found = con.execute("SELECT v.text FROM verses v JOIN books b ON b.id = v.book_id WHERE b.name = ? AND v.chapter = ? AND v.verse = ?",
                            (book, chapter, verse)).fetchone()
        if found:
            out.append({"title": title, "passage": passage, "blurb": blurb, "shelf": shelf, "art": art,
                        "link": verse_link(book, chapter, verse), "opens_with": found[0]})
    return out

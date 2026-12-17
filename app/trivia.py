"""A small, hand-checked trivia bank. Every question has a KJV reference so an answer
can always be traced back to the text. Keep questions short; keep choices plausible but
clearly wrong once you know the verse."""
import random

CATEGORIES = [
    ("random", "Random"),
    ("love", "Love"),
    ("ancestry", "Ancestry"),
    ("creation", "Creation"),
    ("miracles", "Miracles"),
    ("numbers", "Numbers"),
    ("people", "People"),
]

# Each question: (question text, [choices], correct choice index, reference)
QUESTIONS = {
    "love": [
        ("According to 1 Corinthians 13, love \u201csuffereth long, and is\u201d what?",
         ["Kind", "Proud", "Boastful", "Envious"], 0, "1 Corinthians 13:4"),
        ("\u201cGod so loved the world, that he gave his only begotten Son\u201d is found where?",
         ["John 3:16", "Romans 5:8", "1 John 4:8", "John 15:13"], 0, "John 3:16"),
        ("Which verse says \u201cperfect love casteth out fear\u201d?",
         ["1 John 4:18", "1 John 4:8", "Romans 8:38", "1 Corinthians 13:13"], 0, "1 John 4:18"),
        ("1 John 4:8 says God is what?",
         ["Love", "Light", "Spirit", "Truth"], 0, "1 John 4:8"),
        ("In 1 Corinthians 13:13, which is called the greatest of the three?",
         ["Charity (love)", "Faith", "Hope", "Wisdom"], 0, "1 Corinthians 13:13"),
        ("The second great commandment says to love your what as yourself?",
         ["Neighbour", "Enemy", "Ruler", "Teacher"], 0, "Matthew 22:39"),
        ("John 15:13 says greater love hath no man than to lay down his life for his what?",
         ["Friends", "Brethren", "Enemies", "Children"], 0, "John 15:13"),
        ("Which Old Testament book is a long love poem?",
         ["Song of Solomon", "Ruth", "Esther", "Proverbs"], 0, "Song of Solomon 1:1"),
    ],
    "ancestry": [
        ("Who was the father of Isaac?",
         ["Abraham", "Jacob", "Terah", "Ishmael"], 0, "Genesis 21:3"),
        ("What were the names of Isaac and Rebekah's twin sons?",
         ["Jacob and Esau", "Cain and Abel", "Moses and Aaron", "Ham and Shem"], 0, "Genesis 25:25-26"),
        ("Jacob's twelve sons became the heads of the twelve tribes of what nation?",
         ["Israel", "Egypt", "Moab", "Edom"], 0, "Genesis 49:28"),
        ("Who was Noah's son whose own son Canaan was cursed?",
         ["Ham", "Shem", "Japheth", "Lamech"], 0, "Genesis 9:22-25"),
        ("In Matthew's genealogy of Jesus, who was King David's father?",
         ["Jesse", "Obed", "Boaz", "Saul"], 0, "Matthew 1:6"),
        ("Ruth was the great-grandmother of which king?",
         ["David", "Solomon", "Saul", "Hezekiah"], 0, "Ruth 4:17"),
        ("Who was the mother of Isaac?",
         ["Sarah", "Rebekah", "Rachel", "Leah"], 0, "Genesis 21:3"),
        ("Cain and Abel were sons of which first man?",
         ["Adam", "Seth", "Enoch", "Noah"], 0, "Genesis 4:1-2"),
    ],
    "creation": [
        ("On which day did God create light?",
         ["Day 1", "Day 2", "Day 3", "Day 4"], 0, "Genesis 1:3-5"),
        ("On which day did God rest?",
         ["The seventh", "The sixth", "The first", "The third"], 0, "Genesis 2:2"),
        ("From what did God form man?",
         ["Dust of the ground", "Clay", "Water", "A rib"], 0, "Genesis 2:7"),
        ("From what did God make Eve?",
         ["Adam's rib", "Dust", "Clay", "A flower"], 0, "Genesis 2:21-22"),
        ("On which day were the sun, moon, and stars made?",
         ["Day 4", "Day 1", "Day 3", "Day 6"], 0, "Genesis 1:14-19"),
        ("Besides land animals, what else did God make on the sixth day?",
         ["Man", "Birds", "Sea creatures", "Plants"], 0, "Genesis 1:26-27"),
    ],
    "miracles": [
        ("What did Jesus turn water into at the wedding in Cana?",
         ["Wine", "Bread", "Oil", "Milk"], 0, "John 2:9"),
        ("How many loaves and fishes fed the five thousand?",
         ["5 loaves and 2 fishes", "2 loaves and 5 fishes", "7 loaves and 2 fishes", "5 loaves and 5 fishes"], 0, "Matthew 14:17"),
        ("Who did Jesus raise after four days in the tomb?",
         ["Lazarus", "Jairus' daughter", "The widow's son", "Stephen"], 0, "John 11:43-44"),
        ("What sea did Moses part?",
         ["The Red Sea", "The Dead Sea", "The Sea of Galilee", "The Mediterranean"], 0, "Exodus 14:21"),
        ("Who walked on water toward Jesus before beginning to sink?",
         ["Peter", "John", "Andrew", "Thomas"], 0, "Matthew 14:29-30"),
        ("What happened to the walls of Jericho?",
         ["They fell down", "They were climbed", "They were burned", "They were tunneled under"], 0, "Joshua 6:20"),
    ],
    "numbers": [
        ("How many days and nights did it rain during the flood?",
         ["40", "7", "100", "150"], 0, "Genesis 7:12"),
        ("How many commandments did God give Moses?",
         ["10", "7", "12", "5"], 0, "Exodus 20:1-17"),
        ("How many disciples did Jesus choose?",
         ["12", "10", "7", "70"], 0, "Matthew 10:1-4"),
        ("How many years did the Israelites wander in the wilderness?",
         ["40", "7", "100", "12"], 0, "Numbers 14:33"),
        ("How many plagues did God send on Egypt?",
         ["10", "7", "12", "9"], 0, "Exodus 11:1"),
    ],
    "people": [
        ("Who was thrown into the lions' den?",
         ["Daniel", "Jonah", "Joseph", "Samson"], 0, "Daniel 6:16"),
        ("Who was swallowed by a great fish?",
         ["Jonah", "Daniel", "Noah", "Elijah"], 0, "Jonah 1:17"),
        ("Who betrayed Jesus for thirty pieces of silver?",
         ["Judas", "Peter", "Thomas", "Pilate"], 0, "Matthew 26:15"),
        ("Who killed Goliath?",
         ["David", "Saul", "Samson", "Joshua"], 0, "1 Samuel 17:50"),
        ("Who led the Israelites out of Egypt?",
         ["Moses", "Aaron", "Joshua", "Abraham"], 0, "Exodus 3:10"),
        ("Whose strength was tied to his hair?",
         ["Samson", "David", "Elijah", "Solomon"], 0, "Judges 16:17"),
        ("Who was known for great wisdom and built the first temple?",
         ["Solomon", "David", "Saul", "Hezekiah"], 0, "1 Kings 6:1"),
        ("Who denied knowing Jesus three times?",
         ["Peter", "John", "Judas", "Andrew"], 0, "Luke 22:61-62"),
    ],
}


def all_categories() -> list[dict]:
    return [{"key": k, "label": label} for k, label in CATEGORIES]


def get_questions(category: str, n: int = 8) -> list[dict]:
    if category == "random" or category not in QUESTIONS:
        pool = [q for qs in QUESTIONS.values() for q in qs]
    else:
        pool = list(QUESTIONS[category])
    random.shuffle(pool)
    out = []
    for q, choices, correct_i, ref in pool[:n]:
        order = list(range(len(choices)))
        random.shuffle(order)
        out.append({
            "question": q,
            "choices": [choices[i] for i in order],
            "answer": order.index(correct_i),
            "reference": ref,
        })
    return out

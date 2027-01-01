"""Encouragement: a motivating scripture one day and a well-known saying the next, sent at a surprise hour (push.py).

  SCRIPTURES   the words come from the KJV. Tapping one opens that verse in the Bible
  SAYINGS      old proverbs and lines from books and speeches long out of copyright, each matched by hand with a scripture
               that reflects it. Tapping one opens Ask, which shows the scripture and how it reflects the saying
Nothing here is written by AI. Add a line only after checking who really said it: many popular quotes are misattributed.
"""
import random
import re
from datetime import date
from urllib.parse import quote

from . import home

SCRIPTURES = ["Joshua 1:9", "Isaiah 41:10", "Isaiah 40:31", "Philippians 4:13", "Psalms 46:1", "Romans 8:31", "Romans 8:37", "2 Corinthians 4:16",
              "Galatians 6:9", "Psalms 27:1", "Psalms 27:14", "Deuteronomy 31:6", "Psalms 118:24", "James 1:12", "2 Timothy 1:7", "Matthew 19:26",
              "Ephesians 3:20", "Psalms 37:5", "Proverbs 3:6", "Jeremiah 29:11", "John 16:33", "1 Corinthians 15:58", "Zephaniah 3:17", "Psalms 121:2",
              "Philippians 1:6", "Isaiah 43:2", "Micah 7:8", "Psalms 34:8", "Matthew 11:28", "Romans 15:13", "2 Corinthians 12:9", "Psalms 55:22",
              "1 Peter 5:7", "Mark 9:23", "Philippians 3:14", "Colossians 3:23", "John 14:27", "Psalms 73:26", "Isaiah 43:19"]

# key -> (the saying, who said it, the scripture, what both are about, how the scripture reflects the saying)
SAYINGS = {
    "steady": ("Slow and steady wins the race.", "From Aesop\u2019s fable of the tortoise and the hare", "Hebrews 12:1", "patience",
               "The tortoise wins by not stopping. Hebrews also pictures life as a race, and it asks for patience rather than speed: lay aside what weighs you down and keep going."),
    "rome": ("Rome wasn\u2019t built in a day.", "Old proverb", "Philippians 1:6", "patience",
             "Good things take time to build, and that includes you. Paul was confident that God finishes the good work he begins in a person, even when it isn\u2019t finished yet."),
    "step": ("A journey of a thousand miles begins with a single step.", "Chinese proverb, from the Tao Te Ching", "Luke 16:10", "faithfulness",
             "Small beginnings matter. Jesus said that someone who is faithful in the smallest thing is faithful in much, so today\u2019s small step counts."),
    "dawn": ("It is always darkest just before the day dawneth.", "Thomas Fuller, 1650", "Psalms 30:5", "hope",
             "Both say that the night doesn\u2019t last. The psalm puts it as a promise: weeping may stay for a night, and joy comes in the morning."),
    "lining": ("Every cloud has a silver lining.", "Old proverb", "Romans 8:28", "hope",
               "The proverb looks for some good in a hard time. Paul goes further: for those who love God, he works all things together for good, even the ones that aren\u2019t good in themselves."),
    "heads": ("Two heads are better than one.", "Old proverb", "Ecclesiastes 4:9-10", "friendship",
              "Ecclesiastes says nearly the same thing, and gives the reason: when one falls, the other is there to lift them up."),
    "words": ("Actions speak louder than words.", "Old proverb", "James 1:22", "obedience",
              "What we do shows what we believe. James asks for the same thing with Scripture: don\u2019t only hear the word, do it."),
    "welldone": ("Well done is better than well said.", "Benjamin Franklin, Poor Richard\u2019s Almanack", "1 John 3:18", "love",
                 "Franklin put deeds above fine speech. John says the same of love: it is shown in what we do and in truth, not only in what we say."),
    "golden": ("One good turn deserves another.", "Old proverb", "Luke 6:31", "kindness",
               "The proverb returns a kindness already received. Jesus asks us to go first, and treat people the way we would like them to treat us."),
    "stitch": ("Make hay while the sun shines.", "Old proverb", "Ecclesiastes 9:10", "work",
               "Both say to use the chance you have today. Ecclesiastes adds how: whatever your hand finds to do, do it with your might."),
    "propose": ("Man proposes, but God disposes.", "Thomas \u00e0 Kempis, The Imitation of Christ", "Proverbs 16:9", "God\u2019s guidance",
                "We make our plans, and the outcome is in God\u2019s hands. The proverb behind it says that a person\u2019s heart plans the way, but the Lord directs the steps."),
    "restless": ("Thou madest us for Thyself, and our heart is restless, until it repose in Thee.", "Augustine, Confessions", "Matthew 11:28", "rest",
                 "Augustine had looked for rest in many places before he found it in God. Jesus gives the invitation himself: come to me, and I will give you rest."),
    "withus": ("The best of all is, God is with us.", "John Wesley, in his last days", "Matthew 28:20", "God\u2019s presence",
               "Near the end of his life, Wesley held on to this one thing. It is the promise Jesus left his disciples with: I am with you always."),
    "humble": ("He that is down needs fear no fall.", "John Bunyan, The Pilgrim\u2019s Progress", "James 4:10", "humility",
               "In Bunyan\u2019s story, a shepherd boy sings this, content with little. James adds the promise: humble yourself before the Lord, and he will lift you up."),
    "grace": ("\u2019Tis grace has brought me safe thus far, and grace will lead me home.", "John Newton, Amazing Grace", "2 Corinthians 12:9", "grace",
              "Newton looked back and saw that grace had carried him, and he trusted it for what was ahead. God told Paul the same: my grace is enough for you."),
    "mysterious": ("God moves in a mysterious way, his wonders to perform.", "William Cowper", "Isaiah 55:8-9", "trust",
                   "Cowper wrote this for people who can\u2019t see what God is doing. Isaiah explains why we often can\u2019t: God\u2019s thoughts and ways are higher than ours."),
    "ages": ("Our God, our help in ages past, our hope for years to come.", "Isaac Watts", "Psalms 90:1", "trust",
             "Watts wrote this hymn from Psalm 90. Its first verse says that God has been his people\u2019s home in every generation, so he can be trusted with the years ahead."),
    "prayer": ("More things are wrought by prayer than this world dreams of.", "Alfred, Lord Tennyson", "James 5:16", "prayer",
               "Tennyson has a dying king ask his friend for prayer. James gives the reason to ask: earnest prayer accomplishes much."),
    "yield": ("To strive, to seek, to find, and not to yield.", "Alfred, Lord Tennyson, Ulysses", "Philippians 3:14", "perseverance",
              "Tennyson\u2019s old sailor won\u2019t stop while there is more ahead. Paul felt that way about following Christ: he kept pressing toward the goal."),
    "doing": ("Let us, then, be up and doing, with a heart for any fate.", "Henry Wadsworth Longfellow, A Psalm of Life", "Galatians 6:9", "perseverance",
              "Longfellow\u2019s poem ends with a call to keep working and to wait for the result. Paul makes the same call, with a promise: we will reap in due season if we don\u2019t give up."),
    "reach": ("Ah, but a man\u2019s reach should exceed his grasp, or what\u2019s a heaven for?", "Robert Browning, Andrea del Sarto", "Ephesians 3:20", "faith",
              "Browning says to aim for more than you can hold. Paul says God can do far more than we ask or even think, so reaching high isn\u2019t foolish."),
    "best": ("Grow old along with me! The best is yet to be.", "Robert Browning, Rabbi Ben Ezra", "Isaiah 46:4", "God\u2019s care",
             "Browning saw the later years as a gift and not a loss. God makes a promise for those years in Isaiah: even to your old age, I will carry you."),
    "candle": ("How far that little candle throws his beams! So shines a good deed in a naughty world.", "William Shakespeare, The Merchant of Venice", "Matthew 5:16", "good works",
               "\u201cNaughty\u201d meant wicked in Shakespeare\u2019s day. He compares a good deed to a light in the dark, and so did Jesus: let your light shine, so that people see it and give glory to God."),
    "malice": ("With malice toward none, with charity for all.", "Abraham Lincoln, 1865", "Ephesians 4:32", "forgiveness",
               "Lincoln asked a country at war with itself to put hatred down. Paul asks the same of us, and gives the reason: forgive, because God has forgiven you."),
    "struggle": ("If there is no struggle there is no progress.", "Frederick Douglass, 1857", "Romans 5:3-4", "perseverance",
                 "Douglass was speaking about the fight to end slavery. Paul had also seen what struggle can produce: it leads to patience, then experience, and then hope."),
    "obstacles": ("Success is to be measured not so much by the position that one has reached in life as by the obstacles which he has overcome while trying to succeed.",
                  "Booker T. Washington, Up from Slavery", "Romans 8:37", "strength",
                  "Washington was born into slavery and measured success by what a person had come through. Paul lists great hardships and says that in all of them we are more than conquerors, through him who loved us."),
    "friend": ("The only way to have a friend is to be one.", "Ralph Waldo Emerson, Friendship", "Proverbs 18:24", "friendship",
               "Proverbs says this too: if you want friends, be friendly. Then it points to a friend who stays closer than a brother."),
    "enthusiasm": ("Nothing great was ever achieved without enthusiasm.", "Ralph Waldo Emerson, Circles", "Colossians 3:23", "work",
                   "Emerson says great work needs your whole heart. Paul says so about all work, and tells us who it is really for: do it heartily, as to the Lord."),
    "storms": ("I\u2019m not afraid of storms, for I\u2019m learning how to sail my ship.", "Louisa May Alcott, Little Women", "Isaiah 43:2", "courage",
               "Amy says this about the troubles life brings. God doesn\u2019t promise that there will be no deep water, but he promises to be with you as you pass through it."),
    "widener": ("Do what you can, with what you\u2019ve got, where you are.", "Squire Bill Widener, quoted by Theodore Roosevelt", "1 Corinthians 15:58", "faithfulness",
                "You don\u2019t need more than you have to begin. Paul says to keep at the Lord\u2019s work, because nothing you do for him is wasted."),
}

VERSES, KEYS = SCRIPTURES[:], list(SAYINGS)
for n, pool in enumerate((VERSES, KEYS)):
    random.Random(1611 + n).shuffle(pool)               # a fixed mixed-up order: nothing repeats until all have been sent


def notice(con, day: date) -> dict:
    """Scriptures and sayings take turns, and everyone gets the same one on the same date."""
    n = day.toordinal()
    if n % 2:
        key = KEYS[n // 2 % len(KEYS)]
        return {"title": "A saying for today", "body": f"\u201c{SAYINGS[key][0]}\u201d Tap to see a scripture that reflects it.",
                "tag": "inspire", "url": f"/?tab=ask&saying={key}"}
    v = home.lookup(con, VERSES[n // 2 % len(VERSES)])
    return {"title": v["reference"], "body": re.sub(r" +([,.;:?!])", r"\1", v["text"]), "tag": "inspire",
            "url": f"/read/{quote(v['book'])}/{v['chapter']}#verse-{v['verse']}"}


def saying(con, key: str) -> dict | None:
    """For Ask, in the shape of an answer there: the question the saying raises, and the reply."""
    if key not in SAYINGS:
        return None
    text, by, ref, about, how = SAYINGS[key]
    return {"question": f"\u201c{text}\u201d ({by}) Where is this reflected in the Bible?",
            "answer": f"{ref} reflects it. [[{ref}]]{how}", "quotes": {ref: home.lookup_range(con, ref)},
            "more": [f"What does {ref} mean?", f"What does the Bible say about {about}?"]}

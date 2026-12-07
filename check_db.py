"""Quick sanity checks. Run after build_db.py:  python check_db.py"""
import sqlite3
from pathlib import Path

con = sqlite3.connect(Path(__file__).parent / "data" / "bible.db")

print("1) Look up an address: Genesis 1:1")
row = con.execute(
    """SELECT b.name, v.chapter, v.verse, v.text
       FROM verses v JOIN books b ON b.id = v.book_id
       WHERE b.name = 'Genesis' AND v.chapter = 1 AND v.verse = 1"""
).fetchone()
print("  ", row)

print("\n2) Search for a word: how many verses contain 'God'?")
(count,) = con.execute(
    "SELECT COUNT(*) FROM verses_fts WHERE verses_fts MATCH 'God'"
).fetchone()
print("  ", count)

print("\n3) First 5 results for 'God', in Bible order")
rows = con.execute(
    """SELECT b.name, v.chapter, v.verse, v.text
       FROM verses_fts f
       JOIN verses v ON v.id = f.rowid
       JOIN books  b ON b.id = v.book_id
       WHERE verses_fts MATCH 'God'
       ORDER BY v.id
       LIMIT 5"""
).fetchall()
for name, ch, vs, text in rows:
    print(f"   {name} {ch}:{vs}  {text[:70]}...")

print("\n4) Phrase search: 'in the beginning'")
rows = con.execute(
    """SELECT b.name, v.chapter, v.verse
       FROM verses_fts f
       JOIN verses v ON v.id = f.rowid
       JOIN books  b ON b.id = v.book_id
       WHERE verses_fts MATCH '"in the beginning"'
       ORDER BY v.id LIMIT 5"""
).fetchall()
print("  ", [f"{n} {c}:{v}" for n, c, v in rows])

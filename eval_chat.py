"""Grade your chosen AI model on 10 sample questions.

  python eval_chat.py            # uses the provider your LLM_* or ANTHROPIC_API_KEY settings select
  python eval_chat.py --show     # also print each answer so you can read what the model wrote
  python eval_chat.py --dry-run  # offline demo with a pretend model, to see the report format

For each answer it checks the things that matter for a scripture app:
  cited      did it cite at least one verse?
  invented   did it cite a verse we never gave it?  (should be 0)
  misquoted  did it put words in quotation marks that are NOT in the retrieved verses?  (should be 0)
"""
import re
import sys

from app import chat, search
from app.llm import get_llm

QUESTIONS = [
    "What does the Bible say about forgiveness?",
    "What does it teach about anxiety?",
    "Who was Moses?",
    "What is faith?",
    "What does the Bible say about love?",
    "How should I treat my enemies?",
    "What is the Sermon on the Mount about?",
    "What does the Bible say about money and riches?",
    "Tell me about David and Goliath",
    "What does scripture say about the dead being raised?",
]
QUOTE_RE = re.compile(r'[“"]([^”"]{12,})[”"]')


def norm(s: str) -> str:
    return " ".join(re.findall(r"[a-z0-9]+", s.lower()))


def canon(s: str) -> str:
    return re.sub(r"\ban\b", "a", norm(s))       # old English "an Hebrew" vs "a Hebrew" is not a misquote


def unsupported_quotes(answer: str, pool: str) -> list[str]:
    """Quoted phrases whose words are not in the retrieved verses. Quotes joined with ... or / are checked piece by piece."""
    bad = []
    for q in QUOTE_RE.findall(answer):
        for piece in re.split(r"\u2026|\.\.\.|\s/\s", q):
            if len(norm(piece).split()) >= 3 and canon(piece) not in canon(pool):
                bad.append(q)
                break
    return bad


class DryRunLLM:
    """Pretend model: quotes a real retrieved verse, and every 4th answer invents a citation."""
    n = 0

    def complete(self, system, messages, max_tokens=900):
        if "JSON array" in system:
            return '["love"]'
        DryRunLLM.n += 1
        m = re.search(r"\[([^\]]+? \d+:\d+)\] (.+)", messages[-1]["content"])
        ref, text = m.group(1), m.group(2)
        out = f'The text says "{" ".join(text.split()[:6])}" [{ref}].'
        return out + (" Also see [Hezekiah 9:9]." if DryRunLLM.n % 4 == 0 else "")


def main():
    dry = "--dry-run" in sys.argv
    llm = DryRunLLM() if dry else get_llm()
    if llm is None:
        sys.exit("No AI configured. Set LLM_BASE_URL (and LLM_MODEL / LLM_API_KEY) or ANTHROPIC_API_KEY, or use --dry-run.")
    con = search.connect()
    rows = []
    print(f"{'#':>2}  {'cited':>5} {'invented':>8} {'misquoted':>9}  question")
    for i, q in enumerate(QUESTIONS, 1):
        r = chat.answer_question(con, llm, q, [])
        if r["mode"] != "ai":
            rows.append((q, None)); print(f"{i:>2}  (no AI answer: {r['mode']})  {q}"); continue
        pool = norm(" ".join(v["text"] for v in r["verses"]))
        misq = unsupported_quotes(r["answer"], pool)
        rows.append((q, (len(r["cited"]), len(r["unverified"]), len(misq))))
        print(f"{i:>2}  {len(r['cited']):>5} {len(r['unverified']):>8} {len(misq):>9}  {q}")
        if "--show" in sys.argv: print("      ANSWER: " + r["answer"][:1500].replace("\n", " "))
        for bad in r["unverified"]: print(f"      invented citation: [{bad}]")
        for bad in misq: print(f"      misquote: “{bad[:70]}”")
    graded = [x for _, x in rows if x]
    if graded:
        clean = sum(1 for c, inv, mq in graded if c > 0 and inv == 0 and mq == 0)
        print(f"\nClean answers (cited, nothing invented, nothing misquoted): {clean} of {len(graded)}")
        print("Rule of thumb: aim for 9+ of 10 before showing the app to others.")


if __name__ == "__main__":
    main()

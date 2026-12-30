"""The one place that talks to the app's own database (shared posts and accounts, not the Bible text).

SQLite file by default (data/community.db). Set DATABASE_URL to a Postgres address (for example Neon) and
the same code uses that instead, so everything survives redeploys.
"""
import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path

_schema: list[str] = []
_columns: list[tuple[str, str, str, str]] = []
_ready: set[tuple[str, str, int]] = set()


def register(*statements: str) -> None:
    """Each module lists the tables it needs. {id} becomes an auto-numbered primary key."""
    _schema.extend(statements)


def add_column(table: str, column: str, definition: str, then: str = "") -> None:
    """A column that came after its table went live. `then` runs once, just after it is added."""
    _columns.append((table, column, definition, then))


def target() -> tuple[str, str]:
    url = os.environ.get("DATABASE_URL", "").strip()
    if url:
        return "pg", url
    return "sqlite", os.environ.get("COMMUNITY_DB") or str(Path(__file__).parent.parent / "data" / "community.db")


class Con:
    """A connection whose SQL is written with ? and translated for Postgres. Values always travel as
    parameters, never inside the SQL text, so nothing a visitor types can become SQL."""

    def __init__(self, kind: str, raw):
        self.kind, self.raw = kind, raw

    def run(self, sql: str, params: tuple = ()) -> list[tuple]:
        cur = self.raw.execute(sql.replace("?", "%s") if self.kind == "pg" else sql, params)
        return [tuple(r) for r in cur.fetchall()] if cur.description else []


@contextmanager
def connect():
    kind, where = target()
    if kind == "pg":
        import psycopg
        # prepare_threshold=None keeps this working behind connection poolers such as Neon's
        raw = psycopg.connect(where, autocommit=True, prepare_threshold=None, connect_timeout=10)
    else:
        Path(where).parent.mkdir(parents=True, exist_ok=True)
        raw = sqlite3.connect(where, isolation_level=None)
    con = Con(kind, raw)
    try:
        key = (kind, where, len(_schema) + len(_columns))
        if key not in _ready:
            for statement in _schema:
                con.run(statement.replace("{id}", "BIGSERIAL PRIMARY KEY" if kind == "pg" else "INTEGER PRIMARY KEY AUTOINCREMENT"))
            for table, column, definition, then in _columns:
                if column not in [c[0] for c in raw.execute(f"SELECT * FROM {table} LIMIT 0").description]:
                    con.run(f"ALTER TABLE {table} ADD COLUMN {'IF NOT EXISTS ' if kind == 'pg' else ''}{column} {definition}")
                    if then:
                        con.run(then)
            _ready.add(key)
        yield con
    finally:
        raw.close()


@contextmanager
def transaction():
    """All of the statements inside happen, or none of them do."""
    with connect() as con:
        con.run("BEGIN" if con.kind == "pg" else "BEGIN IMMEDIATE")
        try:
            yield con
        except BaseException:
            con.run("ROLLBACK")
            raise
        con.run("COMMIT")


def run(sql: str, params: tuple = ()) -> list[tuple]:
    with connect() as con:
        return con.run(sql, params)

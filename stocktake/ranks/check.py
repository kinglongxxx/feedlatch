"""Reproduce the two-site recount example with Python 3 and SQLite >= 3.25."""
import csv
import hashlib
import io
import sqlite3
from decimal import Decimal
from pathlib import Path

HERE = Path(__file__).resolve().parent
EXPECTED = "841aa9fc0a01c9664179ce759f1d51de061eac49be7359568666e9ffaf41fd43"


def load():
    data = (HERE / "dispatch-9600.csv").read_bytes()
    if hashlib.sha256(data).hexdigest() != EXPECTED:
        raise ValueError("This example accepts only the unedited synthetic CSV.")
    db = sqlite3.connect(":memory:")
    db.execute("""CREATE TABLE variance(
        src INTEGER PRIMARY KEY,
        sku TEXT NOT NULL,
        location TEXT NOT NULL,
        qty INTEGER,
        cents INTEGER,
        UNIQUE (location, sku),
        CHECK (cents IS NULL OR (qty IS NOT NULL AND
              (qty * cents > 0 OR (qty = 0 AND cents = 0))))
    )""")
    reader = csv.reader(io.StringIO(data.decode("utf-8-sig"), newline=""))
    next(reader)
    for record, (sku, location, _, book, counted, amount) in enumerate(reader, 2):
        units = int(counted) - int(book) if counted else None
        cents = int(Decimal(amount) * 100) if amount else None
        db.execute("INSERT INTO variance VALUES (?,?,?,?,?)",
                   (record, sku, location, units, cents))
    db.executescript((HERE / "ranks.sql").read_text(encoding="utf-8"))
    return db


def show(db):
    print("Rows, distinct codes, equal, uncounted, differing, differing without value")
    print(db.execute("""SELECT count(*), count(DISTINCT sku), sum(qty = 0),
        sum(qty IS NULL), sum(qty <> 0), sum(qty <> 0 AND cents IS NULL)
        FROM variance""").fetchone())
    print("Location, list, capped slots, slots including ties")
    for row in db.execute("""SELECT location, bucket, sum(place <= 20),
        sum(with_ties <= 20) FROM places GROUP BY location, bucket
        ORDER BY location, bucket"""):
        print(row)
    for view in ("jobs", "tied_jobs"):
        print(view, "slots, jobs, codes alone, sheets of up to 8 per site")
        print(db.execute(f"""SELECT sum(slots), count(*), count(DISTINCT sku),
            (SELECT sum((n + 7) / 8) FROM
               (SELECT count(*) AS n FROM {view} GROUP BY location))
            FROM {view}""").fetchone())


if __name__ == "__main__":
    con = load()
    try:
        show(con)
    finally:
        con.close()

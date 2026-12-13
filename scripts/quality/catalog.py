"""Private, incremental PDF index. Requires Python 3.11, SQLite FTS5 and Poppler."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sqlite3
import subprocess
import unicodedata

MANIFEST = Path(__file__).resolve().parents[2] / 'content/knowledge/sources.json'


def normalize(value):
    value = unicodedata.normalize("NFKC", value)
    value = value.translate(str.maketrans('كيىۀة', 'کییهه'))
    return re.sub(r'[\u200d-\u200f\u202a-\u202e\u0640\u064b-\u0654]', '', value).replace('\u200c', ' ')


def inspect(path, digest):
    info = subprocess.check_output(["pdfinfo", path], env={"LC_ALL": "C"}).decode()
    pages = int(re.search(r"^Pages:\s+(\d+)", info, re.M)[1])
    text = subprocess.check_output(["pdftotext", path, "-"], stderr=subprocess.DEVNULL).decode()
    parts = text.split("\f")
    if len(parts) != pages + 1:
        raise ValueError(path)
    # Low text volume is an OCR triage signal, not a claim about readability.
    low = [i for i, p in enumerate(parts[:pages], 1) if sum(c.isalnum() for c in p) < 50]
    return dict(file=path.name, sha256=digest, pages=pages, lowTextPages=low), parts[:pages]


def index(db, folder):
    db.execute("CREATE TABLE IF NOT EXISTS sources (sha256 TEXT PRIMARY KEY, metadata TEXT)")
    db.execute("CREATE VIRTUAL TABLE IF NOT EXISTS pages USING fts5(sha256 UNINDEXED, pdf_page UNINDEXED, body)")
    known = {row['sha256']: row for row in json.loads(MANIFEST.read_text())}
    files = sorted((p for p in folder.rglob('*') if p.is_file() and p.suffix.lower()=='.pdf'),
                   key=lambda p: p.name)
    if not files:
        raise SystemExit('No PDFs found')
    for path in files:
        with path.open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
        if db.execute("SELECT 1 FROM sources WHERE sha256=?", (digest,)).fetchone():
            if digest in known:
                with db:
                    db.execute("UPDATE sources SET metadata=? WHERE sha256=?",
                               (json.dumps(known[digest], ensure_ascii=False), digest))
            continue
        row, texts = inspect(path.resolve(), digest)
        if digest in known:
            if known[digest]['pages'] != row['pages']:
                raise ValueError(path)
            row = known[digest]
        else:
            row.update(kind='در انتظار شناسایی', rawExam=False)
        with db:
            db.execute("INSERT INTO sources VALUES (?,?)", (digest, json.dumps(row, ensure_ascii=False)))
            db.executemany("INSERT INTO pages VALUES (?,?,?)",
                           ((digest, i, normalize(p)) for i,p in enumerate(texts, 1)))
    print(json.dumps([json.loads(s) for s, in db.execute("SELECT metadata FROM sources ORDER BY sha256")],
                     ensure_ascii=False, indent=2))


def search(db, query):
    terms = re.findall(r'\w+', normalize(query))
    if not terms:
        raise SystemExit("Enter a search term")
    match = ' AND '.join('"' + t + '"' for t in terms)
    for metadata, page, excerpt in db.execute("""
        SELECT metadata, pdf_page, snippet(pages,2,'[',']','…',14)
        FROM pages JOIN sources USING(sha256) WHERE pages MATCH ?
        ORDER BY rank LIMIT 25""", (match,)):
        print(json.loads(metadata)['file'], page, ' '.join(excerpt.split()))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('database', type=Path)
    task = parser.add_mutually_exclusive_group(required=True)
    task.add_argument('--index', type=Path)
    task.add_argument('--search')
    args = parser.parse_args()
    if args.search and not args.database.exists():
        parser.error('Index PDFs first')
    with sqlite3.connect(args.database) as connection:
        if args.index:
            index(connection, args.index)
        else:
            search(connection, args.search)

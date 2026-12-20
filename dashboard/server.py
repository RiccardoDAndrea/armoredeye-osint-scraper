"""Local, read-only DuckDB dashboard. Run with the project's .venv Python."""

import argparse
import json
import re
from datetime import datetime, timezone
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

import duckdb

ROOT = Path(__file__).resolve().parent
LOCATIONS = json.loads((ROOT / "locations.json").read_text(encoding="utf-8"))
ORIGINS = json.loads((ROOT / "source_origins.json").read_text(encoding="utf-8"))
ORIGIN_COUNTRIES = {country["code"]: country for country in ORIGINS["countries"]}
PATTERNS = [(location, re.compile(r"(?<!\w)(?:" + "|".join(re.escape(alias) for alias in location["aliases"]) + r")(?!\w)", re.IGNORECASE)) for location in LOCATIONS]
SQL = """
SELECT a.id, s.source_key, s.name AS source_name, au.name AS author_name,
       a.title, a.description, t.content, t.full_text, a.url, a.published_at
FROM main.articles AS a
LEFT JOIN main.article_texts AS t ON t.article_id = a.id
LEFT JOIN main.sources AS s ON s.id = a.source_id
LEFT JOIN main.authors AS au ON au.id = a.author_id
ORDER BY a.published_at DESC NULLS LAST, a.id DESC
LIMIT 10000
"""


def source_origin(url):
    # Match the actual publishing host, never a country mentioned in the article.
    try:
        parsed = urlsplit(url or "")
        host = (parsed.hostname or "").lower().rstrip(".") if parsed.scheme in ("http", "https") else ""
    except ValueError:
        host = ""
    matches = [(len(domain), publisher) for publisher in ORIGINS["publishers"]
               for domain in publisher["domains"] if host == domain or host.endswith("." + domain)]
    publisher = max(matches, key=lambda match: match[0])[1] if matches else None
    country = ORIGIN_COUNTRIES[publisher["country_code"]] if publisher else None
    return {
        "source_domain": host,
        "source_country_code": country["code"] if country else "unknown",
        "source_country": country["name"] if country else "Unbekannt",
        "source_publisher": publisher["name"] if publisher else None,
        "source_reference": publisher["reference_url"] if publisher else None,
        "source_reference_label": publisher["reference_label"] if publisher else None,
        "source_checked_on": ORIGINS["checked_on"] if publisher else None,
        "source_origin_note": publisher["note"] if publisher else "Noch keine belegte Zuordnung für diese Domain. Sprache und Domain-Endung werden nicht als Herkunftsnachweis verwendet.",
    }


def load_articles(db_path):
    if not db_path.is_file():
        raise FileNotFoundError("Datenbank nicht gefunden. Pfad mit --db angeben.")
    connection = duckdb.connect(str(db_path), read_only=True)
    try:
        total = connection.execute("SELECT count(*) FROM main.articles").fetchone()[0]
        result = connection.execute(SQL)
        names = [column[0] for column in result.description]
        articles = [dict(zip(names, row)) for row in result.fetchall()]
    finally:
        connection.close()
    for article in articles:
        article.update(source_origin(article["url"]))
        date = article["published_at"]
        article["published_at"] = date.isoformat() if date else None
        text = f"{article['title'] or ''} {article['description'] or ''}"
        article["locations"] = [place["code"] for place, pattern in PATTERNS if pattern.search(text)]
    return {"articles": articles, "locations": [{k: v for k, v in place.items() if k != "aliases"} for place in LOCATIONS],
            "source_countries": ORIGINS["countries"],
            "total": total, "truncated": total > len(articles), "loaded_at": datetime.now(timezone.utc).isoformat()}


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, db_path, **kwargs):
        self.db_path = db_path
        super().__init__(*args, directory=str(ROOT / "static"), **kwargs)

    def json_response(self, payload, status=200):
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if urlsplit(self.path).path != "/api/articles":
            return super().do_GET()
        try:
            self.json_response(load_articles(self.db_path))
        except FileNotFoundError as error:
            self.json_response({"error": str(error)}, 404)
        except duckdb.IOException:
            self.json_response({"error": "Datenbank nicht lesbar oder gesperrt. DBeaver, DuckDB-Konsole und schreibende Skripte schliessen, dann erneut laden."}, 409)
        except duckdb.Error:
            self.json_response({"error": "Die Datenbank konnte nicht abgefragt werden. Erwartet werden articles, article_texts, sources und authors im Schema main."}, 500)


def main():
    parser = argparse.ArgumentParser(description="ArmoredEye Nachrichten-Dashboard")
    parser.add_argument("--db", type=Path, default=ROOT.parent / "Scripts/database/armoredeye_newspaper.duckdb")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", args.port), partial(Handler, db_path=args.db.resolve()))
    print(f"ArmoredEye: http://127.0.0.1:{args.port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()

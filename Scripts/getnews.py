import configparser
import json
import time
from datetime import datetime, timedelta
from pathlib import Path

import trafilatura
from newsapi import NewsApiClient


SCRIPT_DIR = Path(__file__).resolve().parent
CONFIG_FILE = SCRIPT_DIR / "credentials.conf"
JSON_FILE = SCRIPT_DIR / "getnews_json" / "battlefield_changes.json"

QUERY = "Ukraine AND (battlefield OR frontline OR territory OR gains OR map)"
DOMAINS = (
    "understandingwar.org,kyivindependent.com,ukrinform.net,"
    "euromaidanpress.com,kyivpost.com,english.nv.ua,united24media.com"
)


def get_api_key():
    """Liest den NewsAPI-Schlüssel aus der Konfigurationsdatei.

    Args:
        Keine Parameter.

    Returns:
        str: Der API-Schlüssel aus dem Abschnitt ``[newsapi]`` und dem Feld
        ``apikey`` in der Datei ``credentials.conf``.
    """
    config = configparser.ConfigParser()
    config.read(CONFIG_FILE)
    return config.get("newsapi", "apikey")


def get_news(api_key):
    """Ruft aktuelle Artikel von der NewsAPI ab.

    Zuerst wird mit dem festgelegten Domain-Filter gesucht. Falls dabei keine
    Treffer gefunden werden, wird die Anfrage einmal ohne Domain-Filter
    wiederholt.

    Args:
        api_key (str): Gültiger API-Schlüssel für newsapi.org.

    Returns:
        dict: Antwort der NewsAPI mit Status, Trefferzahl und einer Liste im
        Feld ``articles``.
    """
    today = datetime.today()
    start = today - timedelta(days=5)

    client = NewsApiClient(api_key=api_key)
    parameters = {
        "q": QUERY,
        "from_param": start.strftime("%Y-%m-%d"),
        "to": today.strftime("%Y-%m-%d"),
        "language": "en",
        "sort_by": "relevancy",
        "page_size": 100,
    }

    result = client.get_everything(domains=DOMAINS, **parameters)

    if result.get("totalResults", 0) == 0:
        print("Keine Treffer mit Domain-Filter. Versuche ohne Filter...")
        result = client.get_everything(**parameters)

    return result


def get_full_text(url):
    """Lädt eine Webseite und extrahiert den eigentlichen Artikeltext.

    Args:
        url (str): Vollständige URL des Artikels.

    Returns:
        str | None: Extrahierter Artikeltext. Bei einem Download- oder
        Extraktionsfehler wird ``None`` zurückgegeben.
    """
    try:
        page = trafilatura.fetch_url(url)
        if page:
            return trafilatura.extract(
                page,
                include_comments=False,
                include_tables=False,
            )
    except Exception as error:
        print(f"Fehler beim Laden von {url}: {error}")

    return None


def load_saved_data():
    """Lädt die bereits gespeicherten Nachrichten aus der JSON-Datei.

    Wenn die Datei noch nicht existiert, wird eine leere NewsAPI-ähnliche
    Datenstruktur erzeugt.

    Args:
        Keine Parameter.

    Returns:
        dict: Gespeicherte Daten mit den Feldern ``status``, ``totalResults``
        und ``articles``.
    """
    if not JSON_FILE.exists():
        return {"status": "ok", "totalResults": 0, "articles": []}

    with open(JSON_FILE, encoding="utf-8") as file:
        return json.load(file)


def save_data(data):
    """Speichert alle Nachrichten formatiert in der JSON-Datei.

    Der Zielordner wird automatisch erstellt, falls er noch nicht existiert.

    Args:
        data (dict): Zu speichernde Nachrichtendaten inklusive Artikelliste.

    Returns:
        None: Die Funktion schreibt die Daten nur in eine Datei.
    """
    JSON_FILE.parent.mkdir(parents=True, exist_ok=True)
    with open(JSON_FILE, "w", encoding="utf-8") as file:
        json.dump(data, file, indent=4, ensure_ascii=False)


def update_database():
    """Überträgt die gespeicherte JSON-Datei in die DuckDB-Datenbank.

    Die Importfunktion aus ``database/database.py`` übernimmt dabei die
    Duplikatprüfung und Zuordnung zu den Datenbanktabellen. Ein Fehler wird
    ausgegeben, beendet aber nicht das gesamte Skript.

    Args:
        Keine Parameter.

    Returns:
        None: Das Ergebnis wird direkt in DuckDB gespeichert.
    """
    try:
        from database.database import load_articles_from_json

        _, totals = load_articles_from_json(JSON_FILE)
        print(f"Artikel in DuckDB: {totals['articles']}")
    except Exception as error:
        print(f"DuckDB konnte nicht aktualisiert werden: {error}")


def main():
    """Führt die komplette News-ETL-Pipeline aus.

    Die Funktion lädt Nachrichten, entfernt bereits bekannte URLs, lädt den
    Volltext nur für neue Artikel, hängt diese an die JSON-Datei an und
    aktualisiert anschließend DuckDB.

    Args:
        Keine Parameter.

    Returns:
        None: Ergebnisse werden in der JSON-Datei und in DuckDB gespeichert.
    """
    try:
        fetched_data = get_news(get_api_key())
    except Exception as error:
        print(f"NewsAPI-Abfrage fehlgeschlagen: {error}")
        return

    saved_data = load_saved_data()
    saved_articles = saved_data["articles"]
    saved_urls = {article["url"] for article in saved_articles if article.get("url")}

    new_articles = [
        article
        for article in fetched_data.get("articles", [])
        if article.get("url") and article["url"] not in saved_urls
    ]

    for number, article in enumerate(new_articles, start=1):
        print(f"[{number}/{len(new_articles)}] Neuer Artikel: {article['url']}")
        article["full_text"] = get_full_text(article["url"]) or article.get("content", "")
        time.sleep(1)

    saved_articles.extend(new_articles)
    saved_data["status"] = fetched_data.get("status", "ok")
    saved_data["totalResults"] = len(saved_articles)

    save_data(saved_data)
    update_database()

    print(f"Neue Artikel: {len(new_articles)}")
    print(f"Artikel insgesamt: {len(saved_articles)}")


if __name__ == "__main__":
    main()

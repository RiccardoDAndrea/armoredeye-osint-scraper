# ArmoredEye Dashboard

Lokaler Prototyp mit HTML, CSS und JavaScript in getrennten Dateien. Python liest
die bestehende DuckDB ausschliesslich lesend; die Verbindung wird nach jeder
Abfrage geschlossen. Keine Schreibzugriffe auf die Nachrichtendatenbank.

## Start

Vom Projektordner `armoredeye-osint-scraper`:

```bash
.venv/bin/python dashboard/server.py
```

Browser: http://127.0.0.1:8765

Alternativer Pfad oder Port:

```bash
.venv/bin/python dashboard/server.py --db /pfad/zur/datenbank.duckdb --port 8766
```

Das vorhandene Paket `duckdb` reicht aus. DBeaver, die DuckDB-Konsole und
schreibende Skripte muessen die Datenbank freigeben, bevor das Dashboard liest.
Der Server lauscht ausschliesslich auf dem lokalen Rechner.

## Dateien

- `static/index.html`: Aufbau und Bedienelemente
- `static/styles.css`: Layout und responsive Darstellung
- `static/theme.css`: dunkle Markenfarben und Typografie passend zu riccardo-dandrea.com
- `static/workspace.css`: OSINT-Arbeitsansicht, Kartenwerkzeuge und Analysebereiche
- `static/app.js`: Karte, Filter, Merkliste, Artikeldetails und CSV-Export
- `server.py`: HTTP-Server und `/api/articles`
- `locations.json`: Ortsnamen und ungefaehre Landeskoordinaten
- `source_origins.json`: belegte Mediensitze mit Domain-Zuordnung und Beleg-Links
- `static/vendor/`: Leaflet und Lucide einschliesslich Lizenzen

## Daten und Grenzen

Die SQL-Abfrage verbindet `articles`, `article_texts`, `sources` und `authors`.
Auch Artikel ohne Text werden angezeigt. Der Prototyp laedt hoechstens die
neuesten 10.000 Artikel und weist bei einer Kuerzung darauf hin.

Die Karte zaehlt Artikel mit erkannten Ortsbezug pro Land. Die Zuordnung nutzt
ein begrenztes Woerterbuch fuer Titel und Beschreibung, keine bestaetigten
Ereignisorte und keine Geokodierung. Ein Artikel kann mehreren Laendern
zugeordnet sein. Die Marker liegen naeherungsweise in der Landesmitte.
Nicht erkannte Ortsbezüge bleiben in der Liste und sind separat filterbar.

Zeitraumfilter beziehen sich auf die aktuelle Browserzeit. Merkliste im
Browser-LocalStorage; CSV-Export enthaelt den gesamten aktuellen Filter, nicht
nur die sichtbare Seite. Leere Datenbankwerte werden in CSV als leere Felder
exportiert; fuehrende Formelzeichen werden fuer Tabellenprogramme maskiert.

Kartenkacheln werden bei OpenStreetMap geladen und brauchen Internet.
Artikeltexte werden dabei nicht an den Kartenanbieter uebermittelt. Karten-
und Iconbibliothek werden lokal ausgeliefert.

## Medienherkunft

Der Filter `Mediensitz`, die entsprechende Kartenansicht und die Verteilung
`Medienherkunft` beziehen sich auf den dokumentierten Anbietersitz, nicht auf
den Ereignisort, den Sitz aller Eigentuemer oder die Nationalitaet der Autoren.
Bei Agenturtexten und Weiterveroeffentlichungen ist der Domain-Anbieter nicht
unbedingt der urspruengliche Urheber. Es werden weder Wahrheitsgehalt noch
politische Ausrichtung automatisch bewertet.

Der kuratierte Katalog in `source_origins.json` ist bewusst unvollstaendig.
Nicht belegte Domains bleiben `Unbekannt`, auch wenn ihr Name einer bekannten
Quelle aehnelt. Die Zuordnung vergleicht den tatsaechlichen Host der Artikel-URL
mit der registrierten Domain oder deren Subdomain. Sprach- und TLD-Heuristiken
werden nicht verwendet. Beleg und Pruefdatum stehen in den Artikeldetails und
im CSV-Export. Die Kartenpositionen sind ungefaehre Landesmittelpunkte.

Ein Land mit `0` im Filter hat aktuell keine zugeordneten Artikel im geladenen
Bestand. Die Verteilung zaehlt Artikel, nicht unabhaengige Redaktionen; mehrere
Medien koennen einen Eigentuemer haben. Auch Unbekannt zaehlt zum Nenner.

Nach Aenderungen am Python-Code oder am Quellenkatalog den Server neu starten.

## Arbeitsansicht

Die Aktivitaetszeitleiste zaehlt veroeffentlichte Artikel des aktuellen Filters.
Bei langen Zeitraeumen werden mehrere Kalendertage je Balken zusammengefasst;
der genaue Zeitraum und die Artikelzahl stehen am jeweiligen Balken. Ein Klick
setzt den Datumsfilter. Die Quellenliste filtert nach dem ausgewaehlten Anbieter.
Undatierte Artikel werden neben der Zeitleiste separat ausgewiesen.

Kartenkoordinaten beziehen sich auf die aktuelle Cursorposition. Markerfarben
unterscheiden Ortsbezuege von Mediensitzen und zeigen keine Gefahrenstufe an.
Die UTC-Uhr zeigt die aktuelle Zeit; der separat genannte letzte Artikel macht
den Veroeffentlichungsstand des Datenbestands sichtbar. Es werden keine
Echtzeitmeldungen oder Schaetzungen ueber Gefahrenlagen generiert.

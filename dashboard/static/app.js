"use strict";

const $ = (id) => document.getElementById(id);
const state = {
  articles: [],
  locations: [],
  sourceCountries: [],
  mapMode: "events",
  filtered: [],
  visible: 30,
  saved: new Set(),
  savedOnly: false,
  map: null,
  layer: null,
  loadedAt: null,
};
try {
  state.saved = new Set(
    JSON.parse(localStorage.getItem("armoredeye:saved") || "[]"),
  );
} catch (_) {
  /* Storage is optional. */
}
const icons = () => window.lucide?.createIcons();
const number = (value) => new Intl.NumberFormat("de-DE").format(value);
const escapeHTML = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ],
  );
const sourceName = (article) =>
  article.source_name || article.source_key || "Unbekannte Quelle";
const locationName = (code) =>
  state.locations.find((place) => place.code === code)?.name || code;
const originName = (code) =>
  state.sourceCountries.find((country) => country.code === code)?.name ||
  "Unbekannt";
const dateLabel = (value) =>
  value
    ? new Date(value).toLocaleString("de-DE", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "Ohne Datum";

function showNotice(message = "") {
  $("notice").textContent = message;
  $("notice").hidden = !message;
}

function worldView() {
  state.map?.fitBounds(
    [
      [-58, -175],
      [76, 179],
    ],
    { padding: [6, 6], maxZoom: 2 },
  );
}

function initMap() {
  if (!window.L) {
    $("map-error").hidden = false;
    return;
  }
  state.map = L.map("map", {
    zoomControl: false,
    minZoom: 0,
    maxZoom: 8,
    worldCopyJump: true,
    zoomSnap: 0.25,
  }).setView([25, 16], 2);
  worldView();
  L.control.zoom({ position: "topleft" }).addTo(state.map);
  const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 19,
  }).addTo(state.map);
  let successes = 0;
  tiles.on("tileload", () => {
    successes++;
    $("map-error").hidden = true;
  });
  tiles.on("tileerror", () => {
    if (!successes) {
      $("map-error").textContent =
        "Kartenhintergrund nicht erreichbar. Ortsmarkierungen bleiben verfügbar.";
      $("map-error").hidden = false;
    }
  });
  state.layer = L.layerGroup().addTo(state.map);
  const grid = L.layerGroup().addTo(state.map);
  const gridStyle = { color: "#87aec1", weight: 0.6, opacity: 0.18, interactive: false };
  for (let lat = -60; lat <= 60; lat += 30) L.polyline([[lat, -180], [lat, 180]], gridStyle).addTo(grid);
  for (let lng = -180; lng <= 180; lng += 30) L.polyline([[-80, lng], [80, lng]], gridStyle).addTo(grid);
  state.map.on("mousemove", ({ latlng }) => {
    $("map-coordinates").textContent = `${Math.abs(latlng.lat).toFixed(2)}° ${latlng.lat >= 0 ? "N" : "S"} / ${Math.abs(latlng.wrap().lng).toFixed(2)}° ${latlng.wrap().lng >= 0 ? "E" : "W"}`;
  });
  new ResizeObserver(() => {
    state.map.invalidateSize();
    if (!$(state.mapMode === "sources" ? "source-country" : "country").value)
      worldView();
  }).observe($("map"));
}

function countryCounts(articles) {
  const counts = new Map();
  for (const article of articles)
    for (const code of article.locations)
      counts.set(code, (counts.get(code) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
}

function chooseCountry(code) {
  const filter = $(state.mapMode === "sources" ? "source-country" : "country");
  filter.value = filter.value === code ? "" : code;
  applyFilters();
  const place = (
    state.mapMode === "sources" ? state.sourceCountries : state.locations
  ).find((item) => item.code === code);
  if (place && filter.value) state.map?.setView([place.lat, place.lng], 4);
}

function renderMap(counts) {
  const sourceMode = state.mapMode === "sources";
  $("map-surface").classList.toggle("source-map", sourceMode);
  const places = sourceMode ? state.sourceCountries : state.locations;
  if (sourceMode)
    counts = originCounts(state.filtered).filter(
      ([code]) => code !== "unknown",
    );
  state.layer?.clearLayers();
  if (state.map)
    for (const [code, count] of counts) {
      const place = places.find((item) => item.code === code);
      if (!place) continue;
      const prominent = count >= counts[0][1] * 0.3;
      const size = prominent ? 54 : Math.min(38, 22 + Math.log2(count + 1) * 1.5);
      L.marker([place.lat, place.lng], {
        icon: L.divIcon({
          className: `marker-count ${prominent ? "prominent" : ""} ${sourceMode ? "source-marker" : ""}`,
          html: `${prominent ? `<span class="marker-code">${escapeHTML(code)}</span>` : ""}<span class="marker-value">${number(count)}</span>`,
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
        }),
        title: `${place.name}: ${count} Artikel`,
      })
        .bindTooltip(`${escapeHTML(place.name)} · ${number(count)} Artikel`)
        .on("click", () => chooseCountry(code))
        .addTo(state.layer);
    }
  const selected = $(sourceMode ? "source-country" : "country").value;
  const name = sourceMode ? originName : locationName;
  $("map-title").textContent = sourceMode
    ? "Mediensitze im Überblick"
    : "Geografischer Überblick";
  $("map-unit").textContent = sourceMode
    ? "Artikel nach Mediensitz"
    : "Artikel je Land";
  $("map-basis").textContent = sourceMode
    ? "belegter Anbietersitz"
    : "ungefähre Zuordnung";
  $("regions-subtitle").textContent = sourceMode
    ? "Häufigste Mediensitze"
    : "Häufigste Ortsbezüge";
  $("map").setAttribute(
    "aria-label",
    sourceMode
      ? "Weltkarte mit Artikelhäufigkeit nach Mediensitz"
      : "Weltkarte mit Artikelhäufigkeit je Ortsbezug",
  );
  $("map-summary").textContent = selected
    ? selected === "unmapped" || selected === "unknown"
      ? sourceMode
        ? "Mediensitz nicht zugeordnet"
        : "Artikel ohne erkannten Ortsbezug"
      : `${sourceMode ? "Mediensitz" : "Ortsbezug"}: ${name(selected)}`
    : sourceMode
      ? `${number(counts.length)} Herkunftsländer · ${number(state.filtered.filter((a) => a.source_country_code === "unknown").length)} Artikel ohne Zuordnung`
      : `${number(counts.length)} Länder · Mehrfachzuordnung möglich`;
  $("clear-country").hidden = !selected;
  $("regions").innerHTML =
    counts
      .slice(0, 3)
      .map(
        ([code, count]) =>
          `<button class="region ${selected === code ? "selected" : ""}" data-country="${code}"><span class="region-name">${escapeHTML(name(code))}</span><span class="region-count">${number(count)} Artikel</span><span class="region-bar"><span style="width:${(100 * count) / counts[0][1]}%"></span></span></button>`,
      )
      .join("") || '<div class="empty">Keine Ortsbezüge im Filter.</div>';
}

function originCounts(articles) {
  const counts = new Map();
  for (const article of articles)
    counts.set(
      article.source_country_code,
      (counts.get(article.source_country_code) || 0) + 1,
    );
  return [...counts].sort((a, b) => b[1] - a[1]);
}

function renderOrigins() {
  const total = state.filtered.length;
  const known = state.filtered.filter(
    (article) => article.source_country_code !== "unknown",
  ).length;
  $("origin-coverage").textContent =
    `${number(known)} / ${number(total)} Artikel zugeordnet`;
  $("origin-distribution").innerHTML =
    originCounts(state.filtered)
      .map(([code, count]) => {
        const sources = [
          ...new Set(
            state.filtered
              .filter((article) => article.source_country_code === code)
              .map(sourceName),
          ),
        ];
        const share = total ? Math.round((count / total) * 100) : 0;
        return `<button class="origin-row ${$("source-country").value === code ? "selected" : ""}" data-origin="${escapeHTML(code)}" aria-label="Mediensitz ${escapeHTML(originName(code))}: ${number(count)} Artikel"><span class="origin-country">${escapeHTML(originName(code))}</span><span class="origin-track"><span style="width:${share}%"></span></span><span class="origin-amount">${number(count)} <small>${share} %</small></span><span class="origin-sources">${escapeHTML(sources.slice(0, 3).join(" · "))}${sources.length > 3 ? ` · +${sources.length - 3}` : ""}</span></button>`;
      })
      .join("") ||
    '<div class="empty">Keine Artikel im aktuellen Filter.</div>';
}

function localDateValue(timestamp) {
  const date = new Date(timestamp);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

function dateBoundary(value, nextDay = false) {
  if (!value) return null;
  const [year, month, day] = value.split("-").map(Number);
  // Local calendar days, including 23/25-hour days at daylight-saving changes.
  const date = new Date(0);
  date.setFullYear(year, month - 1, day);
  date.setHours(0, 0, 0, 0);
  if (nextDay) date.setDate(date.getDate() + 1);
  return date.getTime();
}

function renderAnalysis() {
  const dates = state.filtered.map(article => Date.parse(article.published_at)).filter(Number.isFinite);
  const from = $("date-from").value;
  const to = $("date-to").value;
  const customActive = $("period").value === "custom" && Boolean(from || to);
  $("clear-dates").disabled = $("timeline-reset").disabled = !customActive;
  $("feed-count").textContent = number(state.filtered.length);
  $("activity-summary").textContent = `${number(dates.length)} Artikel mit Veröffentlichungsdatum`;
  $("activity-undated").textContent = dates.length === state.filtered.length ? "" : `${number(state.filtered.length - dates.length)} ohne Datum`;
  if (!dates.length) {
    $("activity-bars").innerHTML = '<div class="empty">Keine datierten Artikel im Filter.</div>';
    $("activity-axis").textContent = "";
    $("activity-window").textContent = "Kein Veröffentlichungszeitraum";
  } else {
    // Bucket local calendar days, avoiding daylight-saving gaps in elapsed hours.
    const ordinal = timestamp => { const date = new Date(timestamp); return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000; };
    const first = ordinal(Math.min(...dates));
    const last = ordinal(Math.max(...dates));
    const daysPerBucket = Math.max(1, Math.ceil((last - first + 1) / 30));
    const bins = Array.from({ length: Math.floor((last - first) / daysPerBucket) + 1 }, (_, index) => ({ from: first + index * daysPerBucket, to: Math.min(last, first + (index + 1) * daysPerBucket - 1), count: 0 }));
    for (const date of dates) bins[Math.floor((ordinal(date) - first) / daysPerBucket)].count++;
    const value = day => new Date(day * 86400000).toISOString().slice(0, 10);
    const label = day => new Date(day * 86400000).toLocaleDateString("de-DE", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
    const peak = Math.max(...bins.map(bin => bin.count));
    $("activity-bars").style.setProperty("--bins", bins.length);
    $("activity-bars").innerHTML = bins.map(bin => `<button class="activity-bar ${bin.count === peak ? "peak" : ""}" data-window-from="${value(bin.from)}" data-window-to="${value(bin.to)}" title="${label(bin.from)}${bin.to === bin.from ? "" : ` – ${label(bin.to)}`}: ${number(bin.count)} Artikel" aria-label="${label(bin.from)} bis ${label(bin.to)}: ${number(bin.count)} Artikel" ${bin.count ? "" : "disabled"}><span class="activity-bar-fill" style="height:${Math.max(2, bin.count / peak * 100)}%"></span></button>`).join("");
    $("activity-axis").innerHTML = `<span>${label(first)}</span><span>${daysPerBucket === 1 ? "Tageswerte" : `${daysPerBucket}-Tage-Intervalle`}</span><span>${label(last)}</span>`;
    $("activity-window").textContent = `${label(first)} — ${label(last)}`;
  }
  const sources = new Map();
  for (const article of state.filtered) sources.set(sourceName(article), (sources.get(sourceName(article)) || 0) + 1);
  $("top-sources-list").innerHTML = [...sources].sort((a,b) => b[1] - a[1]).slice(0, 5).map(([name, count], index) => `<button class="top-source" data-source="${escapeHTML(name)}"><span class="source-rank">${String(index + 1).padStart(2, "0")}</span><span class="top-source-name">${escapeHTML(name)}</span><strong>${number(count)}</strong><span>${Math.round(count / state.filtered.length * 100)} %</span><i data-lucide="arrow-up-right"></i></button>`).join("") || '<div class="empty">Keine Quellen im Filter.</div>';
}

function syncDateRange(initialize = false) {
  const custom = $("period").value === "custom";
  if (custom && initialize && !$("date-from").value && !$("date-to").value) {
    const dates = state.articles.map(article => Date.parse(article.published_at)).filter(Number.isFinite);
    if (dates.length) {
      $("date-from").value = localDateValue(Math.min(...dates));
      $("date-to").value = localDateValue(Math.max(...dates));
    }
  }
  $("date-from").max = $("date-to").value;
  $("date-to").min = $("date-from").value;
  const invalid = custom && Boolean($("date-from").value && $("date-to").value && $("date-from").value > $("date-to").value);
  $("date-error").textContent = invalid ? "Das Enddatum darf nicht vor dem Startdatum liegen." : "";
  $("date-error").hidden = !invalid;
  for (const id of ["date-from", "date-to"]) $(id).setAttribute("aria-invalid", String(invalid));
  return !invalid;
}

function applyFilters() {
  const query = $("search").value.trim().toLocaleLowerCase();
  const period = $("period").value;
  const validRange = syncDateRange();
  const from = period === "custom" ? dateBoundary($("date-from").value) : period === "all" ? null : Date.now() - Number(period) * 86400000;
  const until = period === "custom" ? dateBoundary($("date-to").value, true) : null;
  const source = $("source").value;
  const country = $("country").value;
  const origin = $("source-country").value;
  const direction = $("sort").value === "oldest" ? 1 : -1;
  state.filtered = state.articles
    .filter((article) => {
      if (!validRange) return false;
      if (state.savedOnly && !state.saved.has(article.id)) return false;
      if (source && sourceName(article) !== source) return false;
      if (origin && article.source_country_code !== origin) return false;
      if (from !== null || until !== null) {
        const published = Date.parse(article.published_at);
        if (!Number.isFinite(published) || (from !== null && published < from) || (until !== null && published >= until)) return false;
      }
      if (
        country === "unmapped"
          ? article.locations.length
          : country && !article.locations.includes(country)
      )
        return false;
      return (
        !query ||
        [
          article.title,
          article.description,
          article.content,
          article.full_text,
          article.author_name,
          sourceName(article),
        ].some((value) =>
          String(value || "")
            .toLocaleLowerCase()
            .includes(query),
        )
      );
    })
    .sort((a, b) => {
      if (!a.published_at) return b.published_at ? 1 : a.id - b.id;
      if (!b.published_at) return -1;
      return (
        direction * (Date.parse(a.published_at) - Date.parse(b.published_at)) ||
        a.id - b.id
      );
    });
  state.visible = 30;
  const counts = countryCounts(state.filtered);
  $("stat-articles").textContent = number(state.filtered.length);
  $("stat-countries").textContent = number(counts.length);
  $("stat-sources").textContent = number(
    new Set(state.filtered.map(sourceName)).size,
  );
  $("stat-unmapped").textContent = number(
    state.filtered.filter((article) => !article.locations.length).length,
  );
  $("stat-total").textContent =
    `von ${number(state.articles.length)} geladenen Artikeln`;
  $("export").disabled = !state.filtered.length;
  $("saved-count").textContent = state.saved.size;
  renderMap(counts);
  renderOrigins();
  renderAnalysis();
  renderArticles();
}

function renderArticles() {
  $("article-list").innerHTML =
    state.filtered
      .slice(0, state.visible)
      .map(
        (article) => `<article class="article">
    <div class="article-record"><span>AE-${String(article.id).padStart(5, "0")}</span><span class="record-type">QUELLENBERICHT</span></div>
    <div class="article-meta"><span class="article-source">${escapeHTML(sourceName(article))}</span><time class="article-date" ${article.published_at ? `datetime="${escapeHTML(article.published_at)}"` : ""}>${escapeHTML(dateLabel(article.published_at))}</time></div>
    <div class="article-origin ${article.source_country_code === "unknown" ? "unknown" : ""}"><i data-lucide="building-2"></i>Mediensitz: ${escapeHTML(article.source_country || "Unbekannt")}</div>
    <button class="article-title" data-article="${article.id}">${escapeHTML(article.title || "Ohne Titel")}</button>
    ${article.description ? `<p class="article-excerpt">${escapeHTML(article.description)}</p>` : ""}
    <div class="article-bottom"><div class="article-places">${
      article.locations
        .slice(0, 3)
        .map(
          (code) =>
            `<span class="place-tag"><i data-lucide="map-pin"></i>${escapeHTML(locationName(code))}</span>`,
        )
        .join("") || '<span class="place-tag">Ohne Ortszuordnung</span>'
    }${article.locations.length > 3 ? `<span class="place-tag">+${article.locations.length - 3}</span>` : ""}</div>
    <button class="article-bookmark ${state.saved.has(article.id) ? "saved" : ""}" data-save="${article.id}" aria-label="${state.saved.has(article.id) ? "Aus Merkliste entfernen" : "Artikel merken"}" title="${state.saved.has(article.id) ? "Aus Merkliste entfernen" : "Artikel merken"}"><i data-lucide="bookmark"></i></button></div></article>`,
      )
      .join("") ||
    `<div class="empty">${state.savedOnly ? "Keine gemerkten Artikel im aktuellen Filter." : "Keine Artikel für diese Filter gefunden."}</div>`;
  $("load-more").hidden = state.filtered.length <= state.visible;
  $("load-more").textContent =
    `Weitere Artikel (${number(state.filtered.length - state.visible)})`;
  icons();
}

function toggleSaved(id) {
  state.saved.has(id) ? state.saved.delete(id) : state.saved.add(id);
  try {
    localStorage.setItem("armoredeye:saved", JSON.stringify([...state.saved]));
  } catch (_) {
    showNotice(
      "Merkliste kann in diesem Browser nur für diese Sitzung gespeichert werden.",
    );
  }
  applyFilters();
}

function showArticle(id) {
  const article = state.articles.find((item) => item.id === id);
  if (!article) return;
  let safeURL = "";
  try {
    const url = new URL(article.url);
    if (["https:", "http:"].includes(url.protocol)) safeURL = url.href;
  } catch (_) {
    /* Missing or malformed source URL. */
  }
  $("article-detail").innerHTML =
    `<div class="detail-meta">${escapeHTML(sourceName(article))} · ${escapeHTML(dateLabel(article.published_at))}</div><h2 class="detail-title">${escapeHTML(article.title)}</h2><div class="detail-meta">${escapeHTML(article.author_name || "Autor unbekannt")}<br>Ortsbezug: ${escapeHTML(article.locations.map(locationName).join(", ") || "Nicht zugeordnet")}</div><div class="detail-text">${escapeHTML(article.full_text || article.content || article.description || "Kein Artikeltext gespeichert.")}</div><div class="detail-actions">${safeURL ? `<a class="button" href="${escapeHTML(safeURL)}" target="_blank" rel="noopener noreferrer"><i data-lucide="external-link"></i>Original öffnen</a>` : ""}<button class="button" data-save="${article.id}"><i data-lucide="bookmark"></i>${state.saved.has(article.id) ? "Aus Merkliste entfernen" : "Artikel merken"}</button></div><p class="detail-note">Ortsbezüge aus Titel und Beschreibung; Markierungen liegen näherungsweise in der Landesmitte.</p>`;
  const provenance = document.createElement("section");
  provenance.className = "provenance";
  provenance.innerHTML = `<h3>Medienherkunft</h3><dl><div><dt>Anbieter</dt><dd>${escapeHTML(article.source_publisher || sourceName(article))}</dd></div><div><dt>Publikationsdomain</dt><dd>${escapeHTML(article.source_domain || "Unbekannt")}</dd></div><div><dt>Mediensitz</dt><dd>${escapeHTML(article.source_country || "Unbekannt")}</dd></div><div><dt>Zuordnungsstand</dt><dd>${escapeHTML(article.source_checked_on || "Noch nicht geprüft")}</dd></div></dl><p>${escapeHTML(article.source_origin_note)}</p><p class="origin-note">Der Anbietersitz belegt weder den Aufnahmeort noch politische Ausrichtung oder Wahrheitsgehalt. Er kann vom Sitz des Eigentümers und vom Urheber eines Agenturtextes abweichen.</p>`;
  if (article.source_reference) {
    try {
      const evidence = new URL(article.source_reference);
      if (["https:", "http:"].includes(evidence.protocol)) {
        const link = document.createElement("a");
        link.href = evidence.href;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = article.source_reference_label || "Beleg öffnen";
        provenance.append(link);
      }
    } catch (_) {
      /* Invalid evidence links are omitted. */
    }
  }
  $("article-detail").append(provenance);
  icons();
  $("article-dialog").showModal();
}

async function fetchArticles() {
  const serverHint =
    "Dashboard über den Python-Server öffnen: http://127.0.0.1:8765. " +
    "Start im Projektordner: .venv/bin/python dashboard/server.py";
  if (!["http:", "https:"].includes(window.location.protocol))
    throw new Error(serverHint);
  let response;
  try {
    response = await fetch("/api/articles");
  } catch (_) {
    throw new Error("Der Datenserver ist nicht erreichbar. " + serverHint);
  }
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.toLowerCase().includes("application/json"))
    throw new Error(
      `Die Datenabfrage liefert keine JSON-Daten (HTTP ${response.status}). ` +
        serverHint,
    );
  let data;
  try {
    data = await response.json();
  } catch (_) {
    throw new Error(
      "Der Datenserver hat ungültige JSON-Daten geliefert. Bitte erneut laden.",
    );
  }
  if (!response.ok)
    throw new Error(
      data?.error ||
        `Daten konnten nicht geladen werden (HTTP ${response.status}).`,
    );
  if (!data || !Array.isArray(data.articles) || !Array.isArray(data.locations))
    throw new Error(
      "Die Serverantwort enthält keine gültigen Artikeldaten. " + serverHint,
    );
  return data;
}

async function loadData() {
  $("refresh").disabled = true;
  $("refresh").classList.add("busy");
  showNotice();
  try {
    const data = await fetchArticles();
    if (!Array.isArray(data.source_countries))
      throw new Error(
        "Der Python-Server verwendet noch die alte Version. Server mit Strg+C beenden und .venv/bin/python dashboard/server.py erneut starten.",
      );
    state.articles = data.articles;
    state.locations = data.locations;
    state.sourceCountries = data.source_countries;
    state.loadedAt = data.loaded_at;
    const publishedDates = state.articles.map(article => Date.parse(article.published_at)).filter(Number.isFinite);
    if (publishedDates.length) {
      $("dataset-latest").textContent = `Letzter Artikel: ${dateLabel(new Date(Math.max(...publishedDates)).toISOString())}`;
      $("dataset-range").textContent = `Bestand: ${new Date(Math.min(...publishedDates)).toLocaleDateString("de-DE")} – ${new Date(Math.max(...publishedDates)).toLocaleDateString("de-DE")}`;
    } else {
      $("dataset-latest").textContent = "Keine datierten Artikel";
      $("dataset-range").textContent = "";
    }
    const previousSource = $("source").value;
    const previousCountry = $("country").value;
    $("source").innerHTML =
      '<option value="">Alle Quellen</option>' +
      [...new Set(state.articles.map(sourceName))]
        .sort((a, b) => a.localeCompare(b))
        .map(
          (source) =>
            `<option value="${escapeHTML(source)}">${escapeHTML(source)}</option>`,
        )
        .join("");
    $("source").value = [...$("source").options].some(
      (option) => option.value === previousSource,
    )
      ? previousSource
      : "";
    $("country").innerHTML =
      '<option value="">Alle Länder</option><option value="unmapped">Ohne Zuordnung</option>' +
      state.locations
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name, "de"))
        .map(
          (place) =>
            `<option value="${place.code}">${escapeHTML(place.name)}</option>`,
        )
        .join("");
    $("country").value = previousCountry;
    const previousOrigin = $("source-country").value;
    const totals = new Map(originCounts(state.articles));
    $("source-country").innerHTML =
      '<option value="">Alle Herkunftsländer</option>' +
      state.sourceCountries
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name, "de"))
        .map(
          (country) =>
            `<option value="${country.code}">${escapeHTML(country.name)} (${number(totals.get(country.code) || 0)})</option>`,
        )
        .join("") +
      `<option value="unknown">Unbekannt (${number(totals.get("unknown") || 0)})</option>`;
    $("source-country").value = previousOrigin;
    $("connection-label").textContent = "DuckDB verbunden";
    document.querySelector(".connection").className = "connection ready";
    $("updated").textContent = `Stand: ${dateLabel(state.loadedAt)}`;
    if (data.truncated)
      showNotice(
        `Der Prototyp zeigt die neuesten 10.000 von ${number(data.total)} Artikeln.`,
      );
    applyFilters();
  } catch (error) {
    showNotice(error.message);
    $("connection-label").textContent = "Verbindung unterbrochen";
    document.querySelector(".connection").className = "connection failed";
    if (state.loadedAt)
      $("updated").textContent =
        `Letzter erfolgreicher Stand: ${dateLabel(state.loadedAt)}`;
    else {
      $("article-list").innerHTML =
        '<div class="empty">Keine Daten geladen.</div>';
      $("stat-total").textContent = "Datenbank nicht erreichbar";
      $("map-summary").textContent = "Keine Daten geladen";
    }
  } finally {
    $("refresh").disabled = false;
    $("refresh").classList.remove("busy");
  }
}

function exportCSV() {
  const fields = [
    "id",
    "source_key",
    "source_domain",
    "source_country_code",
    "source_country",
    "source_publisher",
    "source_reference",
    "source_reference_label",
    "source_checked_on",
    "source_origin_note",
    "author_name",
    "title",
    "content",
    "full_text",
    "url",
    "published_at",
    "locations",
  ];
  const quote = (value) => {
    let text = Array.isArray(value)
      ? value.map(locationName).join("; ")
      : String(value ?? "");
    if (/^[=+@\-\t\r]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  const csv =
    "\uFEFF" +
    [
      fields.map(quote).join(","),
      ...state.filtered.map((article) =>
        fields.map((field) => quote(article[field])).join(","),
      ),
    ].join("\r\n");
  const url = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `armoredeye_${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$("filters").addEventListener("submit", (event) => event.preventDefault());
let searchTimer;
$("search").addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(applyFilters, 180);
});
$("period").addEventListener("change", () => {
  if ($("period").value !== "custom") {
    $("date-from").value = "";
    $("date-to").value = "";
  }
  syncDateRange(true);
  applyFilters();
});
for (const id of ["date-from", "date-to"]) {
  $(id).addEventListener("input", () => {
    $("period").value = "custom";
    applyFilters();
  });
  $(id).addEventListener("click", () => {
    if (typeof $(id).showPicker === "function") {
      try { $(id).showPicker(); } catch (_) { /* Native date input remains available. */ }
    }
  });
}
for (const id of ["source", "country", "source-country", "sort"])
  $(id).addEventListener("change", applyFilters);
$("reset").addEventListener("click", () => {
  HTMLFormElement.prototype.reset.call($("filters"));
  $("sort").value = "newest";
  applyFilters();
  worldView();
});
$("clear-country").addEventListener("click", () => {
  $(state.mapMode === "sources" ? "source-country" : "country").value = "";
  applyFilters();
  worldView();
});
$("map-reset").addEventListener("click", worldView);
$("map-fullscreen").hidden = !document.fullscreenEnabled;
$("map-fullscreen").addEventListener("click", async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await $("map-surface").requestFullscreen();
  } catch (_) { showNotice("Vollbild konnte in diesem Browser nicht geöffnet werden."); }
});
document.addEventListener("fullscreenchange", () => {
  const active = document.fullscreenElement === $("map-surface");
  $("map-fullscreen").innerHTML = `<i data-lucide="${active ? "minimize" : "maximize"}"></i>`;
  $("map-fullscreen").title = active ? "Vollbild beenden" : "Karte im Vollbild";
  $("map-fullscreen").setAttribute("aria-label", $("map-fullscreen").title);
  state.map?.invalidateSize();
  icons();
});
function clearDateFilter() {
  $("period").value = "all";
  $("date-from").value = $("date-to").value = "";
  applyFilters();
}
$("clear-dates").addEventListener("click", clearDateFilter);
$("timeline-reset").addEventListener("click", clearDateFilter);
$("analysis-jump").addEventListener("click", () => $("analysis").scrollIntoView({block: "start"}));
$("sources-jump").addEventListener("click", () => $("origins-section").scrollIntoView({block: "start"}));
for (const input of document.querySelectorAll('input[name="map-mode"]'))
  input.addEventListener("change", () => {
    state.mapMode = input.value;
    renderMap(countryCounts(state.filtered));
    worldView();
  });
$("refresh").addEventListener("click", loadData);
$("export").addEventListener("click", exportCSV);
$("load-more").addEventListener("click", () => {
  state.visible += 30;
  renderArticles();
});
$("close-dialog").addEventListener("click", () => $("article-dialog").close());
$("article-dialog").addEventListener("click", (event) => {
  if (event.target === $("article-dialog")) {
    const rect = event.target.getBoundingClientRect();
    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    )
      event.target.close();
  }
});
document.addEventListener("click", (event) => {
  const article = event.target.closest("[data-article]");
  const save = event.target.closest("[data-save]");
  const country = event.target.closest("[data-country]");
  const origin = event.target.closest("[data-origin]");
  const windowFilter = event.target.closest("[data-window-from]");
  const sourceFilter = event.target.closest("[data-source]");
  if (windowFilter) {
    $("period").value = "custom";
    $("date-from").value = windowFilter.dataset.windowFrom;
    $("date-to").value = windowFilter.dataset.windowTo;
    applyFilters();
  }
  if (sourceFilter) {
    $("source").value = sourceFilter.dataset.source;
    applyFilters();
  }
  if (article) showArticle(Number(article.dataset.article));
  if (country) chooseCountry(country.dataset.country);
  if (origin) {
    $("source-country").value =
      $("source-country").value === origin.dataset.origin
        ? ""
        : origin.dataset.origin;
    applyFilters();
  }
  if (save) {
    toggleSaved(Number(save.dataset.save));
    if ($("article-dialog").open) {
      $("article-dialog").close();
      showArticle(Number(save.dataset.save));
    }
  }
});
for (const [id, savedOnly] of [
  ["world-view", false],
  ["saved-view", true],
])
  $(id).addEventListener("click", () => {
    state.savedOnly = savedOnly;
    $("page-title").textContent = savedOnly ? "Merkliste" : "Globales Lagebild";
    $("world-view").classList.toggle("active", !savedOnly);
    $("saved-view").classList.toggle("active", savedOnly);
    applyFilters();
  });
function updateClock() {
  const now = new Date();
  $("workspace-clock").dateTime = now.toISOString();
  $("workspace-clock").textContent = `${now.toLocaleTimeString("de-DE", {timeZone: "UTC"})} UTC`;
}
updateClock();
setInterval(updateClock, 1000);
icons();
initMap();
loadData();

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(Boolean)); return e; };
const day = iso => new Date(iso + "T12:00:00").toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"});
const fold = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
let movies = [];
let everyMovie = null;  // the full catalog, fetched the first time someone asks for it
let theatres = null;  // movies in or near US theatres, fetched the same way
const inTheatres = () => $("svc").value === "theatre";
const BATCH = 48;
let limit = BATCH;
const FILTERS = ["q", "lang", "dub", "svc", "kind", "genre", "seen", "range"];
const TV = new URLSearchParams(location.search).has("tv");  // the Samsung TV app opens this page as /?tv
const isDoc = m => m.genres.includes("Documentary");

const HOME = "Hindi", RECENT = "30";  // the language and time period chosen when the page opens
const langOptions = [...$("lang").options], languages = langOptions.map(o => o.value).filter(Boolean);
let hidden = new Set();  // languages a signed-in person chose not to see
const home = () => hidden.has(HOME) ? "" : HOME;

// What a person marks on a movie. Kept in this browser, so everyone who opens the page has their own, or in their account while signed in.
const BOOKMARK = "M17 3H7c-1.1 0-2 .9-2 2v16l7-3 7 3V5c0-1.1-.9-2-2-2z";
const THUMB = "M1 21h4V9H1v12zm22-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z";
const MARKS = {
  watched: {key: "watched-movies", off: "Mark as watched", on: "✓ Watched"},
  saved: {key: "saved-movies", off: "Add to watch list", on: "On watch list", icon: BOOKMARK},
  liked: {key: "liked-movies", off: "Like", on: "Liked", icon: THUMB},
  disliked: {key: "disliked-movies", off: "Dislike", on: "Disliked", icon: THUMB},
};
const OPPOSITE = {liked: "disliked", disliked: "liked"};
const fields = Object.keys(MARKS);
const marks = Object.fromEntries(fields.map(f => [f, new Set()]));
let saveToAccount = null;  // set by account.js while someone is signed in
const stored = f => { try { const a = JSON.parse(localStorage.getItem(MARKS[f].key)); return Array.isArray(a) ? a : []; } catch { return []; } };
const store = (f, ids) => localStorage.setItem(MARKS[f].key, JSON.stringify([...ids]));
function readMarks() { for (const f of fields) marks[f] = new Set(stored(f)); }
readMarks();
addEventListener("storage", e => { if (!saveToAccount && (e.key === null || fields.some(f => MARKS[f].key === e.key))) { readMarks(); draw(); } });  // changed in another tab
window.watchedPage = {
  localMarks: () => Object.fromEntries(fields.map(f => [f, stored(f)])),
  forgetLocal(moved) { for (const f of fields) store(f, stored(f).filter(id => !moved[f].includes(id))); },
  useAccount(save) { saveToAccount = save; if (!save) { readMarks(); draw(); } },
  languages,
  hideLanguages(names) {  // from the account of whoever is signed in; an empty list shows everything
    const next = languages.filter(l => names.includes(l));
    if (next.join() === [...hidden].join() || next.length === languages.length) return;
    hidden = new Set(next);
    const now = $("lang").value;
    $("lang").replaceChildren(...langOptions.filter(o => !hidden.has(o.value)));
    $("lang").value = hidden.has(now) ? home() : now;
    limit = BATCH;
    draw();
  },
  showMarks(ids) {
    if (fields.every(f => ids[f].length === marks[f].size && ids[f].every(id => marks[f].has(id)))) return;  // our own change coming back
    for (const f of fields) marks[f] = new Set(ids[f]);
    draw();
  },
};

// An outline that the styles in index.html fill in once the button is selected
function icon(shape) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), path = document.createElementNS(svg.namespaceURI, "path");
  svg.setAttribute("viewBox", "-1 -1 26 26");
  svg.setAttribute("aria-hidden", "true");
  path.setAttribute("d", shape);
  svg.append(path);
  return svg;
}

// Watched, watch list, Like and Dislike. A Like also offers the suggestions it leads to.
function markButtons(m) {
  const row = el("div", {className: "marks"}), buttons = {};
  const ideas = el("button", {type: "button", className: "ideas", textContent: "See suggestions", onclick: () => setView("picks", true)});
  const show = () => {
    for (const f of fields) {
      const on = marks[f].has(m.id), text = MARKS[f][on ? "on" : "off"];
      buttons[f].replaceChildren(...(MARKS[f].icon ? [icon(MARKS[f].icon)] : []), text);
      buttons[f].setAttribute("aria-pressed", on);
      buttons[f].setAttribute("aria-label", `${text.replace("✓ ", "")}: ${m.title}`);
    }
    ideas.hidden = !marks.liked.has(m.id) || !m.genres.length || view === "picks";
    row.closest(".movie")?.classList.toggle("watched", marks.watched.has(m.id));
  };
  const put = (f, on) => { on ? marks[f].add(m.id) : marks[f].delete(m.id); };
  function toggle(f) {
    if (!saveToAccount) readMarks();
    const before = Object.fromEntries(fields.map(g => [g, marks[g].has(m.id)]));
    const change = {[f]: !before[f]};
    if (change[f] && before[OPPOSITE[f]]) change[OPPOSITE[f]] = false;  // liking a movie takes back a dislike
    for (const g in change) put(g, change[g]);
    if (saveToAccount) saveToAccount(Object.fromEntries(Object.entries(change).map(([g, on]) => [g, {[m.id]: on}])))
      .catch(() => { for (const g in change) put(g, before[g]); draw(); });
    else try { for (const g in change) store(g, marks[g]); }
    catch { alert("This browser is blocking saved data, so your marks will be lost when you close the page."); }
    show();
    if ((f === "watched" && $("seen").value) || (f === "saved" && view === "list")) {  // it no longer belongs here; keep keyboard users in place
      const all = () => [...document.querySelectorAll(`#list .${f}`)], at = all().indexOf(buttons[f]);
      draw();
      const left = all();
      (left[Math.min(at, left.length - 1)] || $("seen")).focus({preventScroll: true});
    }
  }
  for (const f of fields) row.append(buttons[f] = el("button", {type: "button", className: f, onclick: () => toggle(f)}));
  row.append(ideas);
  show();
  return row;
}

// a picture that turns into its stand-in when there is no picture or it fails to load
function picture(src, className, standIn, eager) {
  if (!src) return standIn();
  const img = el("img", {className, alt: "", loading: eager ? "eager" : "lazy", decoding: "async"});
  img.onerror = () => img.replaceWith(standIn() || "");
  img.src = src;
  return img;
}
const poster = m => picture(m.poster, "poster", () => el("div", {className: "poster", textContent: "No poster"}));
function scene(m, eager) {
  const fromPoster = () => picture(m.poster, "scene soft", () => null, eager);
  return picture(eager ? m.scene : m.scene.replace("/w1280/", "/w780/"), "scene", fromPoster, eager);
}
const face = p => picture(p.photo, "face", () => {
  const f = el("div", {className: "face", textContent: p.name.split(/\s+/).map(w => [...w][0]).slice(0, 2).join("")});
  f.setAttribute("aria-hidden", "true");
  return f;
});

function rating(m) {
  if (TV && m.imdb_rating === null && !m.tmdb_score) return "";  // links don't open there, so there is nothing to show
  const rated = m.imdb_rating !== null;
  const r = el(m.imdb_id ? "a" : "div", {className: "rating"},
    (rated || m.tmdb_score) && el("b", {textContent: (rated ? m.imdb_rating : m.tmdb_score).toFixed(1)}),
    // OMDb often lags behind IMDb, so a missing rating doesn't mean IMDb has none
    el("span", {textContent: rated ? `IMDb, ${m.imdb_votes} votes` : (m.tmdb_score ? "TMDB score" : "") +
      (m.imdb_id && !TV ? (m.tmdb_score ? " · see IMDb" : "See IMDb rating") : m.tmdb_score ? "" : "Not rated")}));
  if (m.imdb_id) r.href = `https://www.imdb.com/title/${encodeURIComponent(m.imdb_id)}/`;
  return r;
}
const phone = matchMedia("(pointer: coarse)").matches;
// Phones open a service's app only for addresses that app has claimed, which differ from the ones that suit a computer.
// Amazon's own app banner uses primevideo.com; amazon.com and watch.amazon.com stayed in Safari when tried on an iPhone.
const primeApp = url => phone ? url.replace(/^https:\/\/www\.amazon\.com\/gp\/video\/detail\/([\w.-]+).*$/, "https://www.primevideo.com/detail/$1") : url;
// Straight to the movie's page on the service when the refresh knows it. Hulu has no search address, so there it is the where-to-watch page.
const PLATFORMS = {
  "Netflix": {name: "Netflix", search: m => `https://www.netflix.com/search${phone ? "/" : ""}?q=${encodeURIComponent(m.title)}`},
  "Prime Video": {name: "Amazon Prime", css: "prime", open: primeApp, search: m => `https://www.${phone ? "primevideo.com" : "amazon.com/gp/video"}/search?phrase=${encodeURIComponent(m.title)}`},
  "Hulu": {name: "Hulu", css: "hulu", search: m => m.watch},
};
const services = m => m.services.map(s => {
  const p = PLATFORMS[s], direct = m.links?.[s];
  const a = el("a", {className: `service ${p.css || ""}`, textContent: p.name, target: "_blank", rel: "noopener", href: direct ? p.open?.(direct) ?? direct : p.search(m)});
  a.setAttribute("aria-label", `${direct ? "Open" : "Find"} ${m.title} on ${p.name} (opens in a new tab)`);
  return a;
});
// Shown on movies from the theatre list: when it opened, and whether it can already be watched at home
function showing(m) {
  if (!m.stage) return null;
  const at = m.services.map(s => PLATFORMS[s].name).join(" and ");
  const stage = {playing: "Playing in US theatres now.", open: `Opened in US theatres ${day(m.theatre)}.`, soon: m.theatre ? `Opens in US theatres ${day(m.theatre)}${m.early ? `, with some showings from ${day(m.early)}` : ""}.` : "Opening soon in US theatres.",
    maybe: `Opened in India ${day(m.theatre)}. US showings aren't confirmed, so check showtimes.`}[m.stage];
  return el("p", {className: "showing"}, stage + " ",
    at ? el("b", {textContent: `Already on ${at}`}) : "Not on Netflix, Amazon Prime or Hulu yet.");
}

// Theatres near the visitor, from OpenStreetMap. It doesn't know what they are playing, so each links to a search for this movie's showtimes.
const MILES = 25;
let here = null;  // {lat, lon, theatres}, only until the page is closed
const google = words => `https://www.google.com/search?q=${encodeURIComponent(words)}`;
const link = (text, href, label) => { const a = el("a", {textContent: text, href, target: "_blank", rel: "noopener"}); a.setAttribute("aria-label", `${label} (opens in a new tab)`); return a; };
function miles(a, b) {
  const r = Math.PI / 180, h = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2;
  return 7918 * Math.asin(Math.sqrt(h));
}
async function askMap(url, options) {
  const r = await fetch(url, {...options, signal: AbortSignal.timeout(25000)});
  if (!r.ok) throw r.status;
  return r.json();
}
async function findTheatres(place) {
  const q = `[out:json][timeout:20];nwr["amenity"="cinema"]["name"](around:${Math.round(MILES * 1609)},${place.lat},${place.lon});out center tags;`;
  const get = () => askMap("https://overpass-api.de/api/interpreter", {method: "POST", body: new URLSearchParams({data: q})});
  const found = await get().catch(async () => { await new Promise(r => setTimeout(r, 2000)); return get(); });  // it is often busy for a moment
  const seen = new Set();
  return found.elements.map(e => ({name: e.tags.name, city: e.tags["addr:city"] || "", away: miles(place, e.center || e)}))
    .sort((a, b) => a.away - b.away).filter(t => !seen.has(t.name + t.city) && seen.add(t.name + t.city));
}
function nearby(m) {
  if (!m.stage || TV) return null;  // the TV app has no location and can't open links
  const box = el("div", {className: "near", hidden: true}), say = el("p"), places = el("ol");
  say.setAttribute("role", "status");
  const zip = el("input", {type: "text", inputMode: "numeric", autocomplete: "postal-code", maxLength: 5, placeholder: "ZIP code"});
  zip.setAttribute("aria-label", "ZIP code");
  const form = el("form", {hidden: true}, zip, el("button", {textContent: "Find"}));
  const move = el("button", {type: "button", textContent: "Use a ZIP code", hidden: true, onclick: () => askZip("")});
  box.append(link("See all showtimes", google(`${m.title} ${m.language} movie showtimes near me`), `Showtimes for ${m.title} near you`), say, form, places, move);
  const askZip = why => { say.textContent = why || "Enter a US ZIP code."; form.hidden = false; move.hidden = true; places.replaceChildren(); zip.focus(); };
  function list() {
    form.hidden = true;
    move.hidden = false;
    say.textContent = here.theatres.length ? `Closest theatres. They may not all be showing ${m.title}, so check the showtimes.` : `No theatres found within ${MILES} miles.`;
    places.replaceChildren(...here.theatres.slice(0, 8).map(t => el("li", {},
      link(t.name, google(`${m.title} showtimes ${t.name} ${t.city}`), `Showtimes for ${m.title} at ${t.name}`),
      el("small", {textContent: ` ${[t.city, `${t.away.toFixed(1)} miles`].filter(Boolean).join(", ")}`}))),
      el("li", {className: "from"}, el("small", {}, "Theatres from ", link("OpenStreetMap contributors", "https://www.openstreetmap.org/copyright", "OpenStreetMap copyright"))));
  }
  async function look(lat, lon) {
    const place = {lat: Number(lat).toFixed(2), lon: Number(lon).toFixed(2)};  // about half a mile, so the exact spot isn't sent
    say.textContent = "Looking for theatres…";
    try { here = {...place, theatres: await findTheatres(place)}; list(); }
    catch { say.textContent = "The theatre list couldn't be loaded. Try again in a minute, or use See all showtimes."; move.hidden = false; }
  }
  form.onsubmit = async e => {
    e.preventDefault();
    if (!/^\d{5}$/.test(zip.value.trim())) { say.textContent = "Enter a 5-digit US ZIP code."; return; }
    say.textContent = "Looking for theatres…";
    try {
      const [at] = await askMap(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=us&postalcode=${zip.value.trim()}`);
      if (at) await look(at.lat, at.lon); else say.textContent = "That ZIP code wasn't found.";
    } catch { say.textContent = "The ZIP code couldn't be looked up. Try again in a minute, or use See all showtimes."; }
  };
  const open = el("button", {type: "button", className: "nearby", textContent: "Theatres near me", onclick: () => {
    box.hidden = !box.hidden;
    open.setAttribute("aria-expanded", !box.hidden);
    if (box.hidden) return;
    if (here) { list(); return; }
    if (!navigator.geolocation) { askZip(""); return; }
    say.textContent = "Allow your browser to share your location, or enter a ZIP code.";
    form.hidden = false;
    navigator.geolocation.getCurrentPosition(p => look(p.coords.latitude, p.coords.longitude),
      () => { if (!here) askZip("Your location isn't available. Enter a US ZIP code instead."); }, {timeout: 15000, maximumAge: 6e5});
  }});
  open.setAttribute("aria-expanded", false);
  return el("div", {className: "theatres"}, open, box);
}
// With a language chosen, a dubbed movie is one made in another language. With all languages, every movie counts as an original,
// and a movie in a hidden language still shows if it is dubbed into one that isn't hidden.
function inLanguage(m, lang) {
  const dub = $("dub").value, original = lang ? m.language === lang : !hidden.has(m.language);
  if (dub === "no") return original;
  const hasDub = lang ? !original && !!m.dubbed?.includes(lang) : !!m.dubbed?.some(l => !hidden.has(l));
  return dub === "yes" ? hasDub : original || hasDub;
}
function dubbed(m) {  // marks a movie that is here because of its dubbed version, or lists the dubs when all languages show
  if ($("dub").value === "no") return null;
  const lang = $("lang").value, dubs = lang ? (m.language !== lang ? [lang] : []) : (m.dubbed || []).filter(l => !hidden.has(l));
  return dubs.length && el("span", {className: "dub", textContent: `Dubbed in ${dubs.join(", ")}`});
}
// The refresh matches most movies to their Spotify album. The rest open a search; title plus composer puts the soundtrack first.
// Phones hand the link to the Spotify app, which mishandles the /albums filter, so they get the plain search.
function spotify(m) {
  const words = [m.title, m.music[0]?.name].filter(Boolean).join(" ");
  const a = el("a", {className: "spotify", textContent: "Music on Spotify", target: "_blank", rel: "noopener",
    href: m.spotify ? `https://open.spotify.com/album/${encodeURIComponent(m.spotify)}` : `https://open.spotify.com/search/${encodeURIComponent(words)}${phone ? "" : "/albums"}`});
  a.setAttribute("aria-label", `${m.spotify ? "Play" : "Find"} the music of ${m.title} on Spotify (opens in a new tab)`);
  return a;
}
function meta(m) {
  const time = m.runtime && (m.runtime >= 60 ? `${Math.floor(m.runtime / 60)}h ${m.runtime % 60}m` : `${m.runtime}m`);
  return el("p", {className: "meta", textContent: [m.language, time, m.certificate, m.genres.join(", "),
    m.released && `Released ${day(m.released)}`, m.added && `Added ${day(m.added)}`].filter(Boolean).join(" · ")});
}
function crew(m) {
  const credit = (label, list) => (list.length ? list : [{name: "Not listed", photo: "", none: true}]).map(p =>
    el("div", {className: "credit"}, !p.none && face(p), el("span", {}, el("small", {textContent: label}), p.name)));
  return el("div", {className: "crew"}, ...credit("Director", m.directors), ...credit("Music director", m.music));
}
function cast(m) {
  if (!m.actors.length) return el("p", {className: "none", textContent: "Actors not listed"});
  const list = el("ul", {className: "cast", tabIndex: 0}, ...m.actors.map(p =>
    el("li", {}, face(p), p.name, p.role && el("small", {textContent: p.role}))));
  list.setAttribute("aria-label", `Actors in ${m.title}`);
  return list;
}
const original = m => m.original_title && el("p", {className: "orig", textContent: m.original_title});

function card(m) {
  return el("li", {className: marks.watched.has(m.id) ? "movie watched" : "movie"},
    el("div", {className: "art"}, scene(m), dubbed(m), rating(m)),
    el("div", {className: "head"}, poster(m), el("div", {}, el("h2", {textContent: m.title}), original(m))),
    el("div", {className: "info"}, meta(m), showing(m), el("div", {className: "links"}, ...services(m), spotify(m)), nearby(m), markButtons(m), crew(m), cast(m),
      m.overview && el("details", {}, el("summary", {textContent: "Story"}), el("p", {textContent: m.overview}))));
}
function lead(m) {
  return el("div", {className: "lead"}, scene(m, true), el("div", {className: "wrap"},
    el("div", {}, el("h2", {textContent: m.title}), original(m), dubbed(m), meta(m),
      el("div", {className: "links"}, ...services(m), rating(m), spotify(m)), markButtons(m),
      m.overview && el("p", {className: "story", textContent: m.overview}), crew(m), cast(m)),
    poster(m)));
}

// Within the chosen number of days of being released, or of joining a service, counted from the day of the list.
let listDay = 0;
function inRange(m, range) {
  if (range === "all" || range === "180") return true;  // movies.json is already the last 180 days
  return [m.released, m.added].some(d => { const age = (listDay - Date.parse(d)) / 864e5; return age >= 0 && age <= range; });
}
const when = m => (inTheatres() && m.theatre) || ($("range").value !== "all" && m.added) || m.released;  // the same dates refresh.py sorts by
const names = Object.keys(PLATFORMS);
const firstPlatform = m => Math.min(names.length, ...m.services.map(s => names.indexOf(s)));
const SORTS = {  // "new" is the order the list comes in
  best: (a, b) => worth(b) - worth(a),
  old: (a, b) => when(a).localeCompare(when(b)),
  title: (a, b) => a.title.localeCompare(b.title),
  platform: (a, b) => firstPlatform(a) - firstPlatform(b),
  rating: (a, b) => (b.imdb_rating ?? -1) - (a.imdb_rating ?? -1),
};

// Every movie the page can show, with the theatre details where there are any. The watch list needs both, so nothing saved goes missing.
function known() {
  const showing = new Map(theatres.map(m => [m.id, m]));
  return [...everyMovie.map(m => showing.get(m.id) || m), ...theatres.filter(m => !m.services.length)];
}

// Suggestions are movies of the same type as ones the person liked: at least half of the two movies' combined genres are shared,
// and they are closer to a liked movie than to any disliked one. The best rated come first.
const alike = (a, b) => { const both = a.genres.filter(g => b.genres.includes(g)).length; return both / (a.genres.length + b.genres.length - both || 1); };
function suggestions() {
  const liked = known().filter(m => marks.liked.has(m.id)), disliked = known().filter(m => marks.disliked.has(m.id));
  const closest = (m, list) => Math.max(0, ...list.map(o => alike(m, o)));
  return (inTheatres() ? theatres : everyMovie).filter(m => {
    if (marks.liked.has(m.id) || marks.disliked.has(m.id) || marks.watched.has(m.id)) return false;
    const near = closest(m, liked);
    return near >= 0.5 && near > closest(m, disliked);
  });
}
// A rating from few votes is pulled toward an average 6, so a 9.8 from ten people doesn't lead. TMDB scores come without a vote count.
function worth(m) {
  const votes = m.imdb_rating !== null ? Number(String(m.imdb_votes).replace(/\D/g, "")) : 100, score = m.imdb_rating ?? m.tmdb_score;
  return score ? (score * votes + 6 * 500) / (votes + 500) : 0;
}

// Browse is the normal page. The watch list and suggestions look through every movie, whatever its age, and keep the browse menus for the way back.
let view = "browse", browsing = null;
const bestFirst = el("option", {value: "best", textContent: "Best rated first"});
const defaults = () => view === "browse" ? {lang: home(), range: RECENT} : {lang: view === "list" ? "" : browsing.lang, range: "all"};
function fill(values) {
  for (const id of FILTERS) $(id).value = values[id] ?? "";
  if ($("lang").selectedIndex < 0) $("lang").value = home();  // that language has been hidden since
}
function setView(next, scroll) {
  if (view === "browse") browsing = Object.fromEntries([...FILTERS, "sort"].map(id => [id, $(id).value]));
  view = next;
  for (const b of $("views").children) b.setAttribute("aria-pressed", b.value === view);
  if (view === "picks") $("sort").firstElementChild.prepend(bestFirst); else bestFirst.remove();
  fill(view === "browse" ? browsing : defaults());
  $("sort").value = {browse: browsing.sort, list: "new", picks: "best"}[view];
  limit = BATCH;
  draw();
  if (scroll) { const b = $("views").querySelector("[aria-pressed=true]"); b.focus({preventScroll: true}); b.scrollIntoView({block: "center"}); }
}
for (const b of $("views").children) b.onclick = () => { if (b.value !== view) setView(b.value); };
function nothing(range) {
  if (inTheatres() && theatresFailed) return "The theatre list couldn't be loaded. Please try again in a few minutes.";
  if (view === "list" && !marks.saved.size) return "Your watch list is empty. Choose Add to watch list on any movie to keep it here.";
  if (view === "picks" && !marks.liked.size) return "Choose Like on a movie, and others of the same type will be suggested here.";
  if (view === "picks" && !known().some(m => marks.liked.has(m.id) && m.genres.length)) return "The movies you liked have no type listed yet, so there is nothing to match. Like another movie to get suggestions.";
  if (inTheatres()) return "No theatre movies match. Try All Languages, or clear the other filters.";
  return range === "all" ? "No movies match. Try clearing the search or filters." : "No movies match. Try a longer time period, or clear the filters.";
}

// A random movie leads each visit. It is chosen once per language, dub choice, time period and page load, and is never the one this browser showed last time.
const chosen = {};
function pickFeatured(lang) {
  if (!movies.length) return null;  // sign-in can redraw the page before the list arrives
  const range = $("range").value, key = `${lang}/${$("dub").value}/${range}/${[...hidden]}`;
  if (key in chosen) return chosen[key];
  let last = null;
  try { last = Number(localStorage.getItem("last-featured")); } catch {}
  const wide = movies.filter(m => m.scene && inLanguage(m, lang) && inRange(m, range)), fresh = wide.filter(m => m.id !== last);
  const from = fresh.length ? fresh : wide;
  const featured = chosen[key] = from.length ? from[Math.floor(Math.random() * from.length)] : null;
  try { if (featured) localStorage.setItem("last-featured", featured.id); } catch {}
  return featured;
}

function draw() {
  const q = fold($("q").value.trim()), lang = $("lang").value, svc = $("svc").value, sort = $("sort").value, range = $("range").value;
  const kind = $("kind").value, genre = $("genre").value, seen = $("seen").value;
  const people = m => [...m.actors, ...m.directors, ...m.music].map(p => p.name);
  $("range").disabled = inTheatres();  // that list has its own 45 days
  if (missing().length) { loadMore(); return; }
  const from = view === "picks" ? suggestions() : inTheatres() ? theatres : range === "all" ? (view === "list" ? known() : everyMovie) : movies;
  let shown = from.filter(m => (view !== "list" || marks.saved.has(m.id)) && (inTheatres() || (inRange(m, range) && (!svc || m.services.includes(svc)))) && inLanguage(m, lang) &&
    (!kind || isDoc(m) === (kind === "doc")) && (!genre || m.genres.includes(genre)) && (!seen || marks.watched.has(m.id) === (seen === "yes")) &&
    (!q || fold([m.title, m.original_title, ...people(m)].join(" ")).includes(q)));
  $("count").textContent = shown.length ? `${shown.length.toLocaleString("en-US")} movie${shown.length === 1 ? "" : "s"}` : nothing(range);
  if (inTheatres() && shown.length) {
    const n = (...stages) => shown.filter(m => stages.includes(m.stage)).length;
    $("count").textContent += ": " + [[n("playing", "open"), "in US theatres now or recently"], [n("soon"), "opening soon"], [n("maybe"), "in theatres in India, US not confirmed"]]
      .filter(([many]) => many).map(([many, what]) => `${many} ${what}`).join(", ") + ".";
  }
  if (SORTS[sort]) shown.sort(SORTS[sort]);
  // the featured movie leads the untouched page; it moves into the list once you filter or sort
  const filtered = q || svc || kind || genre || seen;
  const base = defaults();
  $("clear").hidden = FILTERS.every(id => $(id).value === (base[id] ?? ""));
  const top = view === "browse" && !filtered && sort === "new" && range !== "all" && pickFeatured(lang);
  if (top) shown = shown.filter(m => m !== top);
  $("lead").replaceChildren(...(top ? [lead(top)] : []));
  $("list").replaceChildren(...shown.slice(0, limit).map(card));
  rest = shown;
  $("more").hidden = shown.length <= limit;
}
let rest = [];
function more() {
  $("list").append(...rest.slice(limit, limit + BATCH).map(card));
  limit += BATCH;
  $("more").hidden = rest.length <= limit;
}
$("more").onclick = () => { const at = limit; more(); $("list").children[at]?.querySelector("a, button").focus({preventScroll: true}); };
new IntersectionObserver(seen => { if (seen[0].isIntersecting) more(); }, {rootMargin: "900px"}).observe($("more"));

function listGenres(from) {
  const now = $("genre").value, first = $("genre").options[0];
  const genres = [...new Set(from.flatMap(m => m.genres))].filter(g => g !== "Documentary").sort();
  $("genre").replaceChildren(first, ...genres.map(g => el("option", {textContent: g})));
  $("genre").value = now;
}
let loading = false, theatresFailed = false;
const needsAll = () => ($("range").value === "all" && !inTheatres()) || view === "picks";
const missing = () => [needsAll() && !everyMovie && "all.json", (needsAll() || inTheatres()) && !theatres && "theatres.json"].filter(Boolean);
async function loadMore() {
  $("lead").replaceChildren(); $("list").replaceChildren(); $("more").hidden = true;
  $("count").textContent = inTheatres() ? "Loading theatre movies…" : "Loading all movies…";
  if (loading) return;
  loading = true;
  const get = async file => { const r = await fetch(file, {cache: "no-cache"}); if (!r.ok) throw r.status; return (await r.json()).movies; };
  let failed = false;
  await Promise.all(missing().map(file => file === "all.json" ? get(file).then(m => { everyMovie = m; }, () => { failed = true; })
    : get(file).then(m => { theatres = m; }, () => { theatres = []; theatresFailed = true; })));  // the other lists work without it
  loading = false;
  listGenres([...(everyMovie || movies), ...(theatres || [])]);
  if (failed && needsAll()) $("count").textContent = "All movies couldn't be loaded. Choose another time period, then try again.";
  else draw();
}
for (const id of [...FILTERS, "sort"]) $(id).addEventListener("input", () => { limit = BATCH; draw(); });
$("clear").onclick = () => { fill(defaults()); limit = BATCH; draw(); $("q").focus({preventScroll: true}); };

fetch("movies.json", {cache: "no-cache"}).then(r => { if (!r.ok) throw r.status; return r.json(); }).then(d => {
  movies = d.movies;
  listDay = Date.parse(d.updated.slice(0, 10));
  listGenres(movies);
  const where = new Intl.DisplayNames("en", {type: "region"}).of(d.region);
  $("updated").textContent = `Available in: ${where}. Updated ${new Date(d.updated).toLocaleString("en-US", {dateStyle: "medium", timeStyle: "short"})}.`;
  draw();
}).catch(() => { $("updated").textContent = "The list couldn't be loaded. Please try again in a few minutes."; });

// An email link does nothing in a browser with no email app set up, so the address can also be copied
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText($("address").textContent);
    $("copied").textContent = "Copied";
  } catch {
    getSelection().selectAllChildren($("address"));
    $("copied").textContent = "Couldn't copy. The address is selected, so you can copy it yourself.";
  }
};

// Phones keep a tab for days. Coming back to an old one loads the current list and links.
const opened = Date.now();
const refreshIfOld = () => { if (!TV && !document.hidden && Date.now() - opened > 6 * 3600e3) location.reload(); };
document.addEventListener("visibilitychange", refreshIfOld);
addEventListener("pageshow", refreshIfOld);

if (TV) document.head.append(el("script", {src: "tv.js"}));

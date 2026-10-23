"use strict";

// Sala de escuta panel. Every text comes from i18n.js (STRINGS) through t(); each person picks the language.

const FALLBACK_COLORS = ["#5CC8C0", "#D4A84B", "#E3909E", "#E6D5AA", "#9DB4E6"];
const STAR_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.8l2.5 5.1 5.6.8-4.05 3.95.95 5.6L12 16.6l-5 2.65.95-5.6L3.9 9.7l5.6-.8z"/></svg>';
const PLAY_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="solid" d="M8 5v14l11-7z"/></svg>';
const CLOSE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';

const $ = (selector) => document.querySelector(selector);

// localStorage throws when the browser blocks storage; remembering things is only a convenience.
const memory = {
  get(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  },
  set(key, value) {
    try { localStorage.setItem(key, value); } catch { /* no storage: carry on without remembering */ }
  },
};

// ---------- Language

const LANGS = ["pt", "en"];
const LANG = pickLanguage();
const LOCALE = LANG === "pt" ? "pt-BR" : "en";
const listFormat = new Intl.ListFormat(LOCALE, { type: "conjunction" });
const compactNumber = new Intl.NumberFormat(LOCALE, { notation: "compact" });

function pickLanguage() {
  const saved = memory.get("lang");
  if (LANGS.includes(saved)) return saved;
  return (navigator.language || "").toLowerCase().startsWith("pt") ? "pt" : "en";
}

// The server reads the same choice from this cookie, so its messages come in the same language.
document.cookie = `lang=${LANG}; path=/; max-age=31536000; samesite=lax`;
document.documentElement.lang = LOCALE;

/** Text in the current language. Arrays are [singular, plural], chosen by vars.count. */
function t(key, vars = {}) {
  let text = STRINGS[LANG][key] ?? STRINGS.en[key] ?? key;
  if (Array.isArray(text)) text = text[vars.count === 1 ? 0 : 1];
  return text.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match));
}

function setLanguage(lang) {
  if (lang === LANG) return;
  memory.set("lang", lang);
  document.cookie = `lang=${lang}; path=/; max-age=31536000; samesite=lax`;
  location.reload();
}

/** Fixed texts in index.html: data-i18n (text) and data-i18n-attr ("aria-label:key;title:key"). */
function translatePage() {
  for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll("[data-i18n-attr]")) {
    for (const pair of el.dataset.i18nAttr.split(";")) {
      const [attr, key] = pair.split(":");
      el.setAttribute(attr, t(key));
    }
  }
  for (const box of document.querySelectorAll("[data-lang-switch]")) {
    box.setAttribute("role", "group");
    box.setAttribute("aria-label", t("lang.label"));
    box.replaceChildren(...langOptions());
  }
}

function langOptions() {
  return [["pt", "PT", "Português"], ["en", "EN", "English"]].map(([code, short, name]) => h("button", {
    class: "lang-option",
    type: "button",
    lang: code === "pt" ? "pt-BR" : "en",
    "aria-pressed": String(code === LANG),
    "aria-label": name,
    title: name,
    onclick: () => setLanguage(code),
  }, short));
}

// ---------- Screens and filters

// Screens that aren't playlists: the key becomes the URL #.
const VIEWS = {
  home: "view.home", sensations: "view.sensations", discover: "view.discover", news: "view.news", artists: "view.artists",
  reviews: "view.reviews", friends: "view.friends", achievements: "view.achievements",
};
const VIEW_ALIASES = {
  inicio: "home", sensacoes: "sensations", descobrir: "discover", novidades: "news", artistas: "artists",
  resenhas: "reviews", amigos: "friends", conquistas: "achievements",
};
const MAX_HIGHLIGHTS = 10;  // the server's achievements.MAX_HIGHLIGHTS
const EVERY = ["daily", "weekly", "monthly"];
// Home: the ready-made sensation suggested for each time of day (hour it starts -> preset id).
const MOMENTS = [[5, "work-groove"], [9, "deep-focus"], [12, "work-groove"], [14, "deep-focus"], [18, "workout"], [21, "wind-down"]];
const HUNT_KINDS = { sensations: ["sense"], discover: ["roulette", "rabbit"], news: ["news"], artists: ["artist"] };
const RELEASE_TYPES = ["album", "single", "feature", "compilation"];

// Artist size is measured in fans: no free API says how many times a song was played.
const SIZE_MIN = ["", "100", "1000", "10000", "100000", "1000000"];
const SIZE_MAX = ["", "200", "500", "1000", "10000", "100000", "1000000", "10000000"];
// Song listeners are counted on Last.fm, only in rooms that have a Last.fm key.
const LISTENERS_MAX = ["", "50", "100", "500", "1000", "10000"];
const PERIODS = ["0", "3", "7", "14", "30", "90"];
const GENRE_SUGGESTIONS = [
  "K-pop", "J-pop", "Funk", "Trap", "Rap", "Drill", "Phonk", "Sertanejo", "Pagode", "Samba", "MPB", "Forró",
  "Piseiro", "Rock", "Indie", "Pop", "Emo", "Metal", "Punk", "genre.electronic", "House", "Techno", "Lo-fi", "Jazz",
  "R&B", "Soul", "Reggaeton", "Afrobeats", "Amapiano", "City pop", "Shoegaze", "Hyperpop", "Bossa nova", "genre.classical",
];
// Subgenres shown under each genre once it's picked in the roulette; each one brought playlists from the catalog's
// search. Anything else can still be typed.
const SUBGENRES = {
  "Funk": ["Funk mandelão", "Brega funk", "Funk ostentação", "Funk automotivo", "Funk 150 bpm", "Funk antigo", "Funk consciente"],
  "Trap": ["Trap brasileiro", "Plugg", "Rage", "Trap metal"],
  "Rap": ["Rap nacional", "Boom bap", "Lo-fi hip hop", "Cloud rap", "Jazz rap", "Grime", "Horrorcore", "Old school hip hop"],
  "Phonk": ["Drift phonk", "Brazilian phonk", "Memphis rap"],
  "Sertanejo": ["Sertanejo raiz", "Sertanejo universitário", "Feminejo", "Arrocha"],
  "Samba": ["Samba de raiz", "Pagode anos 90", "Samba-enredo", "Samba rock", "Partido-alto", "Samba-reggae"],
  "MPB": ["Tropicália", "Clube da Esquina", "Nova MPB", "MPB anos 70", "MPB anos 80"],
  "Forró": ["Forró pé de serra", "Xote", "Forró eletrônico", "Forró das antigas"],
  "Rock": ["Classic rock", "Rock alternativo", "Grunge", "Post-punk", "Garage rock", "Rock psicodélico", "Stoner rock",
    "Rock nacional", "Post-rock", "Math rock", "Prog rock", "Indie rock", "Rock anos 80"],
  "Indie": ["Indie rock", "Indie pop", "Indie folk", "Indie brasileiro", "Indie sleaze", "Lo-fi indie"],
  "Pop": ["Synthpop", "Dream pop", "Art pop", "Indie pop", "Bedroom pop", "Dance pop", "Pop rock"],
  "Emo": ["Midwest emo", "Screamo", "Post-hardcore", "Pop punk", "Emo revival", "Emocore", "Emo rap", "Skramz", "Emo nacional"],
  "Metal": ["Heavy metal", "Metalcore", "Deathcore", "Black metal", "Death metal", "Doom metal", "Thrash metal", "Nu metal",
    "Prog metal", "Power metal", "Sludge metal", "Gothic metal", "Folk metal", "Metal alternativo", "Metal nacional"],
  "Punk": ["Hardcore punk", "Pop punk", "Skate punk", "Crust punk", "Street punk", "Ska punk", "Oi punk", "Anarcho punk",
    "Punk 77", "Punk rock nacional"],
  "genre.electronic": ["Drum and bass", "Dubstep", "Trance", "IDM", "Ambient", "Synthwave", "UK garage", "Breakbeat",
    "Hardstyle", "Jungle", "Electro"],
  "House": ["Deep house", "Tech house", "Afro house", "Progressive house", "Acid house", "Melodic house"],
  "Techno": ["Minimal techno", "Hard techno", "Acid techno", "Detroit techno", "Industrial techno", "Melodic techno"],
  "Lo-fi": ["Lo-fi hip hop", "Chillhop", "Lo-fi jazz", "Lo-fi house"],
  "Jazz": ["Bebop", "Cool jazz", "Hard bop", "Free jazz", "Jazz fusion", "Spiritual jazz", "Acid jazz", "Smooth jazz", "Nu jazz",
    "Jazz brasileiro"],
  "R&B": ["Neo soul", "Alt R&B", "New jack swing", "Quiet storm"],
  "Soul": ["Northern soul", "Motown", "Southern soul", "Funk soul", "Soul brasileiro"],
  "Reggaeton": ["Dembow", "Perreo", "Reggaeton old school", "Latin trap"],
  "Afrobeats": ["Alté", "Afro-fusion", "Afropop", "Afroswing"],
  "City pop": ["Shibuya-kei", "Japanese funk"],
  "Shoegaze": ["Dream pop", "Blackgaze", "Nu gaze", "Slowcore"],
  "Hyperpop": ["Digicore", "Glitchcore", "PC music"],
  "genre.classical": ["Barroco", "Romantismo", "Ópera", "Minimalismo", "Piano clássico"],
};
const ROOM_LIGHT = "#EEE7D7";

const state = {
  overview: null,
  view: "playlist",
  initialKey: decodeURIComponent(location.hash.slice(1)) || "home",
  selected: null,
  detail: null,
  sensations: null,
  hunt: null,
  huntTimer: 0,
  huntSignature: "",
  lastHunt: null,
  seed: "",
  artistName: "",
  friends: null,
  confirmLeave: false,
  reviews: null,
  review: null,
  artistFilters: { who: "", hidden: [], order: "new" },
  filters: { rouletteGenre: "", newsGenre: "", min: "", max: "", days: "30", ...savedFilters() },
  added: new Set(),
  openDetails: new Set(),
  landed: new Set(),
  blocked: [],
  showBlocked: false,
  addingOpen: false,
  myPlaylists: null,
  recent: null,
  watching: new Set(),
  confirmRemove: null,
  picker: null,
  tourStep: 0,
  player: null,
  playerSyncedAt: 0,
  seeking: false,
  refreshTimer: 0,
  searchTimer: 0,
  searchSeq: 0,
};

// ---------- Utilities

function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === "class") el.className = value;
    else if (key === "style") el.style.cssText = value;
    else if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children.flat()) {
    if (child !== null && child !== undefined && child !== false && child !== "") el.append(child);
  }
  return el;
}

function icon(markup) {
  const template = document.createElement("template");
  template.innerHTML = markup;
  return template.content.firstChild;
}

function playIcon() {
  return icon(PLAY_ICON);
}

async function api(path, body) {
  const init = body === undefined
    ? {}
    : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
  let response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new Error(t("error.offline"));
  }
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && data.login) showGate(data);
  if (!response.ok) {
    const restarting = !data.error && [502, 503, 504].includes(response.status);
    const error = new Error(data.error || t(restarting ? "error.restarting" : "error.status", { status: response.status }));
    error.data = data;
    throw error;
  }
  return data;
}

function clock(ms) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function longDuration(ms) {
  const minutes = Math.round(ms / 60000);
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return rest ? `${Math.floor(minutes / 60)} h ${rest} min` : `${minutes / 60} h`;
}

function relativeDay(iso) {
  if (!iso) return "";
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(year, month - 1, day || 1);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.round((today - date) / 86400000);
  if (days <= 0) return t("day.today");
  if (days === 1) return t("day.yesterday");
  if (days < 7) return t("day.ago", { count: days });
  return date.toLocaleDateString(LOCALE, { day: "2-digit", month: "2-digit" });
}

/** "today at 14:30", "tomorrow at 07:00", "Mon, 20/10, 07:00"; a past due time is "soon". */
function whenText(ms, future = true) {
  if (future && ms <= Date.now()) return t("when.soon");
  const date = new Date(ms);
  const time = date.toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" });
  const days = Math.round((new Date(ms).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000);
  if (days === 0) return t("when.today", { time });
  if (days === 1) return t("when.tomorrow", { time });
  if (days === -1) return t("when.yesterday", { time });
  return t("when.date", { date: date.toLocaleDateString(LOCALE, { weekday: "short", day: "2-digit", month: "2-digit" }), time });
}

function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** A short notice; with an action (label + link) it stays a little longer and can be clicked. */
function toast(message, isError = false, action = null) {
  const classes = ["toast", isError && "is-error", action && "has-action"].filter(Boolean).join(" ");
  const el = h("div", { class: classes }, message,
    action && (action.href
      ? h("a", { class: "toast-action", href: action.href }, action.label)
      : h("button", {
        class: "toast-action",
        type: "button",
        onclick: () => { el.remove(); action.onclick(); },
      }, action.label)));
  $("#toasts").append(el);
  setTimeout(() => el.remove(), action ? 9000 : isError ? 6500 : 4000);
}

function showGate(data) {
  document.body.classList.add("is-gated");
  $("#gate").hidden = false;
  if (data?.expired) $("#gate-text").textContent = t("gate.expired");
}

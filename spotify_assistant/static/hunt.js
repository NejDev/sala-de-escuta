"use strict";

// ---------- Sensations, Discover and New releases

async function openView(key) {
  state.view = key;
  state.addingOpen = false;
  closePicker({ restoreFocus: false });
  memory.set("selected", key);
  history.replaceState(null, "", `#${key}`);
  document.title = `Sala de escuta: ${t(VIEWS[key])}`;
  $("#adder").hidden = true;
  scrollToTop();
  renderShelf();
  if (key === "home") loadRecent();
  if (key === "friends") loadFriends();
  if (key === "reviews") loadReviews();
  if (key === "achievements") loadAchievements();
  if ((key === "sensations" || key === "home") && !state.sensations) {
    try {
      state.sensations = await api("/api/sensations");
    } catch (error) {
      toast(error.message, true);
      return;
    }
  }
  if (state.view !== key) return;
  state.huntSignature = "";
  renderIntro();
  renderHunt();
  if (key !== "home") loadBlocked();
}

async function loadFriends() {
  try {
    state.friends = await api("/api/friends");
  } catch (error) {
    state.friends = { error: error.message };
  }
  if (state.view === "friends") renderIntro();
}

async function loadRecent() {
  try {
    state.recent = (await api("/api/recent")).finds;
  } catch {
    state.recent = [];  // the list is an extra on the home screen
  }
  if (state.view === "home") renderIntro();
}

async function loadBlocked() {
  try {
    state.blocked = (await api("/api/blocked")).artists;
  } catch {
    return;  // the list is an extra; everything else works without it
  }
  state.huntSignature = "";
  renderHunt();
}

/** The discovery in progress, if it belongs to the open screen. */
function huntHere() {
  const hunt = state.hunt;
  return hunt && (HUNT_KINDS[state.view] || []).includes(hunt.kind) ? hunt : null;
}

function renderIntro() {
  const sleeve = $("#sleeve");
  sleeve.className = "sleeve is-plain";
  const moment = state.view === "home" ? momentPreset() : null;
  setMood(huntHere()?.color || moment?.color || ROOM_LIGHT);
  const intro = {
    home: homeView, sensations: senseIntro, discover: discoverIntro, news: newsIntro, artists: artistsIntro,
    reviews: reviewsView, friends: friendsView, achievements: achievementsView,
  }[state.view];
  sleeve.replaceChildren(...intro());
}

/** Notice when Spotify paused searches: Sensations, Discover and New releases depend on them. */
function pauseNotice() {
  const seconds = state.overview?.search_paused_s;
  if (!seconds) return null;
  const back = new Date(Date.now() + seconds * 1000);
  const days = Math.round((new Date(back).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000);
  const day = days === 0 ? t("day.today") : days === 1 ? t("day.tomorrow")
    : t("day.on", { date: back.toLocaleDateString(LOCALE, { day: "2-digit", month: "2-digit" }) });
  const time = back.toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" });
  return h("p", { class: "meta is-warning pause-notice" },
    h("img", { class: "notice-art", src: "/mascot-sleep.webp?v=2", alt: "", width: "44", height: "48" }),
    h("span", null, t("pause.notice", { time, day })));
}

/** The screen's title with the mascot beside it, like a playlist's cover. */
function viewHead(art, title, description, ...extra) {
  return h("div", { class: "view-head" },
    h("div", { class: "sleeve-text" },
      h("h1", { class: "title" }, title),
      h("p", { class: "description" }, description),
      extra),
    h("img", { class: "view-art", src: `/mascot-${art}.webp?v=2`, alt: "", width: "150", height: "150" }));
}

function senseIntro() {
  const { sensations, tempo_ready: ready } = state.sensations;
  const active = huntHere();
  const feeling = h("input", {
    class: "feeling-input",
    id: "feeling-input",
    type: "text",
    maxlength: "60",
    autocomplete: "off",
    spellcheck: "false",
    placeholder: t("sense.placeholder"),
    disabled: !ready,
  });
  if (active?.kind === "sense" && !sensations.some((s) => s.name === active.label)) feeling.value = active.label;
  const submit = (event) => {
    event.preventDefault();
    const text = feeling.value.trim();
    if (text) startHunt({ kind: "sense", text, ...sizeBody() });
  };
  // Wide screen: title, free field and filters on the left; the ready-made moments on the right.
  const main = h("div", { class: "sense-main" },
    viewHead("sensations", t("view.sensations"), t("sense.description"),
      !ready && h("p", { class: "meta is-warning" }, t("sense.tempo_missing")),
      pauseNotice()),
    h("form", { class: "feeling", onsubmit: submit },
      h("label", { class: "feeling-label", for: "feeling-input" }, t("sense.label")),
      h("div", { class: "feeling-row" },
        feeling,
        h("button", { class: "play-button", type: "submit", disabled: !ready }, t("sense.build"))),
      h("p", { class: "feeling-hint" }, t("sense.hint"))),
    h("div", { class: "filters" },
      ...sizeFilters(),
      h("p", { class: "filter-hint" }, t("sense.size_hint")),
      listenersHint()));
  const moods = h("div", { class: "sense-moods" },
    h("p", { class: "moods-label" }, t("sense.moods")),
    h("ul", { class: "moods" }, sensations.map((sensation) => h("li", null,
      h("button", {
        class: "mood",
        type: "button",
        style: `--tone: ${sensation.color}`,
        "aria-pressed": String(active?.label === sensation.name),
        disabled: !ready,
        onclick: () => startHunt({ kind: "sense", id: sensation.id, ...sizeBody() }),
      },
        h("span", { class: "mood-name" }, sensation.name),
        h("span", { class: "mood-bpm" }, `${sensation.bpm[0]}–${sensation.bpm[1]} BPM`),
        h("span", { class: "mood-text" }, sensation.description))))));
  return [h("div", { class: "sense-layout" }, main, moods)];
}

function discoverIntro() {
  if (rouletteGenre().rare) state.filters.rouletteGenre = t("genre.rare");  // in the current language
  const genre = genreField("roulette-genre", "rouletteGenre", t("discover.genre_label"), t("discover.genre_any"), false,
    "roulette-genre-list");
  const picker = genrePicker("rouletteGenre", genre.querySelector("input"));
  genre.querySelector("input").addEventListener("input", () => picker.refresh());
  const bySong = state.filters.seedMode === "song";
  const seed = h("input", {
    class: "adder-input",
    id: "seed-input",
    type: "search",
    autocomplete: "off",
    spellcheck: "false",
    maxlength: "200",
    placeholder: t(bySong ? "discover.song_placeholder" : "discover.seed_placeholder"),
  });
  seed.value = state.seed;
  seed.addEventListener("input", () => { state.seed = seed.value; });
  const enter = () => startHunt({ kind: "rabbit", seed: seed.value, ...(bySong ? { mode: "song" } : {}), ...sizeBody() });
  seed.addEventListener("keydown", (event) => {
    if (event.key === "Enter") enter();
  });
  const mode = (value, label) => h("button", {
    class: "seg-button",
    type: "button",
    "aria-pressed": String((state.filters.seedMode || "artist") === value),
    onclick: () => { state.filters.seedMode = value; saveFilters(); renderIntro(); },
  }, label);
  return [
    viewHead("roulette", t("view.discover"), t("discover.description"), pauseNotice()),
    h("div", { class: "filters" },
      genre,
      picker.element,
      ...sizeFilters(),
      h("p", { class: "filter-hint" }, t("discover.size_hint")),
      listenersHint(),
      genreList("roulette-genre-list", [t("genre.rare")])),
    h("div", { class: "paths" },
      h("section", { class: "path path-roulette", style: "--tone: #F2C14E" },
        h("h2", { class: "path-name" }, t("discover.roulette")),
        h("p", { class: "path-text" }, t("discover.roulette_text")),
        h("button", {
          class: "play-button",
          type: "button",
          onclick: () => startHunt({ kind: "roulette", ...rouletteGenre(), ...sizeBody() }),
        }, t("discover.spin")),
        digger()),
      h("section", { class: "path", style: "--tone: #9DB4E6" },
        h("h2", { class: "path-name" }, t("discover.rabbit")),
        h("p", { class: "path-text" }, t(bySong ? "discover.rabbit_song_text" : "discover.rabbit_text")),
        h("div", { class: "seg", role: "group", "aria-label": t("discover.start_from") },
          mode("artist", t("discover.by_artist")), mode("song", t("discover.by_song"))),
        h("label", { class: "adder-label", for: "seed-input" }, t(bySong ? "discover.song_label" : "discover.seed_label")),
        seed,
        h("button", { class: "play-button", type: "button", onclick: enter }, t("discover.enter")))),
  ];
}

function savedFilters() {
  try {
    return JSON.parse(memory.get("filters") || memory.get("filtros") || "{}");
  } catch {
    return {};
  }
}

function saveFilters() {
  memory.set("filters", JSON.stringify(state.filters));
}

function sizeBody() {
  // A cap saved while the room had a Last.fm key is left out once it no longer has one.
  const listeners = state.overview?.lastfm ? state.filters.listeners || null : null;
  return { min_fans: state.filters.min || null, max_fans: state.filters.max || null, max_listeners: listeners };
}

function choice(id, label, options, key) {
  const control = h("select", { class: "filter-control", id },
    options.map(([value, text]) => h("option", { value, selected: String(state.filters[key] ?? "") === value }, text)));
  control.addEventListener("change", () => { state.filters[key] = control.value; saveFilters(); });
  return h("label", { class: "filter", for: id }, h("span", { class: "filter-label" }, label), control);
}

function genreField(id, key, label, placeholder, required = false, list = "genre-list") {
  const input = h("input", {
    class: "filter-control filter-genre",
    id,
    type: "text",
    list,
    maxlength: "40",
    autocomplete: "off",
    spellcheck: "false",
    required,
    placeholder,
  });
  input.value = state.filters[key] || "";
  input.addEventListener("input", () => { state.filters[key] = input.value; saveFilters(); });
  return h("label", { class: "filter", for: id }, h("span", { class: "filter-label" }, label), input);
}

function sizeFilters() {
  const options = (values, empty) => values.map((value) => [value, value ? compactNumber.format(Number(value)) : t(empty)]);
  return [
    choice("min-fans", t("filter.min"), options(SIZE_MIN, "size.any"), "min"),
    choice("max-fans", t("filter.max"), options(SIZE_MAX, "size.no_cap"), "max"),
    state.overview?.lastfm && choice("max-listeners", t("filter.listeners"), options(LISTENERS_MAX, "size.no_cap"), "listeners"),
  ];
}

/** Credit for the listener numbers: Last.fm's terms ask for it wherever they show. */
function listenersHint() {
  return state.overview?.lastfm && h("p", { class: "filter-hint" },
    h("a", { class: "text-button", href: "https://www.last.fm/", target: "_blank", rel: "noopener" }, t("filter.listeners_hint")));
}

function genreName(genre) {
  return genre.startsWith("genre.") ? t(genre) : genre;
}

function genreList(id = "genre-list", first = []) {
  const subgenres = Object.values(SUBGENRES).flat();
  const genres = [...new Set([...first, ...GENRE_SUGGESTIONS.map(genreName), ...subgenres])];
  return h("datalist", { id }, genres.map((genre) => h("option", { value: genre })));
}

/** The genres in sight: one row of them and, under the one picked (or typed), a row with its subgenres. */
function genrePicker(key, input) {
  const element = h("div", { class: "genre-picker" });
  let chosen = null;  // the genre whose subgenres are open: a subgenre can sit under two of them
  const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const pick = (value, parent) => {
    chosen = parent;
    input.value = value;
    state.filters[key] = value;
    saveFilters();
    refresh();
  };
  const chip = (label, pressed, onclick, extra = {}) =>
    h("button", { class: "genre-chip", type: "button", "aria-pressed": String(pressed), onclick, ...extra }, label);
  function refresh() {
    const value = input.value;
    const holds = (parent) => same(value, genreName(parent)) || SUBGENRES[parent].some((sub) => same(value, sub));
    const parents = Object.keys(SUBGENRES);
    const open = (chosen && holds(chosen) && chosen) || parents.find(holds) || null;
    chosen = open;
    element.replaceChildren(
      h("div", { class: "genre-row", role: "group", "aria-label": t("discover.genres_label") },
        chip(t("genre.rare"), same(value, t("genre.rare")), () => pick(t("genre.rare"), null)),
        parents.map((parent) => chip(genreName(parent), open === parent && same(value, genreName(parent)),
          () => pick(genreName(parent), parent), { "aria-expanded": String(open === parent) }))),
      open && h("div", { class: "genre-row genre-subs", role: "group",
        "aria-label": t("discover.subgenres_label", { genre: genreName(open) }) },
        SUBGENRES[open].map((sub) => chip(sub, same(value, sub), () => pick(sub, open)))));
    // On a phone the row scrolls sideways: bring the open genre into sight.
    requestAnimationFrame(() => {
      const row = element.querySelector(".genre-row");
      const current = row?.querySelector('[aria-expanded="true"]');
      if (current && row.scrollWidth > row.clientWidth) {
        row.scrollLeft = current.offsetLeft - (row.clientWidth - current.offsetWidth) / 2;
      }
    });
  }
  refresh();
  return { element, refresh };
}

/** The roulette's genre, or "little-known genre" (matched in either language, so a saved choice survives a switch). */
function rouletteGenre() {
  const typed = (state.filters.rouletteGenre || "").trim();
  const rare = LANGS.some((lang) => STRINGS[lang]["genre.rare"].toLowerCase() === typed.toLowerCase());
  return rare ? { rare: true } : { genre: typed };
}

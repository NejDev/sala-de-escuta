"use strict";

// ---------- Home

/** The ready-made sensation for this time of day (Friday and Saturday evenings are for a party). */
function momentPreset(now = new Date()) {
  const presets = state.sensations?.sensations || [];
  const hour = now.getHours();
  let id = "wind-down";
  for (const [from, preset] of MOMENTS) if (hour >= from) id = preset;
  if (hour >= 18 && hour < 21 && [5, 6].includes(now.getDay())) id = "house-party";
  return presets.find((preset) => preset.id === id) || null;
}

function homeView() {
  const hour = new Date().getHours();
  const greeting = hour >= 5 && hour < 12 ? "home.morning" : hour >= 12 && hour < 18 ? "home.afternoon" : "home.evening";
  const section = (title, body, extra) => h("section", { class: "home-section" },
    h("div", { class: "section-head" }, h("h2", { class: "section-title" }, title), extra), body);
  return [h("div", { class: "home" },
    h("h1", { class: "title home-title" }, t(greeting, { name: state.overview.me.name })),
    h("div", { class: "home-top" }, momentCard(), nowCard()),
    section(t("home.favorites"), h("div", null, favoriteCards(), offBarLine()),
      h("button", { class: "text-button", type: "button", "aria-haspopup": "dialog", onclick: (event) => openPinPicker(event.currentTarget) },
        t("pin.open"))),
    section(t("home.discover"), shortcutCards()),
    section(t("home.recent"), recentList()))];
}

/** "For right now": the sensation for this time of day; plays it at once if it's already a favorite. */
function momentCard() {
  const preset = momentPreset();
  if (!preset) return h("section", { class: "moment" }, h("p", { class: "meta" }, t("common.loading")));
  const made = state.overview.playlists.find((playlist) =>
    playlist.uri && playlist.favorite.recipe?.kind === "sense" && playlist.favorite.recipe.id === preset.id);
  const action = made
    ? h("button", { class: "play-button", type: "button", onclick: () => play(made.uri) },
      playIcon(), t("home.play_fav", { name: made.name }))
    : h("button", {
      class: "play-button",
      type: "button",
      disabled: !state.sensations.tempo_ready,
      onclick: () => go("sensations").then(() => startHunt({ kind: "sense", id: preset.id, ...sizeBody() })),
    }, t("home.build"));
  return h("section", { class: "moment", style: `--tone: ${preset.color}` },
    h("div", null,
      h("p", { class: "home-label" }, t("home.now_label")),
      h("h2", { class: "moment-name" }, preset.name),
      h("p", { class: "moment-text" }, preset.description),
      h("div", { class: "actions" }, action,
        h("button", { class: "text-button", type: "button", onclick: () => go("sensations") }, t("home.other_moment")))),
    h("img", { class: "moment-art", src: "/mascot-sensations.webp?v=2", alt: "", width: "150", height: "140" }));
}

function nowCard() {
  const player = state.player || {};
  const item = player.item;
  if (!item) {
    return h("section", { class: "now-card is-empty", id: "home-now" },
      h("div", { class: "now-card-text" },
        h("p", { class: "home-label" }, t("home.playing_label")),
        h("p", { class: "now-card-title" }, t("home.nothing")),
        h("p", { class: "meta" }, t(player.needs_scope ? "player.auth_text" : "home.nothing_hint"))));
  }
  return h("section", { class: "now-card", id: "home-now" },
    item.image ? h("img", { class: "now-card-art", src: item.image, alt: "" }) : h("span", { class: "now-card-art" }),
    h("div", { class: "now-card-text" },
      h("p", { class: "home-label" }, t("home.playing_label")),
      h("p", { class: "now-card-title" }, item.title),
      h("p", { class: "meta" }, item.subtitle),
      player.device?.name && h("p", { class: "meta" }, t("player.on_device", { name: player.device.name })),
      h("div", { class: "now-card-actions" },
        h("button", { class: "ghost-button is-small", type: "button", onclick: togglePlay },
          t(player.is_playing ? "player.pause" : "player.play")),
        item.artists?.length > 0 && h("button", { class: "text-button", type: "button",
          onclick: () => rabbitFrom(item.artists[0], item.title) }, t("find.rabbit")))));
}

/** What was taken off the bar, one click away from coming back. */
function offBarLine() {
  const hidden = state.overview.hidden || [];
  if (!hidden.length) return null;
  return h("p", { class: "home-hidden" }, t("home.hidden"),
    hidden.map((fav) => h("button", {
      class: "text-button",
      type: "button",
      title: t("home.bring_back", { name: fav.name }),
      onclick: () => putBack(fav, null),
    }, fav.name)));
}

function favoriteCards() {
  const playlists = state.overview.playlists;
  if (!playlists.length) {
    return h("div", { class: "home-empty" },
      h("img", { class: "home-empty-art", src: "/mascot-shelf.webp?v=2", alt: "", width: "90", height: "150" }),
      h("div", null,
        h("p", null, t("home.favorites_empty")),
        h("button", { class: "ghost-button is-small", type: "button", onclick: () => go("sensations") }, t("home.go_sense"))));
  }
  return h("ul", { class: "fav-grid" }, playlists.map((playlist) => {
    const fav = playlist.favorite;
    const meta = fav.kind === "pinned" ? t("pin.card")
      : `${capitalize(t(`every.${fav.every}`))}. ${fav.running ? t("home.updating") : t("fav.next_short", { when: whenText(fav.next_run) })}`;
    return h("li", { class: "fav-card", style: `--spine: ${colorOf(playlist)}` },
      h("button", { class: "fav-card-open", type: "button", onclick: () => go(playlist.key) },
        playlist.image
          ? h("img", { class: "fav-card-art", src: playlist.image, alt: "", loading: "lazy" })
          : h("span", { class: "fav-card-art is-empty", "aria-hidden": "true" }, playlist.name.charAt(0)),
        h("span", { class: "fav-card-name" }, playlist.name),
        h("span", { class: "fav-card-meta" }, meta)),
      playlist.uri && h("button", {
        class: "fav-card-play",
        type: "button",
        "aria-label": t("action.play_title", { title: playlist.name }),
        onclick: () => play(playlist.uri),
      }, playIcon()));
  }));
}

function shortcutCards() {
  const genre = (state.filters.newsGenre || "").trim();
  const card = (tone, name, text, label, onclick) => h("section", { class: "shortcut", style: `--tone: ${tone}` },
    h("h3", { class: "shortcut-name" }, name),
    h("p", { class: "shortcut-text" }, text),
    h("button", { class: "ghost-button is-small", type: "button", onclick }, label));
  const startIn = (view, body) => () => go(view).then(() => startHunt({ ...body, ...sizeBody() }));
  return h("div", { class: "shortcuts" },
    card("#F2C14E", t("discover.roulette"), t("home.roulette_text"), t("discover.spin"),
      startIn("discover", { kind: "roulette", ...rouletteGenre() })),
    card("#9DB4E6", t("discover.rabbit"), t("home.rabbit_text"), t("discover.enter"),
      startIn("discover", { kind: "rabbit", seed: "" })),
    genre
      ? card("#E3909E", t("home.news_title", { genre }), t(`period.${state.filters.days || "30"}`), t("news.search"),
        startIn("news", { kind: "news", genre, days: state.filters.days }))
      : card("#E3909E", t("view.news"), t("home.news_pick_text"), t("home.news_pick"), () => go("news")));
}

function recentList() {
  const finds = state.recent;
  if (!finds) return h("p", { class: "meta" }, t("common.loading"));
  if (!finds.length) return h("p", { class: "meta" }, t("home.recent_empty"));
  const shown = finds.slice(0, 8);
  return h("ol", { class: "tracks recent-list" }, shown.map((find, index) => h("li", { class: "track", "data-uri": find.uri },
    h("button", {
      class: "track-button",
      type: "button",
      title: t("action.play_title", { title: find.title }),
      onclick: () => playFinds(shown, find.uri),
    },
      h("span", { class: "track-index" }, String(index + 1)),
      find.image ? h("img", { class: "track-art", src: find.image, alt: "", loading: "lazy" }) : h("span", { class: "track-art" }),
      h("span", { class: "track-text" },
        h("span", { class: "track-title" }, find.title),
        h("span", { class: "track-sub" }, find.subtitle)),
      h("span", { class: "recent-where" }, t("home.recent_in", { playlist: find.playlist })),
      h("span", { class: "track-time" }, clock(find.duration_ms || 0))))));
}

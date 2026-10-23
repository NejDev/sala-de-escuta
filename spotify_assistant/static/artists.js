"use strict";

// ---------- Artists: a band's or artist's releases, with members' solo work and features

function artistsIntro() {
  const input = h("input", {
    class: "filter-control filter-genre",
    id: "artist-name",
    type: "search",
    maxlength: "60",
    autocomplete: "off",
    spellcheck: "false",
    required: true,
    placeholder: t("artists.placeholder"),
  });
  input.value = state.artistName;
  input.addEventListener("input", () => { state.artistName = input.value; });
  const submit = (event) => {
    event.preventDefault();
    state.artistFilters = { ...state.artistFilters, who: "" };
    startHunt({ kind: "artist", name: input.value.trim() });
  };
  return [
    viewHead("artists", t("view.artists"), t("artists.description")),
    h("form", { class: "filters", onsubmit: submit },
      h("label", { class: "filter", for: "artist-name" }, h("span", { class: "filter-label" }, t("artists.label")), input),
      h("button", { class: "play-button", type: "submit" }, t("artists.search"))),
  ];
}

function releaseDate(date) {
  const [year, month, day] = (date || "").split("-").map(Number);
  if (!year) return "";
  if (!month) return String(year);
  const value = new Date(year, month - 1, day || 1);
  return day
    ? value.toLocaleDateString(LOCALE, { day: "2-digit", month: "2-digit", year: "numeric" })
    : value.toLocaleDateString(LOCALE, { month: "2-digit", year: "numeric" });
}

function renderArtist(hunt, panel, list) {
  const filters = state.artistFilters;
  const signature = JSON.stringify(["artist", hunt.status, hunt.progress, hunt.message, hunt.releases.length, filters]);
  if (!panel.hidden && signature === state.huntSignature) return;
  state.huntSignature = signature;
  panel.hidden = false;
  if (hunt.candidates?.length) {
    renderCandidates(hunt, panel, list);
    return;
  }
  const artist = hunt.artist;
  const people = artist?.people || [];
  const running = hunt.status === "running";
  const percent = hunt.total ? Math.max(4, Math.round((hunt.progress / hunt.total) * 100)) : 4;
  const tally = RELEASE_TYPES
    .map((type) => [type, hunt.releases.filter((release) => release.type === type).length])
    .filter(([, count]) => count);
  const counts = tally.map(([type, count]) => t(`artists.count.${type}`, { count }));
  const choice = (id, label, options, key) => {
    const control = h("select", { class: "filter-control", id },
      options.map(([value, text]) => h("option", { value, selected: filters[key] === value }, text)));
    control.addEventListener("change", () => {
      state.artistFilters = { ...state.artistFilters, [key]: control.value };
      renderHunt();
    });
    return h("label", { class: "filter", for: id }, h("span", { class: "filter-label" }, label), control);
  };
  /** A box per kind of release found; "everything" ticks or clears them all, so "only X" takes two clicks. */
  const typeBoxes = () => {
    const hidden = new Set(filters.hidden);
    const shownTypes = tally.filter(([type]) => !hidden.has(type)).length;
    const hide = (types) => { state.artistFilters = { ...state.artistFilters, hidden: types }; renderHunt(); };
    const box = (label, checked, onchange, note = null, mixed = false) => {
      const input = h("input", { type: "checkbox", checked, onchange });
      input.indeterminate = mixed;
      return h("label", { class: "type-box" }, input, label, note && h("small", null, note));
    };
    return h("fieldset", { class: "type-boxes" },
      h("legend", { class: "filter-label" }, t("artists.type_label")),
      h("div", { class: "type-box-row" },
        box(t("artists.type.all"), shownTypes === tally.length,
          () => hide(shownTypes === tally.length ? tally.map(([type]) => type) : []), null,
          shownTypes > 0 && shownTypes < tally.length),
        tally.map(([type, count]) => box(t(`artists.type.${type}`), !hidden.has(type),
          () => hide(hidden.has(type) ? filters.hidden.filter((kind) => kind !== type) : [...filters.hidden, type]),
          compactNumber.format(count)))));
  };
  const chip = (id, label, note) => h("button", {
    class: "who-chip",
    type: "button",
    "aria-pressed": String(filters.who === id),
    onclick: () => { state.artistFilters = { ...state.artistFilters, who: id }; renderHunt(); },
  }, label, note && h("small", null, note));
  panel.replaceChildren(...[
    h("div", { class: "artist-head" },
      artist?.image && h("img", { class: "artist-photo", src: artist.image, alt: "" }),
      h("div", null,
        h("h2", { class: "hunt-title" }, hunt.label),
        h("p", { class: "meta" }, hunt.message),
        counts.length > 0 && h("p", { class: "meta" }, listFormat.format(counts)))),
    running && h("div", { class: "progress", "aria-hidden": "true" }, h("i", { style: `width: ${percent}%` })),
    h("div", { class: "actions" },
      artist && h("a", { class: "ghost-button", href: artist.uri }, t("artists.open_artist")),
      h("button", { class: "text-button", type: "button", onclick: () => startHunt(state.lastHunt) }, t("hunt.again.artist"))),
    people.length > 1 && h("div", { class: "who-chips", role: "group", "aria-label": t("artists.who_label") },
      chip("", t("artists.all")),
      people.map((person) => chip(person.spotify, person.name,
        person.role === "subgroup" ? t("artists.subgroup") : person.former ? t("artists.former") : null))),
    hunt.releases.length > 0 && h("div", { class: "filters artist-filters" },
      typeBoxes(),
      choice("release-order", t("artists.order_label"),
        ["new", "old"].map((order) => [order, t(`artists.order.${order}`)]), "order")),
  ].filter(Boolean));

  const shown = hunt.releases
    .filter((release) => !filters.hidden.includes(release.type))
    .filter((release) => !filters.who || release.who.some((person) => person.id === filters.who))
    .sort((a, b) => (filters.order === "old" ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date)));
  if (!shown.length) {
    list.replaceChildren(hunt.releases.length ? h("li", { class: "tracks-empty" }, t("artists.empty_filter")) : "");
    return;
  }
  const main = people[0]?.spotify;
  list.replaceChildren(...shown.map((release, index) => {
    // Who from this artist is on it, when it isn't simply the artist's own release.
    const others = release.who.filter((person) => person.id !== main).map((person) => person.name);
    return h("li", { class: "track release", "data-uri": release.uri },
      h("button", {
        class: "track-button",
        type: "button",
        title: t("action.play_title", { title: release.name }),
        onclick: () => playRelease(release),
      },
        h("span", { class: "track-index" }, String(index + 1)),
        release.image ? h("img", { class: "track-art", src: release.image, alt: "", loading: "lazy" }) : h("span", { class: "track-art" }),
        h("span", { class: "track-text" },
          h("span", { class: "track-title" }, release.name),
          h("span", { class: "track-sub" },
            h("span", { class: "release-type" }, t(`artists.badge.${release.type}`)),
            release.artists.join(", "),
            others.length > 0 && release.type !== "single" && release.type !== "album"
              ? ` ${t("artists.with", { names: listFormat.format(others) })}` : "")),
        h("span", { class: "release-date" }, releaseDate(release.date))),
      h("button", {
        class: "icon-button release-review",
        type: "button",
        title: t("reviews.review_album", { name: release.name }),
        "aria-label": t("reviews.review_album", { name: release.name }),
        onclick: () => openReview(release.id),
      }, icon(STAR_ICON)),
      h("a", { class: "text-button release-open", href: release.uri }, t("artists.open")));
  }));
  markPlaying();
}

/** Several artists share the name: photo, genres and latest release, so the person picks theirs. */
function renderCandidates(hunt, panel, list) {
  panel.replaceChildren(
    h("h2", { class: "hunt-title" }, hunt.label),
    h("p", { class: "meta" }, hunt.message));
  list.replaceChildren(h("li", { class: "candidates-row" }, h("ul", { class: "candidates" }, hunt.candidates.map((artist) =>
    h("li", null, h("button", {
      class: "candidate",
      type: "button",
      onclick: () => startHunt({ kind: "artist", name: artist.name, spotify: artist.id }),
    },
      artist.image
        ? h("img", { class: "candidate-photo", src: artist.image, alt: "" })
        : h("span", { class: "candidate-photo is-empty", "aria-hidden": "true" }, artist.name.charAt(0)),
      h("span", { class: "candidate-name" }, artist.name),
      artist.genres.length > 0 && h("span", { class: "candidate-meta" }, artist.genres.join(", ")),
      artist.latest && h("span", { class: "candidate-meta" },
        t("artists.latest", { name: artist.latest.name, year: artist.latest.year }))))))));
}

/** Own releases play from the start; on someone else's album, from the track where they appear. */
async function playRelease(release) {
  if (release.type === "feature" || release.type === "compilation") {
    try {
      const { uri } = await api("/api/artists/track", { album: release.id, artists: release.who.map((person) => person.id) });
      return command({ action: "play", context_uri: release.uri, offset_uri: uri });
    } catch {
      // not found on the album: play it from the start
    }
  }
  return play(release.uri);
}

function newsIntro() {
  const submit = (event) => {
    event.preventDefault();
    startHunt({ kind: "news", genre: state.filters.newsGenre, days: state.filters.days, ...sizeBody() });
  };
  return [
    viewHead("news", t("view.news"), t("news.description"), pauseNotice()),
    h("form", { class: "filters", onsubmit: submit },
      genreField("news-genre", "newsGenre", t("news.genre"), t("news.genre_placeholder"), true),
      ...sizeFilters(),
      choice("news-days", t("news.period"), PERIODS.map((days) => [days, t(`period.${days}`)]), "days"),
      h("button", { class: "play-button", type: "submit" }, t("news.search")),
      listenersHint(),
      genreList()),
  ];
}

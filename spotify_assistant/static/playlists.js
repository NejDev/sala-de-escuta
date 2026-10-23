"use strict";

// ---------- Playlists

function current() {
  return state.overview?.playlists.find((playlist) => playlist.key === state.selected);
}

function colorOf(playlist) {
  const index = state.overview.playlists.indexOf(playlist);
  return playlist.color || FALLBACK_COLORS[index % FALLBACK_COLORS.length];
}

/** Announces new medals once per browser: the count already announced is kept, so a reload stays quiet. */
function announceMedals(count) {
  // Without browser storage the count is kept in memory for this session only.
  const announced = Number(memory.get("medals-announced") ?? state.medalsAnnounced ?? 0) || 0;
  if (count > announced && state.view !== "achievements") toast(t("ach.new_toast"));
  if (count !== announced) {
    memory.set("medals-announced", String(Math.max(count, 0)));
    state.medalsAnnounced = Math.max(count, 0);
  }
}

async function loadOverview() {
  state.overview = await api("/api/overview");
  announceMedals(state.overview.achievements?.new || 0);
  renderShelf();
  renderAccount();
  if (state.view === "playlist" && current()) renderSleeve();
  if (state.view === "home") renderIntro();
  // A favorite rebuilding right now (by the button or on schedule): follow it until it ends.
  for (const playlist of state.overview.playlists) {
    if (playlist.favorite.running) watchFavorite(playlist.favorite.id);
  }
}

/** Who is in the room now, the language, the tour and the sign-out button (each friend uses their own Spotify). */
function renderAccount() {
  const me = state.overview?.me;
  if (!me) return;
  $("#account").replaceChildren(
    h("span", { class: "account-name", title: me.is_owner ? t("account.owner") : null }, me.name),
    h("div", { class: "lang-switch", role: "group", "aria-label": t("lang.label") }, langOptions()),
    h("button", { class: "text-button", type: "button", onclick: () => openTour(0) }, t("tour.open")),
    h("button", { class: "text-button", type: "button", onclick: logout }, t("account.logout")),
  );
}

async function logout() {
  try {
    await api("/api/logout", {});
  } catch (error) {
    toast(error.message, true);
    return;
  }
  location.reload();
}

/** Opens a playlist by key or one of the VIEWS screens. */
function go(key) {
  key = VIEW_ALIASES[key] || key;
  if ((key === "friends" || key === "achievements") && state.overview && !state.overview.friends) key = "home";
  return key in VIEWS ? openView(key) : select(key);
}

function shelfKeys() {
  return [...state.overview.playlists.map((playlist) => playlist.key), ...Object.keys(VIEWS)];
}

async function select(key) {
  if (!state.overview.playlists.some((playlist) => playlist.key === key)) return openView("home");
  state.view = "playlist";
  state.selected = key;
  state.confirmRemove = null;
  memory.set("selected", state.selected);
  history.replaceState(null, "", `#${encodeURIComponent(state.selected)}`);
  state.detail = null;
  state.addingOpen = false;
  closePicker({ restoreFocus: false });
  $("#hunt").hidden = true;
  renderShelf();
  renderSleeve();
  renderAdder();
  renderTracks();
  scrollToTop();
  await loadDetail();
}

async function loadDetail() {
  const name = state.selected;
  let detail;
  try {
    detail = await api(`/api/playlists/${encodeURIComponent(name)}`);
  } catch (error) {
    detail = { items: [] };
    toast(error.message, true);
  }
  if (state.view !== "playlist" || state.selected !== name) return;
  state.detail = detail;
  renderSleeve();
  renderTracks();
}

function renderShelf() {
  const onPlaylist = state.view === "playlist";
  // A dot in the playlist's color; it becomes an equalizer while that playlist is playing.
  const item = ({ key, label, color, uri, current, explore, number, badge }) => h("button", {
    class: explore ? "nav-item is-explore" : "nav-item",
    type: "button",
    style: color ? `--spine: ${color}` : null,
    "aria-current": current ? "page" : null,
    "data-uri": uri,
    title: t("nav.key", { label, number }),
    onclick: () => go(key),
  },
    h("span", { class: "nav-mark", "aria-hidden": "true" }, h("i"), h("i"), h("i")),
    h("span", null, label),
    badge > 0 && h("span", { class: "nav-badge", "aria-label": t("ach.new_badge", { count: badge }) }, String(badge)));
  const playlists = state.overview.playlists.map((playlist, index) => item({
    key: playlist.key,
    label: playlist.name,
    color: colorOf(playlist),
    uri: playlist.uri,
    current: onPlaylist && playlist.key === state.selected,
    number: index + 1,
  }));
  const views = Object.entries(VIEWS).filter(([key]) => (key !== "friends" && key !== "achievements") || state.overview.friends);
  const room = views.map(([key, label], index) => item({
    key,
    badge: key === "achievements" ? state.overview.achievements?.new : 0,
    label: t(label),
    explore: true,
    current: state.view === key,
    number: playlists.length + index + 1,
  }));
  const group = (label, items) => h("div", { class: "nav-group", role: "group", "aria-label": label },
    h("span", { class: "nav-label", "aria-hidden": "true" }, label),
    items);
  const emptyShelf = !playlists.length && h("span", { class: "nav-empty" }, t("nav.none_yet"));
  const add = h("button", {
    class: "nav-item nav-add",
    type: "button",
    "aria-haspopup": "dialog",
    "aria-label": t("pin.open"),
    title: t("pin.open"),
    onclick: (event) => openPinPicker(event.currentTarget),
  }, "+");
  $("#shelf").replaceChildren(
    group(t("nav.favorites"), [...(playlists.length ? playlists : [emptyShelf]), add]),
    group(t("nav.room"), room),
  );
  markPlaying();
}

/** Back to the top: on a computer the stage scrolls; on a phone, the whole page. */
function scrollToTop() {
  $("#stage").scrollTo({ top: 0 });
  window.scrollTo({ top: 0 });
}

function setMood(color) {
  document.documentElement.style.setProperty("--mood", color);
}

function renderSleeve() {
  const playlist = current();
  if (!playlist) return;
  $("#sleeve").className = "sleeve";
  setMood(colorOf(playlist));
  document.title = `Sala de escuta: ${playlist.name}`;

  const items = state.detail?.items;
  const count = items ? items.length : playlist.total;
  const meta = [t(playlist.kind === "podcasts" ? "count.episodes" : "count.tracks", { count })];
  if (items?.length) meta.push(longDuration(items.reduce((sum, item) => sum + item.duration_ms, 0)));
  const lines = [h("p", { class: "meta" }, meta.join(", ")), ...favoriteLines(playlist.favorite)];
  if (playlist.kind === "mix") {
    lines.push(h("p", { class: "meta" }, t("sleeve.mix", { sources: listFormat.format(playlist.sources) })));
  }

  const cover = playlist.image
    ? h("img", { class: "cover", src: playlist.image, alt: t("sleeve.cover", { name: playlist.name }) })
    : h("div", { class: "cover cover-empty", "aria-hidden": "true" }, playlist.name.charAt(0));

  const fav = playlist.favorite;
  const curated = fav.curated;
  const pinned = fav.kind === "pinned";
  // Curated playlists keep a base selection (playlists.json) and pinned ones are plain playlists;
  // the ones made from discoveries get new songs on every update, so adding by hand wouldn't stick.
  const canAdd = playlist.uri && (pinned || (curated && ["music", "podcasts"].includes(playlist.kind)));
  const actions = h("div", { class: "actions" },
    h("button", { class: "play-button", type: "button", disabled: !playlist.uri, onclick: () => play(playlist.uri) },
      playIcon(), t("action.play")),
    playlist.uri && h("a", { class: "ghost-button", href: playlist.uri }, t("sleeve.open_app")),
    curated && h("button", { class: "ghost-button", type: "button", onclick: () => startJob(false) }, refreshLabel(playlist)),
    fav.kind === "discovery" && h("button", {
      class: "ghost-button",
      type: "button",
      disabled: Boolean(fav.running),
      onclick: () => refreshFavorite(fav),
    }, t("sleeve.update_now")),
    curated && h("button", { class: "text-button", type: "button", onclick: () => startJob(true) }, t("sleeve.preview")),
    !pinned && everyControl(fav),
    canAdd && h("button", {
      class: "text-button",
      type: "button",
      "aria-expanded": String(state.addingOpen),
      "aria-controls": "adder",
      onclick: toggleAdder,
    }, t(playlist.kind === "podcasts" ? "sleeve.follow_show" : "sleeve.add_track")),
    h("button", { class: "text-button", type: "button", onclick: () => removeFavorite(fav) },
      t(state.confirmRemove === fav.id ? "fav.remove_confirm" : "fav.remove")),
  );

  $("#sleeve").replaceChildren(cover, h("div", { class: "sleeve-text" },
    h("h1", { class: "title" }, playlist.name),
    playlist.description && h("p", { class: "description" }, playlist.description),
    lines,
    actions,
  ));
}

/** When it updates, how the last update went, or what it is doing right now. */
function favoriteLines(fav) {
  if (fav.kind === "pinned") return [h("p", { class: "meta" }, t("pin.line"))];
  if (fav.running) {
    const percent = fav.running.total ? Math.max(4, Math.round((fav.running.progress / fav.running.total) * 100)) : 4;
    return [
      h("p", { class: "meta" }, t("fav.running", { message: fav.running.message })),
      h("div", { class: "progress", "aria-hidden": "true" }, h("i", { style: `width: ${percent}%` })),
    ];
  }
  const lines = [h("p", { class: "meta" }, t("fav.line", { every: t(`every.${fav.every}`), when: whenText(fav.next_run) }))];
  if (fav.status !== "ok" && fav.message) lines.push(h("p", { class: "meta is-warning" }, fav.message));
  else if (fav.last_run) lines.push(h("p", { class: "meta" }, t("fav.last", { when: whenText(fav.last_run, false) })));
  return lines;
}

function everyControl(fav) {
  const select = h("select", { class: "filter-control every-select", id: "every-select" },
    EVERY.map((every) => h("option", { value: every, selected: every === fav.every }, capitalize(t(`every.${every}`)))));
  select.addEventListener("change", () => setEvery(fav.id, select.value));
  return h("label", { class: "every-control", for: "every-select" }, t("fav.every_label"), select);
}

function favoriteChanged(id, view) {
  const playlist = state.overview?.playlists.find((item) => item.favorite.id === id);
  if (!playlist) return;
  playlist.favorite = view;
  if (state.view === "playlist" && current() === playlist) renderSleeve();
  if (state.view === "home") renderIntro();
}

async function refreshFavorite(fav) {
  try {
    favoriteChanged(fav.id, await api(`/api/favorites/${fav.id}/refresh`, {}));
  } catch (error) {
    toast(error.message, true);
    return;
  }
  watchFavorite(fav.id);
}

/** Follows a favorite's update until it ends, then shows the result and the new songs. */
async function watchFavorite(id) {
  if (state.watching.has(id)) return;
  state.watching.add(id);
  try {
    for (;;) {
      await sleep(1500);
      const view = await api(`/api/favorites/${id}`);
      favoriteChanged(id, view);
      if (!view.running) {
        if (view.message) toast(view.message, view.status !== "ok");
        break;
      }
    }
  } catch (error) {
    toast(error.message, true);
  } finally {
    state.watching.delete(id);
  }
  await loadOverview();
  if (state.view === "playlist" && current()?.favorite.id === id) loadDetail();
}

async function setEvery(id, every) {
  try {
    const view = await api(`/api/favorites/${id}`, { every });
    favoriteChanged(id, view);
    toast(view.notice);
  } catch (error) {
    toast(error.message, true);
  }
}

/** Two clicks: the first asks, the second takes it off the bar (the playlist stays on Spotify). */
async function removeFavorite(fav) {
  if (state.confirmRemove !== fav.id) {
    state.confirmRemove = fav.id;
    renderSleeve();
    return;
  }
  const playlist = current();
  try {
    const { message } = await api(`/api/favorites/${fav.id}/remove`, {});
    toast(message, false, { label: t("fav.undo"), onclick: () => putBack(fav, playlist) });
  } catch (error) {
    toast(error.message, true);
    return;
  }
  state.confirmRemove = null;
  await loadOverview();
  go("home");
}

/** Undo "Remove from the bar": a pinned shortcut is pinned again, the others come back as they were. */
async function putBack(fav, playlist) {
  const id = playlist?.uri?.split(":").pop();
  try {
    toast((fav.kind === "pinned"
      ? await api("/api/favorites/pin", { playlist: id })
      : await api(`/api/favorites/${fav.id}/show`, {})).message);
  } catch (error) {
    toast(error.message, true);
    return;
  }
  await loadOverview();
}

function refreshLabel(playlist) {
  if (!playlist.uri) return t("sleeve.create");
  return t(playlist.kind === "podcasts" ? "sleeve.update_now" : "sleeve.redo");
}

function renderTracks() {
  const list = $("#tracks");
  const playlist = current();
  if (!state.detail) {
    list.replaceChildren(h("li", { class: "tracks-empty" }, t("common.loading")));
    return;
  }
  const items = state.detail.items;
  if (!items.length) {
    let message = playlist.kind === "favorite"
      ? t("tracks.empty_favorite", { button: t("sleeve.update_now") })
      : playlist.kind === "pinned"
        ? t("tracks.empty_pinned", { button: t("sleeve.add_track") })
        : t("tracks.empty_curated", { button: t("sleeve.redo") });
    if (!playlist.uri) message = t("tracks.not_created", { button: t("sleeve.create") });
    else if (playlist.kind === "podcasts") message = t("tracks.no_episodes", { button: t("sleeve.update_now") });
    list.replaceChildren(h("li", { class: "tracks-empty" }, message));
    return;
  }
  list.replaceChildren(...items.map((item, index) => {
    const subtitle = item.type === "episode"
      ? [item.subtitle, relativeDay(item.release_date)].filter(Boolean).join(", ")
      : item.subtitle;
    return h("li", { class: "track", "data-uri": item.uri },
      h("button", {
        class: "track-button",
        type: "button",
        title: t("action.play_title", { title: item.title }),
        onclick: () => play(playlist.uri, item.uri),
      },
        h("span", { class: "track-index" }, String(index + 1)),
        item.image ? h("img", { class: "track-art", src: item.image, alt: "", loading: "lazy" }) : h("span", { class: "track-art" }),
        h("span", { class: "track-text" },
          h("span", { class: "track-title" }, item.title),
          h("span", { class: "track-sub" }, subtitle)),
        h("span", { class: "track-time" }, clock(item.duration_ms)),
      ));
  }));
  markPlaying();
}

// ---------- Adding tracks and shows

function toggleAdder() {
  state.addingOpen = !state.addingOpen;
  renderSleeve();
  renderAdder();
  if (state.addingOpen) $("#adder-input").focus();
}

function renderAdder() {
  const playlist = current();
  const adder = $("#adder");
  adder.hidden = !state.addingOpen || !playlist || playlist.kind === "mix";
  if (adder.hidden) return;
  const podcasts = playlist.kind === "podcasts";
  $("#adder-label").textContent = t(podcasts ? "adder.show_label" : "adder.track_label", { name: playlist.name });
  const input = $("#adder-input");
  input.value = "";
  input.placeholder = t(podcasts ? "adder.show_placeholder" : "adder.track_placeholder");
  $("#results").replaceChildren();
}

async function search(query) {
  const playlist = current();
  const seq = ++state.searchSeq;
  if (!query.trim()) {
    $("#results").replaceChildren();
    return;
  }
  const kind = playlist.kind === "podcasts" ? "show" : "track";
  try {
    const { results } = await api(`/api/search?kind=${kind}&q=${encodeURIComponent(query)}`);
    if (seq !== state.searchSeq) return;
    $("#results").replaceChildren(...(results.length
      ? results.map((result) => resultRow(result, playlist))
      : [h("li", { class: "results-empty" }, t("adder.none"))]));
  } catch (error) {
    toast(error.message, true);
  }
}

function resultRow(result, playlist) {
  const verb = t(playlist.kind === "podcasts" ? "adder.follow" : "adder.add");
  return h("li", { class: "result" },
    result.image ? h("img", { class: "track-art", src: result.image, alt: "" }) : h("span", { class: "track-art" }),
    h("span", { class: "track-text" },
      h("span", { class: "track-title" }, result.title),
      h("span", { class: "track-sub" }, result.subtitle)),
    h("button", {
      class: "ghost-button is-small",
      type: "button",
      "aria-label": `${verb} ${result.title}`,
      onclick: (event) => addItem(playlist, result, event.currentTarget),
    }, verb),
  );
}

async function addItem(playlist, result, button) {
  button.disabled = true;
  try {
    const { message } = await api(`/api/playlists/${encodeURIComponent(playlist.key)}/items`, {
      uri: result.uri,
      entry: result.entry,
    });
    button.textContent = t(playlist.kind === "podcasts" ? "adder.following" : "adder.added");
    toast(message);
    await Promise.all([loadOverview(), loadDetail()]);
  } catch (error) {
    button.disabled = false;
    toast(error.message, true);
  }
}

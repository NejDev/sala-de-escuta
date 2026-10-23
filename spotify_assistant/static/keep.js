"use strict";

// ---------- Keeping what you liked: a new playlist, or adding to one you already have

function defaultPlaylistName(hunt) {
  if (hunt.kind === "sense") return t("save.default_sense", { name: hunt.label });
  const day = new Date().toLocaleDateString(LOCALE, { day: "2-digit", month: "2-digit" });
  return t("save.default_name", { label: hunt.label, day });
}

/** Small panel next to the button (a bottom sheet on phones) to pick where the songs go. */
function openPicker(anchor, finds, mode) {
  closePicker({ restoreFocus: false });
  const hunt = huntHere();
  state.picker = {
    anchor,
    mode,
    from: mode,
    uris: finds.map((find) => find.uri),
    label: finds.length === 1 ? finds[0].title : t("count.songs", { count: finds.length }),
    name: finds.length > 1 && hunt ? defaultPlaylistName(hunt) : "",
    // Only the whole discovery can update itself: the recipe rebuilds all of it.
    canRepeat: Boolean(hunt) && finds.length > 1 && finds.length === hunt.finds.length,
    every: "weekly",
    busy: false,
    conflict: null,
    rect: anchor.getBoundingClientRect(),
  };
  document.body.append(h("div", { class: "picker", id: "picker", role: "dialog", "aria-labelledby": "picker-title" }));
  if (mode === "list" && !state.myPlaylists?.playlists && !state.myPlaylists?.loading) loadMyPlaylists();
  renderPicker();
  placePicker();
  focusPicker();
  document.addEventListener("pointerdown", pickerOutside, true);
}

function closePicker({ restoreFocus = true } = {}) {
  const picker = state.picker;
  if (!picker) return;
  $("#picker")?.remove();
  document.removeEventListener("pointerdown", pickerOutside, true);
  state.picker = null;
  if (!restoreFocus) return;
  // The button may have been redrawn meanwhile: look for the same song's button.
  const row = picker.uris.length === 1 && document.querySelector(`.find[data-uri="${CSS.escape(picker.uris[0])}"] .add-button`);
  (picker.anchor.isConnected ? picker.anchor : row)?.focus();
}

function pickerOutside(event) {
  if (!state.picker || event.target.closest("#picker") || state.picker.anchor.contains(event.target)) return;
  closePicker({ restoreFocus: false });
}

function focusPicker() {
  $("#picker")?.querySelector("input, .picker-option, .play-button")?.focus();
}

function switchPicker(changes) {
  Object.assign(state.picker, changes);
  renderPicker();
  placePicker();
  focusPicker();
}

async function loadMyPlaylists() {
  state.myPlaylists = { loading: true };
  try {
    state.myPlaylists = await api("/api/my-playlists");
  } catch (error) {
    state.myPlaylists = { error: error.message };
  }
  renderPicker();
  placePicker();
}

function renderPicker() {
  const panel = $("#picker");
  const picker = state.picker;
  if (!panel || !picker) return;
  const title = t({ list: "picker.title_add", new: "picker.title_new", pin: "pin.title" }[picker.mode]);
  const body = picker.conflict ? conflictView(picker)
    : picker.mode === "new" ? newPlaylistForm(picker)
      : picker.mode === "pin" ? pinChoices(picker)
        : playlistChoices(picker);
  panel.classList.toggle("is-busy", picker.busy);
  panel.replaceChildren(
    h("header", { class: "picker-head" },
      h("h2", { class: "picker-title", id: "picker-title" }, title),
      h("p", { class: "picker-sub" }, picker.label),
      h("button", { class: "picker-close", type: "button", "aria-label": t("common.close"), onclick: () => closePicker() },
        icon(CLOSE_ICON))),
    ...body);
}

/** "+" on the bar: one of your playlists as a shortcut, or a curated one back from outside the bar. */
async function openPinPicker(anchor) {
  closePicker({ restoreFocus: false });
  state.picker = {
    anchor, mode: "pin", from: "pin", uris: [], label: t("pin.sub"), busy: false, conflict: null,
    rect: anchor.getBoundingClientRect(), extras: null,
  };
  document.body.append(h("div", { class: "picker", id: "picker", role: "dialog", "aria-labelledby": "picker-title" }));
  renderPicker();
  placePicker();
  document.addEventListener("pointerdown", pickerOutside, true);
  const picker = state.picker;
  try {
    picker.extras = await api("/api/favorites/extras");
  } catch (error) {
    picker.extras = { error: error.message };
  }
  if (state.picker !== picker) return;
  renderPicker();
  placePicker();
  focusPicker();
}

function pinChoices(picker) {
  const extras = picker.extras;
  if (!extras) return [h("p", { class: "picker-note" }, t("common.loading"))];
  if (extras.error) return [h("p", { class: "picker-note is-error" }, extras.error)];
  const option = (item, sub, onclick) => h("li", null,
    h("button", { class: "picker-option", type: "button", disabled: picker.busy, onclick },
      item.image
        ? h("img", { class: "picker-art", src: item.image, alt: "", loading: "lazy" })
        : h("span", { class: "picker-art is-empty", "aria-hidden": "true" }, item.name.charAt(0)),
      h("span", { class: "picker-option-text" },
        h("span", { class: "picker-option-name" }, item.name),
        h("span", { class: "picker-option-sub" }, sub))));
  const rows = [
    ...extras.hidden.map((item) => option(item, t(item.kind === "curated" ? "pin.curated" : "pin.hidden"),
      () => pinAction(`/api/favorites/${item.fav}/show`, {}))),
    ...extras.playlists.map((item) => option(item, t("count.tracks", { count: item.total }),
      () => pinAction("/api/favorites/pin", { playlist: item.id }))),
  ];
  return [rows.length ? h("ul", { class: "picker-list" }, rows) : h("p", { class: "picker-note" }, t("pin.none"))];
}

async function pinAction(path, body) {
  const picker = state.picker;
  if (!picker || picker.busy) return;
  picker.busy = true;
  renderPicker();
  try {
    toast((await api(path, body)).message);
    closePicker();
    await loadOverview();
  } catch (error) {
    picker.busy = false;
    renderPicker();
    toast(error.message, true);
  }
}

function playlistChoices(picker) {
  const mine = state.myPlaylists || {};
  const option = (target, name, sub, art) => h("li", null,
    h("button", { class: "picker-option", type: "button", disabled: picker.busy, onclick: () => addToPlaylist(target) },
      art,
      h("span", { class: "picker-option-text" },
        h("span", { class: "picker-option-name" }, name),
        h("span", { class: "picker-option-sub" }, sub))));
  const rows = [option("finds", mine.finds || t("picker.finds"), t("picker.finds_sub"),
    h("img", { class: "picker-art is-round", src: "/mascot-head.webp?v=2", alt: "" }))];
  if (mine.loading) rows.push(h("li", { class: "picker-note" }, t("picker.loading")));
  else if (mine.error) rows.push(h("li", { class: "picker-note is-error" }, mine.error));
  for (const playlist of mine.playlists || []) {
    const art = playlist.image
      ? h("img", { class: "picker-art", src: playlist.image, alt: "", loading: "lazy" })
      : h("span", { class: "picker-art is-empty", "aria-hidden": "true" }, playlist.name.charAt(0));
    rows.push(option(playlist.id, playlist.name, t("count.tracks", { count: playlist.total }), art));
  }
  return [
    h("ul", { class: "picker-list" }, rows),
    h("button", { class: "picker-new", type: "button", disabled: picker.busy, onclick: () => switchPicker({ mode: "new" }) },
      t("picker.new")),
  ];
}

function newPlaylistForm(picker) {
  const input = h("input", {
    class: "picker-input",
    id: "picker-name",
    type: "text",
    maxlength: "100",
    autocomplete: "off",
    required: true,
    placeholder: t("picker.name_placeholder"),
  });
  input.value = picker.name;
  input.addEventListener("input", () => { picker.name = input.value; });
  const submit = (event) => {
    event.preventDefault();
    createPlaylist(false);
  };
  const every = picker.canRepeat && h("select", { class: "picker-input", id: "picker-every" },
    [["", t("picker.every_never")], ...EVERY.map((value) => [value, capitalize(t(`every.${value}`))])]
      .map(([value, label]) => h("option", { value, selected: value === picker.every }, label)));
  every?.addEventListener("change", () => { picker.every = every.value; });
  return [h("form", { class: "picker-form", onsubmit: submit },
    h("label", { class: "filter-label", for: "picker-name" }, t("picker.name_label")),
    input,
    every && h("label", { class: "filter-label", for: "picker-every" }, t("picker.every_label")),
    every,
    every && h("p", { class: "picker-hint" }, t("picker.every_hint")),
    h("div", { class: "picker-actions" },
      h("button", { class: "play-button is-small", type: "submit", disabled: picker.busy }, t("picker.create")),
      picker.from === "list"
        ? h("button", { class: "text-button", type: "button", onclick: () => switchPicker({ mode: "list" }) }, t("common.back"))
        : h("button", { class: "text-button", type: "button", onclick: () => closePicker() }, t("common.cancel"))))];
}

function conflictView(picker) {
  return [h("div", { class: "picker-form" },
    h("p", { class: "picker-conflict" }, picker.conflict, " ", t("picker.replace_question")),
    h("div", { class: "picker-actions" },
      h("button", { class: "play-button is-small is-danger", type: "button", disabled: picker.busy, onclick: () => createPlaylist(true) },
        t("picker.replace")),
      h("button", { class: "text-button", type: "button", onclick: () => switchPicker({ conflict: null }) }, t("picker.rename"))))];
}

async function addToPlaylist(target) {
  const picker = state.picker;
  if (!picker || picker.busy) return;
  picker.busy = true;
  renderPicker();
  try {
    const { message } = await api("/api/playlists/add", { playlist: target, uris: picker.uris });
    markAdded(picker.uris);
    toast(message);
    closePicker();
  } catch (error) {
    picker.busy = false;
    renderPicker();
    toast(error.message, true);
  }
}

async function createPlaylist(replace) {
  const picker = state.picker;
  if (!picker || picker.busy) return;
  const name = picker.name.trim();
  if (!name) {
    $("#picker-name")?.focus();
    return;
  }
  picker.busy = true;
  renderPicker();
  try {
    const every = picker.canRepeat ? picker.every || null : null;
    const { message, favorite } = await api("/api/playlists/new", { name, uris: picker.uris, replace, every });
    markAdded(picker.uris);
    state.myPlaylists = null;
    toast(message);
    closePicker();
    if (favorite) loadOverview();  // it's on the bar now
  } catch (error) {
    picker.busy = false;
    if (error.data?.exists) {
      switchPicker({ conflict: error.message });
      return;
    }
    renderPicker();
    toast(error.message, true);
  }
}

function markAdded(uris) {
  uris.forEach((uri) => state.added.add(uri));
  state.huntSignature = "";
  renderHunt();
}

/** Next to the button, below it, or above it when there's no room before the player. */
function placePicker() {
  const panel = $("#picker");
  const picker = state.picker;
  if (!panel || !picker) return;
  const sheet = window.matchMedia("(max-width: 760px)").matches;
  panel.classList.toggle("is-sheet", sheet);
  if (sheet) {
    panel.style.left = panel.style.top = "";
    return;
  }
  if (picker.anchor.isConnected) picker.rect = picker.anchor.getBoundingClientRect();
  const { rect } = picker;
  const bottom = window.innerHeight - $("#player").offsetHeight - 12;
  let top = rect.bottom + 8;
  if (top + panel.offsetHeight > bottom) top = Math.max(12, rect.top - 8 - panel.offsetHeight);
  // Starts at the button's left edge; buttons near the right edge (each song's "Add") get it aligned to their right.
  const fits = rect.left + panel.offsetWidth <= window.innerWidth - 12;
  const left = Math.max(12, fits ? rect.left : rect.right - panel.offsetWidth);
  panel.style.left = `${left}px`;
  panel.style.top = `${top}px`;
}

"use strict";

// ---------- Achievements: hidden medals and monthly titles among the people taking part (inside Friends)

async function loadAchievements() {
  try {
    state.achievements = await api("/api/achievements");
  } catch (error) {
    state.achievements = { error: error.message };
  }
  if (state.view === "achievements") renderIntro();
}

/** New medals show as a number on the tab; the server works them out every 15 minutes. */
async function pollMedals() {
  if (!state.overview?.friends || document.hidden) return;
  let summary;
  try {
    summary = await api("/api/achievements/summary");
  } catch {
    return;
  }
  const before = state.overview.achievements?.new || 0;
  state.overview.achievements = summary;
  announceMedals(summary.new || 0);
  if (summary.new !== before) renderShelf();
}

function achievementsView() {
  const data = state.achievements;
  const head = viewHead("keep", t("view.achievements"), t("ach.description"));
  if (!data) return [head, h("p", { class: "meta" }, t("common.loading"))];
  if (data.error) return [head, h("p", { class: "meta is-warning" }, data.error)];
  if (!data.sharing) {
    return [head, h("section", { class: "friends-join" },
      h("p", null, t("ach.need_friends")),
      h("button", { class: "play-button", type: "button", onclick: () => go("friends") }, t("ach.go_friends")))];
  }
  if (!data.on) {
    return [head, h("section", { class: "friends-join" },
      h("p", null, t("ach.invite")),
      h("p", { class: "meta" }, t("ach.notice")),
      h("button", { class: "play-button", type: "button", onclick: joinAchievements }, t("ach.join")))];
  }
  return [
    head,
    revealSection(data),
    profileSection(data),
    raceSection(data.race, t("ach.race"), t("ach.race_empty")),
    h("section", { class: "home-section" },
      h("div", { class: "section-head" }, h("h2", { class: "section-title" }, t("ach.mine"))),
      data.me.medals.length ? h("ul", { class: "medal-grid" }, data.me.medals.map((medal) => medalCard(medal, data, true)))
        : h("p", { class: "meta" }, t("ach.none_yet"))),
    roomSection(data),
    data.months.length > 0 && h("section", { class: "home-section" },
      h("div", { class: "section-head" }, h("h2", { class: "section-title" }, t("ach.months"))),
      data.months.map((month) => raceSection(month.titles, monthLabel(month.month), "", true))),
    listenersHint(),
    h("p", { class: "meta friends-me" }, t("ach.leave_text"), " ",
      h("button", { class: "text-button", type: "button", onclick: () => leaveAchievements(false) }, t("ach.leave")), " ",
      h("button", { class: "text-button", type: "button", onclick: () => leaveAchievements(true) },
        t(state.confirmForgetMedals ? "ach.forget_confirm" : "ach.forget"))),
  ].filter(Boolean);  // renderIntro spreads the list into the DOM: a false or null would show as text
}

/** Inside Friends: the switch, or a way to the tab. */
function achievementsSwitch() {
  const on = state.overview?.achievements?.on;
  return h("section", { class: "home-section" },
    h("div", { class: "section-head" }, h("h2", { class: "section-title" }, t("view.achievements"))),
    on ? h("p", { class: "meta" }, t("ach.leave_text"), " ",
      h("button", { class: "text-button", type: "button", onclick: () => go("achievements") }, t("ach.open_tab")))
      : [h("p", { class: "meta" }, t("ach.invite"), " ", t("ach.notice")),
        h("button", { class: "play-button", type: "button", onclick: joinAchievements }, t("ach.join"))]);
}

async function joinAchievements() {
  try {
    state.achievements = await api("/api/achievements", { on: true });
    toast(state.achievements.message);
  } catch (error) {
    toast(error.message, true);
    return;
  }
  await loadOverview();
  if (state.view === "friends") renderIntro();
  else go("achievements");
}

/** Leaving keeps the medals for a return; erasing takes two clicks. */
async function leaveAchievements(forget) {
  if (forget && !state.confirmForgetMedals) {
    state.confirmForgetMedals = true;
    renderIntro();
    return;
  }
  state.confirmForgetMedals = false;
  try {
    state.achievements = await api("/api/achievements", { on: false, forget });
    toast(state.achievements.message);
  } catch (error) {
    toast(error.message, true);
  }
  renderIntro();
  loadOverview();
}

/** A badge whose shape and colors come from the medal's id: nothing in it hints at the rule. */
function medalEmblem(medal) {
  let hash = 0;
  for (const char of medal.id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const shapes = ["is-round", "is-hex", "is-shield", "is-star"];
  return h("span", { class: `medal-emblem ${shapes[hash % shapes.length]}`, style: `--hue: ${hash % 360}`, "aria-hidden": "true" },
    medal.name.slice(0, 1));
}

function songLine(song) {
  return h("span", { class: "medal-song" },
    song.image ? h("img", { class: "track-art", src: song.image, alt: "", loading: "lazy" }) : h("span", { class: "track-art" }),
    h("span", { class: "track-text" },
      h("span", { class: "track-title" }, song.title),
      h("span", { class: "track-sub" }, song.artist)));
}

function medalCard(medal, data, own) {
  const rarity = own && medal.holders === 1 ? t("ach.only_you")
    : t("ach.holders", { count: medal.holders, total: data.participants });
  return h("li", { class: "medal-card" },
    medalEmblem(medal),
    h("div", { class: "medal-text" },
      h("p", { class: "medal-name" }, medal.name),
      own && medal.how && h("p", { class: "meta" }, medal.how),
      h("p", { class: "meta" }, t("ach.earned_on", { date: new Date(medal.at * 1000).toLocaleDateString(LOCALE) }), " · ", rarity),
      own && medal.lastfm && h("p", { class: "meta" }, lastfmLine(medal.lastfm)),
      medal.song && h("button", {
        class: "medal-song-button",
        type: "button",
        title: t("action.play_title", { title: medal.song.title }),
        onclick: () => command({ action: "play", uris: [medal.song.uri] }),
      }, songLine(medal.song))));
}

/** New medals one at a time: the card turns over to show what was earned (and how). */
function revealSection(data) {
  const fresh = data.new.map((id) => data.me.medals.find((medal) => medal.id === id)).filter(Boolean);
  if (!fresh.length) return null;
  const index = Math.min(state.reveal || 0, fresh.length - 1);
  const medal = fresh[index];
  const open = state.revealOpen === medal.id;
  const last = index === fresh.length - 1;
  return h("section", { class: "home-section reveal" },
    h("div", { class: "section-head" }, h("h2", { class: "section-title" }, t("ach.new_title", { count: fresh.length }))),
    h("button", {
      class: `reveal-card${open ? " is-open" : ""}`,
      type: "button",
      "aria-label": open ? medal.name : t("ach.reveal"),
      onclick: () => { state.revealOpen = medal.id; renderIntro(); },
    },
      h("span", { class: "reveal-face reveal-back", "aria-hidden": "true" }, "?"),
      h("span", { class: "reveal-face reveal-front", "aria-hidden": open ? null : "true" },
        medalEmblem(medal),
        h("strong", { class: "medal-name" }, medal.name),
        h("span", { class: "meta" }, medal.how),
        medal.song && songLine(medal.song))),
    !open && h("p", { class: "meta" }, t("ach.reveal")),
    open && h("button", { class: "play-button", type: "button", onclick: () => nextReveal(fresh, last) },
      t(last ? "ach.done" : "ach.next")));
}

async function nextReveal(fresh, last) {
  if (!last) {
    state.reveal = (state.reveal || 0) + 1;
    renderIntro();
    return;
  }
  try {
    state.overview.achievements = await api("/api/achievements/seen", { ids: fresh.map((medal) => medal.id) });
  } catch (error) {
    toast(error.message, true);
    return;
  }
  state.reveal = 0;
  state.revealOpen = null;
  renderShelf();
  await loadAchievements();
}

function highlightChip(medal) {
  return h("li", { class: "highlight-chip", title: medal.name }, medalEmblem(medal), h("span", null, medal.name));
}

function profileSection(data) {
  const me = data.me;
  const editing = Boolean(state.highlightDraft);
  return h("section", { class: "home-section profile-card" },
    h("div", { class: "section-head" },
      h("h2", { class: "section-title" }, me.name),
      h("p", { class: "meta" }, t("ach.count", { count: me.count, total: data.total }))),
    editing ? highlightPicker(me)
      : me.highlights.length ? h("ul", { class: "highlight-row" }, me.highlights.map(highlightChip))
        : h("p", { class: "meta" }, t("ach.no_highlights")),
    !editing && me.medals.length > 0 && h("button", {
      class: "text-button",
      type: "button",
      onclick: () => { state.highlightDraft = me.highlights.map((medal) => medal.id); renderIntro(); },
    }, t("ach.pick_highlights")));
}

function highlightPicker(me) {
  const toggle = (id, input) => {
    const draft = state.highlightDraft;
    if (!input.checked) {
      state.highlightDraft = draft.filter((other) => other !== id);
    } else if (draft.length >= MAX_HIGHLIGHTS) {
      input.checked = false;
      toast(t("ach.highlights_hint", { max: MAX_HIGHLIGHTS }));
    } else {
      draft.push(id);
    }
  };
  return h("div", { class: "highlight-picker" },
    h("p", { class: "meta" }, t("ach.highlights_hint", { max: MAX_HIGHLIGHTS })),
    h("ul", { class: "highlight-options" }, me.medals.map((medal) => h("li", null,
      h("label", { class: "highlight-option" },
        h("input", { type: "checkbox", checked: state.highlightDraft.includes(medal.id), onchange: (event) => toggle(medal.id, event.target) }),
        medalEmblem(medal),
        h("span", null, medal.name))))),
    h("div", { class: "actions" },
      h("button", { class: "play-button", type: "button", onclick: saveHighlights }, t("ach.save_highlights")),
      h("button", { class: "text-button", type: "button", onclick: () => { state.highlightDraft = null; renderIntro(); } },
        t("ach.cancel"))));
}

async function saveHighlights() {
  try {
    state.achievements = await api("/api/achievements/highlights", { ids: state.highlightDraft });
    toast(state.achievements.message);
  } catch (error) {
    toast(error.message, true);
    return;
  }
  state.highlightDraft = null;
  renderIntro();
}

function raceSection(titles, heading, empty, past = false) {
  return h("section", { class: past ? "race is-past" : "home-section race" },
    h("div", { class: "section-head" }, h(past ? "h3" : "h2", { class: "section-title" }, heading)),
    titles.length ? h("ul", { class: "race-list" }, titles.map((title) => h("li", { class: "race-item" },
      h("p", { class: "race-title" }, title.name),
      h("p", { class: "meta" }, listFormat.format(title.holders), " · ", title.value))))
      : h("p", { class: "meta" }, empty));
}

function monthLabel(month) {
  const [year, number] = month.split("-").map(Number);
  return new Date(year, number - 1, 1).toLocaleDateString(LOCALE, { month: "long", year: "numeric" });
}

function roomSection(data) {
  const card = (person) => {
    const open = state.openPerson === person.id;
    return h("li", { class: open ? "friend-card is-open" : "friend-card" },
      h("p", { class: "friend-name" }, person.name),
      h("p", { class: "meta" }, t("ach.count", { count: person.count, total: data.total })),
      person.highlights.length > 0 && h("ul", { class: "highlight-row" }, person.highlights.map(highlightChip)),
      person.medals.length > 0 && h("button", {
        class: "text-button",
        type: "button",
        "aria-expanded": String(open),
        onclick: () => { state.openPerson = open ? null : person.id; renderIntro(); },
      }, t(open ? "ach.hide_medals" : "ach.see_medals")),
      open && h("ul", { class: "medal-grid is-compact" }, person.medals.map((medal) => medalCard(medal, data, false))));
  };
  return h("section", { class: "home-section" },
    h("div", { class: "section-head" }, h("h2", { class: "section-title" }, t("ach.room"))),
    data.people.length ? h("ul", { class: "friend-grid" }, data.people.map(card)) : h("p", { class: "meta" }, t("ach.room_empty")));
}

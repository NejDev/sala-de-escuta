"use strict";

// ---------- The roulette's crate digger
// The mascot with a magnifying glass, going through a crate of records. Each song found goes
// onto the pile beside him, which starts empty and fills up; at the end he raises a record.

const PILE_SLOTS = 12;
const PILE_COLORS = ["#5CC8C0", "#D4A84B", "#E3909E", "#E6D5AA", "#9DB4E6", "#F06A4F"];
const SVG_NS = "http://www.w3.org/2000/svg";
const MASCOT = { hoodie: "#353C50", hoodieEdge: "#4A5470", pants: "#2A2F3B", hair: "#3B2A22", skin: "#E8B98F", green: "#45D483" };

function svg(tag, attrs, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs || {})) el.setAttribute(key, String(value));
  el.append(...children);
  return el;
}

function digger() {
  const records = svg("g", { class: "crate-records" },
    ...Array.from({ length: 7 }, (_, i) => svg("rect", {
      class: "crate-record",
      x: 86 + i * 9.5, y: 66, width: 8, height: 36, rx: 1,
      fill: PILE_COLORS[(i + 2) % PILE_COLORS.length],
    })));
  const crate = svg("g", { class: "crate" },
    svg("rect", { x: 80, y: 94, width: 76, height: 42, rx: 3, fill: "#8C5E36" }),
    svg("rect", { x: 80, y: 94, width: 76, height: 5, rx: 2, fill: "#A87444" }),
    svg("line", { x1: 80, y1: 109, x2: 156, y2: 109, stroke: "#6E4627", "stroke-width": 2 }),
    svg("line", { x1: 80, y1: 123, x2: 156, y2: 123, stroke: "#6E4627", "stroke-width": 2 }),
    svg("rect", { x: 110, y: 101, width: 16, height: 5, rx: 2.5, fill: "#5B3A20" }));
  const sleeve = { stroke: MASCOT.hoodie, "stroke-width": 7, "stroke-linecap": "round" };
  const person = svg("g", { class: "person" },
    // cargo pants and sneakers
    svg("rect", { x: 41, y: 100, width: 9, height: 34, rx: 4, fill: MASCOT.pants }),
    svg("rect", { x: 53, y: 100, width: 9, height: 34, rx: 4, fill: MASCOT.pants }),
    svg("ellipse", { cx: 47, cy: 135, rx: 7, ry: 3.5, fill: "#EEE7D7" }),
    svg("ellipse", { cx: 59, cy: 135, rx: 7, ry: 3.5, fill: "#EEE7D7" }),
    // back arm, sweeping the records with the magnifying glass
    svg("g", { class: "arm-glass" },
      svg("line", { x1: 66, y1: 76, x2: 98, y2: 66, ...sleeve }),
      svg("line", { x1: 98, y1: 66, x2: 104, y2: 62, stroke: "#EEE7D7", "stroke-width": 3, "stroke-linecap": "round" }),
      svg("circle", { cx: 110, cy: 57, r: 8, fill: "rgba(157,180,230,.25)", stroke: "#EEE7D7", "stroke-width": 2.5 })),
    // hoodie leaning toward the crate; messy hair and green headphones
    svg("g", { class: "torso", transform: "rotate(22 50 102)" },
      svg("rect", { x: 37, y: 66, width: 27, height: 40, rx: 10, fill: MASCOT.hoodie, stroke: MASCOT.hoodieEdge, "stroke-width": 1 }),
      svg("circle", { cx: 51, cy: 84, r: 4, fill: MASCOT.green }),
      svg("g", { class: "head" },
        svg("circle", { cx: 51, cy: 54, r: 11, fill: MASCOT.skin }),
        svg("path", { d: "M39.5 54 Q39 41.5 51 41.5 Q63 41.5 62.5 52 Q59 47.5 54.5 49.5 Q51 46 47 49.5 Q43 48.5 39.5 54 Z", fill: MASCOT.hair }),
        svg("path", { d: "M40 54 A11.5 11.5 0 0 1 62 50", fill: "none", stroke: MASCOT.green, "stroke-width": 2.2 }),
        svg("circle", { cx: 44.5, cy: 56, r: 4, fill: "#1B1F27", stroke: MASCOT.green, "stroke-width": 1.6 }),
        svg("circle", { cx: 57.5, cy: 56, r: 1.5, fill: "#0E1525" }))),
    // front arm going through the records
    svg("g", { class: "arm-dig" },
      svg("line", { x1: 70, y1: 78, x2: 95, y2: 90, ...sleeve }),
      svg("circle", { cx: 96, cy: 91, r: 4, fill: MASCOT.skin })),
    // celebration: arm up holding the record he found
    svg("g", { class: "arm-cheer" },
      svg("line", { x1: 70, y1: 78, x2: 93, y2: 45, ...sleeve }),
      svg("rect", { x: 83, y: 20, width: 22, height: 22, rx: 2, fill: "#F2C14E" }),
      svg("circle", { cx: 94, cy: 31, r: 6, fill: "#0E1525" }),
      svg("circle", { cx: 93, cy: 45, r: 4, fill: MASCOT.skin }),
      svg("path", { d: "M111 20 l6 -4 M113 31 l7 0 M78 16 l-6 -4", stroke: MASCOT.green, "stroke-width": 2, "stroke-linecap": "round" })));
  const pile = svg("g", { class: "pile" },
    ...Array.from({ length: PILE_SLOTS }, (_, i) => svg("rect", {
      class: "pile-slot",
      x: 170, y: 131 - i * 6, width: 40, height: 4.5, rx: 1,
    }, svg("title", {}))));
  const root = svg("svg", { class: "digger", id: "digger", viewBox: "0 0 220 145", "aria-hidden": "true" },
    svg("line", { x1: 18, y1: 138, x2: 216, y2: 138, stroke: "#2A3552", "stroke-width": 2 }),
    records, crate, person, pile);
  return h("div", { class: "digger-wrap" }, root, h("p", { class: "digger-count", id: "digger-count" }));
}

/** The mascot digs while the roulette draws; the pile grows with each song found. */
function updateDigger(hunt) {
  const el = $("#digger");
  if (!el) return;
  const roulette = hunt?.kind === "roulette" ? hunt : null;
  const finds = roulette ? roulette.finds : [];
  el.classList.toggle("is-digging", roulette?.status === "running");
  el.classList.toggle("is-done", roulette?.status === "done" && finds.length > 0);
  const filledBefore = Number(el.dataset.filled || 0);
  el.querySelectorAll(".pile-slot").forEach((slot, index) => {
    const find = finds[index];
    slot.classList.toggle("is-filled", Boolean(find));
    slot.classList.toggle("is-new", Boolean(find) && index >= filledBefore);
    slot.style.fill = find ? PILE_COLORS[index % PILE_COLORS.length] : "";
    slot.querySelector("title").textContent = find ? (find.tag || find.title) : "";
  });
  el.dataset.filled = String(finds.length);
  const count = $("#digger-count");
  if (count) {
    const vars = { found: finds.length, total: roulette?.total || PILE_SLOTS };
    count.textContent = roulette ? t(roulette.status === "running" ? "digger.running" : "digger.done", vars) : "";
  }
}

async function startHunt(body) {
  if (!body) return;
  state.lastHunt = body;
  closePicker({ restoreFocus: false });
  try {
    state.hunt = await api("/api/hunts", body);
  } catch (error) {
    toast(error.message, true);
    return;
  }
  state.huntSignature = "";
  renderIntro();
  renderHunt();
  $("#hunt").scrollIntoView({ behavior: "smooth", block: "start" });
  pollHunt();
}

async function pollHunt() {
  clearTimeout(state.huntTimer);
  let hunt;
  try {
    hunt = await api("/api/hunts/current");
  } catch (error) {
    toast(error.message, true);
    return;
  }
  if (!hunt) return;
  const finished = state.hunt?.status === "running" && hunt.status !== "running";
  state.hunt = hunt;
  if (huntHere()) renderHunt();
  if (hunt.status === "running") {
    state.huntTimer = setTimeout(pollHunt, 800);
  } else if (finished && hunt.status === "error") {
    toast(hunt.message, true);
  }
}

function renderHunt() {
  const panel = $("#hunt");
  const list = $("#tracks");
  const hunt = huntHere();
  updateDigger(hunt);
  if (!hunt) {
    panel.hidden = true;
    list.replaceChildren();
    return;
  }
  if (hunt.kind === "artist") {
    renderArtist(hunt, panel, list);
    return;
  }
  const signature = JSON.stringify([
    hunt.status, hunt.progress, hunt.finds.length, hunt.message, state.added.size, state.openDetails.size,
    state.blocked.length, state.showBlocked,
  ]);
  if (!panel.hidden && signature === state.huntSignature) return;
  state.huntSignature = signature;
  if (hunt.color) setMood(hunt.color);

  const running = hunt.status === "running";
  const empty = !hunt.finds.length;
  const percent = hunt.total ? Math.max(4, Math.round((hunt.progress / hunt.total) * 100)) : 4;
  const picker = (mode) => (event) => openPicker(event.currentTarget, hunt.finds, mode);
  panel.hidden = false;
  const header = [
    h("h2", { class: "hunt-title" }, hunt.label),
    h("p", { class: "meta" }, hunt.message),
    running && h("div", { class: "progress", "aria-hidden": "true" }, h("i", { style: `width: ${percent}%` })),
    h("div", { class: "actions" },
      h("button", { class: "play-button", type: "button", disabled: empty, onclick: () => playFinds(hunt.finds) },
        playIcon(), t("hunt.play_all")),
      h("button", { class: "ghost-button", type: "button", disabled: empty, "aria-haspopup": "dialog", onclick: picker("new") },
        t("hunt.create")),
      h("button", { class: "ghost-button", type: "button", disabled: empty, "aria-haspopup": "dialog", onclick: picker("list") },
        t("hunt.add_all")),
      h("button", { class: "text-button", type: "button", onclick: () => startHunt(state.lastHunt || { kind: hunt.kind }) },
        t(`hunt.again.${hunt.kind}`)),
      state.blocked.length > 0 && h("button", {
        class: "text-button",
        type: "button",
        "aria-expanded": String(state.showBlocked),
        "aria-controls": "blocked-list",
        onclick: () => { state.showBlocked = !state.showBlocked; renderHunt(); },
      }, t("hunt.blocked", { count: state.blocked.length })),
    ),
    state.showBlocked && state.blocked.length > 0 && h("ul", { class: "blocked-list", id: "blocked-list" },
      state.blocked.map((artist) => h("li", null,
        h("span", null, artist),
        h("button", { class: "text-button", type: "button", onclick: () => setBlocked(artist, false) }, t("hunt.unblock"))))),
  ];
  panel.replaceChildren(...header.filter(Boolean));

  // Only songs that just arrived get the "falling" animation in the list.
  const fresh = (find) => {
    const isNew = !state.landed.has(find.uri);
    state.landed.add(find.uri);
    return isNew && hunt.kind === "roulette";
  };
  if (hunt.kind === "rabbit") {
    list.replaceChildren(...hunt.chains.flatMap((chain) => [
      chainRow(chain),
      ...chain.finds.map((find, index) => findRow(find, hunt.finds, index, fresh(find))),
    ]));
  } else {
    list.replaceChildren(...hunt.finds.map((find, index) => findRow(find, hunt.finds, index, fresh(find))));
  }
  markPlaying();
}

function findDetails(find) {
  if (find.bpm) {
    return t("find.bpm", { bpm: find.bpm, energy: Math.round((find.energy || 0) * 100) });
  }
  const parts = [find.reason];
  if (find.fans != null && !/fãs|fans/.test(find.reason || "")) parts.push(t("find.fans", { fans: fans(find.fans) }));
  return parts.filter(Boolean).join(" ");
}

/** "123 listeners on Last.fm", linked to the track's page there (Last.fm's terms ask for the link). */
function lastfmLine(info) {
  if (info.listeners == null) return h("span", null, t("find.no_listeners"));
  const text = t("find.listeners", { count: info.listeners, n: compactNumber.format(info.listeners) });
  return info.url ? h("a", { class: "text-button", href: info.url, target: "_blank", rel: "noopener" }, text)
    : h("span", null, text);
}

function findRow(find, finds, index, isNew) {
  const added = state.added.has(find.uri);
  const details = findDetails(find);
  const artist = (find.artists || [])[0];
  const open = state.openDetails.has(find.uri);
  const classes = ["track", "find", open && "is-open", isNew && "is-new"].filter(Boolean).join(" ");
  return h("li", { class: classes, "data-uri": find.uri },
    h("button", {
      class: "track-button",
      type: "button",
      title: t("action.play_title", { title: find.title }),
      onclick: () => playFinds(finds, find.uri),
    },
      h("span", { class: "track-index" }, String(index + 1)),
      find.image ? h("img", { class: "track-art", src: find.image, alt: "", loading: "lazy" }) : h("span", { class: "track-art" }),
      h("span", { class: "track-text" },
        h("span", { class: "track-title" }, find.title),
        h("span", { class: "track-sub" }, find.subtitle)),
      find.bpm ? h("span", { class: "bpm" }, h("b", null, String(find.bpm)), " BPM")
        : find.released ? h("span", { class: "bpm", title: find.released }, relativeDay(find.released))
          : h("span"),
      h("span", { class: "track-time" }, clock(find.duration_ms)),
    ),
    h("button", {
      class: "info-button",
      type: "button",
      "aria-expanded": String(open),
      "aria-label": t("find.details_of", { title: find.title }),
      title: t("find.why"),
      onclick: () => toggleDetails(find.uri),
    }, infoIcon()),
    h("button", {
      class: added ? "add-button is-added" : "add-button",
      type: "button",
      "aria-haspopup": "dialog",
      "aria-label": t("find.add_title", { title: find.title }),
      onclick: (event) => openPicker(event.currentTarget, [find], "list"),
    }, t(added ? "find.added" : "find.add")),
    open && h("div", { class: "find-details" },
      details && h("span", null, details),
      find.lastfm && lastfmLine(find.lastfm),
      artist && h("button", { class: "text-button", type: "button", onclick: () => rabbitFrom(artist, find.title) },
        t("find.rabbit")),
      artist && h("button", { class: "text-button", type: "button", onclick: () => setBlocked(artist, true) },
        t("find.block", { artist }))),
  );
}

/** A rabbit hole that hops from this song to similar ones, shown in Discover. */
async function rabbitFrom(artist, title) {
  if (matchMedia("(max-width: 760px)").matches) closeSong();
  if (state.view !== "discover") await go("discover");
  startHunt({ kind: "rabbit", song: { artist, title }, ...sizeBody() });
}

async function setBlocked(artist, blocked) {
  try {
    const { message, artists } = await api("/api/blocked", { artist, blocked });
    state.blocked = artists;
    if (!artists.length) state.showBlocked = false;
    toast(message);
    // The server already took the artist out of the result; fetch the updated version.
    const hunt = await api("/api/hunts/current");
    if (hunt) state.hunt = hunt;
  } catch (error) {
    toast(error.message, true);
  }
  state.huntSignature = "";
  renderHunt();
}

function toggleDetails(uri) {
  if (state.openDetails.has(uri)) state.openDetails.delete(uri);
  else state.openDetails.add(uri);
  renderHunt();
}

function infoIcon() {
  const el = svg("svg", { viewBox: "0 0 24 24", "aria-hidden": "true" });
  el.append(svg("circle", { cx: 12, cy: 12, r: 9 }), svg("path", { d: "M12 11v5M12 7.5v.5" }));
  return el;
}

function fans(count) {
  if (count == null) return t("fans.few");
  return t("fans.count", { count, n: compactNumber.format(count) });
}

function chainRow(chain) {
  const last = chain.path[chain.path.length - 1];
  return h("li", { class: "chain" },
    h("ol", { class: "chain-path", "aria-label": t("chain.label") },
      chain.path.map((artist) => h("li", null, artist.name))),
    // Trips from a song list songs; only an artist's path says how many fans its last artist has.
    "fans" in last && h("p", { class: "meta", title: t("chain.fans_hint") }, `${last.name}: ${fans(last.fans)}.`));
}

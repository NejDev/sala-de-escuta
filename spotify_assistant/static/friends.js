"use strict";

// ---------- Friends: musical affinity and matches (only who joins)

function friendsView() {
  const data = state.friends;
  const head = viewHead("friends", t("view.friends"), t("friends.description"));
  if (!data) return [head, h("p", { class: "meta" }, t("common.loading"))];
  if (data.error) return [head, h("p", { class: "meta is-warning" }, data.error)];
  if (!data.sharing) {
    return [head, h("section", { class: "friends-join" },
      h("p", null, t("friends.join_text")),
      h("button", { class: "play-button", type: "button", onclick: joinFriends }, t("friends.join"))),
      accessSection(data.access)];
  }
  const card = (friend) => h("li", { class: "friend-card" },
    h("p", { class: "friend-name" }, friend.name),
    friend.medals?.length > 0 && h("ul", { class: "highlight-row" }, friend.medals.map(highlightChip)),
    friend.affinity
      ? h("p", { class: "friend-percent" }, `${friend.affinity.percent}%`, h("small", null, t("friends.percent_label")))
      : h("p", { class: "friend-percent is-empty" }, "—", h("small", null, t("friends.little"))),
    friend.affinity?.shared.length > 0 && h("p", { class: "meta" }, t("friends.shared", { names: listFormat.format(friend.affinity.shared) })),
    h("p", { class: "meta" }, t("friends.week", { count: friend.plays_7d })));
  return [
    head,
    h("section", { class: "home-section" },
      h("div", { class: "section-head" }, h("h2", { class: "section-title" }, t("friends.affinity"))),
      data.friends.length ? h("ul", { class: "friend-grid" }, data.friends.map(card)) : h("p", { class: "meta" }, t("friends.alone")),
      h("p", { class: "meta friends-hint" }, t("friends.affinity_hint")),
      !data.me.taste && h("p", { class: "meta" }, t("friends.building")),
      !data.me.top && h("p", { class: "meta" }, t("friends.top_authorize"), " ",
        h("a", { class: "text-button", href: "/login" }, t("player.auth_button")))),
    h("section", { class: "home-section" },
      h("div", { class: "section-head" }, h("h2", { class: "section-title" }, t("friends.feed"))),
      feedList(data.feed)),
    achievementsSwitch(),
    h("p", { class: "meta friends-me" }, t("friends.me", { count: data.me.plays_7d }), " ", t("friends.updates"), " ",
      h("button", { class: "text-button", type: "button", onclick: leaveFriends },
        t(!state.confirmLeave ? "friends.leave"
          : state.overview?.achievements?.on ? "friends.leave_confirm_medals" : "friends.leave_confirm"))),
    accessSection(data.access),
  ];
}

// ---------- Reviews: albums rated and written about, Letterboxd style (private or open to the room)

async function loadReviews() {
  try {
    state.reviews = await api("/api/reviews");
  } catch (error) {
    state.reviews = { error: error.message };
  }
  if (state.view === "reviews") renderIntro();
}

function reviewsView() {
  const data = state.reviews;
  const head = viewHead("reviews", t("view.reviews"), t("reviews.description"));
  const playing = state.player?.item;
  const start = h("section", { class: "home-section review-start" },
    h("form", { class: "review-link", onsubmit: openFromLink },
      h("label", { class: "field-label", for: "review-link" }, t("reviews.link_label")),
      h("div", { class: "review-link-row" },
        h("input", {
          class: "filter-control", id: "review-link", type: "text", inputmode: "url", autocomplete: "off",
          spellcheck: "false", placeholder: "https://open.spotify.com/album/…",
        }),
        h("button", { class: "play-button", type: "submit" }, t("reviews.open")))),
    playing?.album_id && h("p", { class: "meta" },
      h("button", { class: "text-button", type: "button", onclick: () => openReview(playing.album_id) },
        t("reviews.now_playing", { title: playing.title }))),
    h("p", { class: "meta" }, t("reviews.hint_more")));
  if (!data) return [head, start, h("p", { class: "meta" }, t("common.loading"))];
  if (data.error) return [head, start, h("p", { class: "meta is-warning" }, data.error)];
  const section = (title, items, empty) => h("section", { class: "home-section" },
    h("div", { class: "section-head" }, h("h2", { class: "section-title" }, title)),
    items.length ? h("ul", { class: "review-list" }, items.map((review) => reviewCard(review))) : h("p", { class: "meta" }, empty));
  return [
    head,
    start,
    section(t("reviews.room_title"), data.room, t("reviews.room_empty")),
    section(t("reviews.mine_title"), data.mine, t("reviews.mine_empty")),
  ];
}

function openFromLink(event) {
  event.preventDefault();
  const text = $("#review-link").value.trim();
  const found = text.match(/(?:open\.spotify\.com\/(?:intl-[a-z-]+\/)?album\/|spotify:album:)([A-Za-z0-9]{22})/)
    || text.match(/^([A-Za-z0-9]{22})$/);
  if (!found) {
    toast(t("reviews.link_invalid"), true);
    return;
  }
  openReview(found[1]);
}

function ratingText(rating) {
  return rating.toLocaleString(LOCALE, { maximumFractionDigits: 1 });
}

/** Five stars, filled up to the rating (halves included). */
function stars(rating, large = false) {
  return h("span", { class: large ? "stars is-large" : "stars", role: "img", "aria-label": t("reviews.stars", { value: ratingText(rating) }) },
    h("span", { class: "stars-base", "aria-hidden": "true" }, "★★★★★"),
    h("span", { class: "stars-fill", "aria-hidden": "true", style: `width: ${rating * 20}%` }, "★★★★★"));
}

/** Click a star's left half for half a star, its right half for the whole one (again to clear); arrows work too. */
function starsInput(draft) {
  const fill = h("span", { class: "stars-fill", "aria-hidden": "true" }, "★★★★★");
  const value = h("span", { class: "stars-value" });
  const input = h("input", {
    class: "stars-range", type: "range", min: "0", max: "10", step: "1", value: String(draft.rating * 2),
    "aria-labelledby": "rating-label",
    oninput: () => show(Number(input.value) / 2),
  });
  function show(rating) {
    draft.rating = rating;
    input.value = String(rating * 2);
    fill.style.width = `${rating * 20}%`;
    const label = rating ? t("reviews.stars", { value: ratingText(rating) }) : t("reviews.no_rating");
    value.textContent = rating ? ratingText(rating) : t("reviews.no_rating");
    input.setAttribute("aria-valuetext", label);
  }
  const box = h("span", {
    class: "stars is-large is-input",
    onclick: (event) => {
      const rect = box.getBoundingClientRect();
      const halves = Math.min(10, Math.max(1, Math.ceil(((event.clientX - rect.left) / rect.width) * 10)));
      show(halves / 2 === draft.rating ? 0 : halves / 2);
      input.focus({ preventScroll: true });
    },
  }, h("span", { class: "stars-base", "aria-hidden": "true" }, "★★★★★"), fill, input);
  show(draft.rating);
  return h("span", { class: "stars-input" }, box, value);
}

function reviewCard(review, compact = false) {
  const album = review.album;
  const who = t("reviews.by", { name: review.own ? t("reviews.you") : review.author, when: whenText(review.updated * 1000, false) });
  return h("li", { class: compact ? "review-card is-compact" : "review-card" },
    !compact && h("button", {
      class: "review-cover", type: "button", tabindex: "-1", "aria-hidden": "true", onclick: () => openReview(album.id),
    }, album.image ? h("img", { src: album.image, alt: "", loading: "lazy" }) : h("span")),
    h("div", { class: "review-body" },
      !compact && h("p", { class: "review-album" },
        h("button", { class: "review-album-name", type: "button", onclick: () => openReview(album.id) }, album.name),
        h("span", { class: "meta" }, albumLine(album))),
      h("p", { class: "review-head" },
        review.rating ? stars(review.rating) : null,
        h("span", { class: "meta" }, who),
        review.own && !review.public && h("span", { class: "review-private" }, t("reviews.private"))),
      review.text && h("p", { class: "review-text" }, review.text)));
}

function albumLine(album) {
  const artists = album.artists.join(", ");
  return album.year ? t("reviews.album_line", { artists, year: album.year }) : artists;
}

async function openReview(albumId) {
  closeReview();
  const dialog = h("dialog", {
    class: "review-sheet", id: "review-sheet", "aria-labelledby": "review-title",
    onclose: () => {
      dialog.remove();
      state.review = null;
    },
    onclick: (event) => event.target === dialog && dialog.close(),
  }, h("div", { class: "review-inner" }, h("p", { class: "meta" }, t("common.loading"))));
  document.body.append(dialog);
  dialog.showModal();
  try {
    const data = await api(`/api/reviews/album?id=${encodeURIComponent(albumId)}`);
    if (!dialog.isConnected) return;
    const mine = data.mine;
    state.review = {
      ...data,
      busy: false,
      confirmDelete: false,
      draft: { rating: mine?.rating || 0, text: mine?.text || "", public: mine ? mine.public : localStorage.getItem("review-public") === "1" },
    };
    renderReview();
    $("#review-sheet .stars-range")?.focus();
  } catch (error) {
    dialog.firstChild.replaceChildren(
      h("p", { class: "meta is-warning" }, error.message),
      h("button", { class: "text-button", type: "button", onclick: () => dialog.close() }, t("reviews.close")));
  }
}

function closeReview() {
  $("#review-sheet")?.close();
}

function renderReview() {
  const dialog = $("#review-sheet");
  const review = state.review;
  if (!dialog || !review) return;
  const { album, draft } = review;
  const hint = h("p", { class: "meta review-visibility-hint" });
  const choices = [[true, t("reviews.public")], [false, t("reviews.only_me")]].map(([value, label]) =>
    h("button", { class: "who-chip", type: "button", "data-public": String(value), onclick: () => setVisibility(value) }, label));
  function setVisibility(value) {
    draft.public = value;
    for (const chip of choices) chip.setAttribute("aria-pressed", String(chip.dataset.public === String(value)));
    hint.textContent = t(value ? "reviews.public_hint" : "reviews.only_me_hint");
  }
  setVisibility(draft.public);
  dialog.firstChild.replaceChildren(
    h("header", { class: "review-sheet-head" },
      album.image ? h("img", { class: "review-sheet-cover", src: album.image, alt: "" }) : h("span", { class: "review-sheet-cover" }),
      h("div", { class: "review-sheet-text" },
        h("h2", { class: "review-title", id: "review-title" }, album.name),
        h("p", { class: "meta" }, albumLine(album)),
        h("button", { class: "text-button", type: "button", onclick: () => play(album.uri) }, t("reviews.play"))),
      h("button", { class: "icon-button review-close", type: "button", "aria-label": t("reviews.close"), title: t("reviews.close"), onclick: closeReview }, "×")),
    h("form", { class: "review-form", onsubmit: saveReview },
      h("div", { class: "review-field" }, h("span", { class: "field-label", id: "rating-label" }, t("reviews.rating")), starsInput(draft)),
      h("div", { class: "review-field" },
        h("label", { class: "field-label", for: "review-text" }, t("reviews.text_label")),
        h("textarea", {
          class: "review-textarea", id: "review-text", rows: "6", maxlength: "2000", placeholder: t("reviews.text_placeholder"),
          oninput: (event) => { draft.text = event.target.value; },
        }, draft.text)),
      h("div", { class: "review-field" },
        h("span", { class: "field-label" }, t("reviews.visibility")),
        h("div", { class: "review-visibility", role: "group", "aria-label": t("reviews.visibility") }, choices),
        hint),
      h("div", { class: "review-actions" },
        h("button", { class: "play-button", type: "submit", disabled: review.busy }, t("reviews.save")),
        review.mine && h("button", { class: "text-button review-delete", type: "button", onclick: deleteReview },
          t(review.confirmDelete ? "reviews.delete_confirm" : "reviews.delete")),
        h("button", { class: "text-button", type: "button", onclick: closeReview }, t("reviews.cancel")))),
    h("section", { class: "review-room" },
      h("h3", { class: "review-room-title" }, t("reviews.others")),
      review.average != null && h("p", { class: "review-average" }, stars(review.average), " ",
        t("reviews.average", { value: ratingText(review.average), count: review.count })),
      review.room.length
        ? h("ul", { class: "review-list" }, review.room.map((other) => reviewCard(other, true)))
        : h("p", { class: "meta" }, t("reviews.others_empty"))));
}

async function saveReview(event) {
  event.preventDefault();
  const review = state.review;
  if (!review || review.busy) return;
  if (!review.draft.rating && !review.draft.text.trim()) {
    toast(t("reviews.need_something"), true);
    return;
  }
  review.busy = true;
  try {
    const result = await api("/api/reviews", {
      album: review.album.id, rating: review.draft.rating || null, text: review.draft.text, public: review.draft.public,
    });
    localStorage.setItem("review-public", review.draft.public ? "1" : "0");
    toast(result.message);
    closeReview();
    loadReviews();
  } catch (error) {
    review.busy = false;
    toast(error.message, true);
  }
}

async function deleteReview() {
  const review = state.review;
  if (!review.confirmDelete) {
    review.confirmDelete = true;
    renderReview();
    $("#review-sheet .review-delete")?.focus();
    return;
  }
  try {
    const result = await api("/api/reviews/delete", { album: review.album.id });
    toast(result.message);
    closeReview();
    loadReviews();
  } catch (error) {
    toast(error.message, true);
  }
}

/** Owner only: who may use Friends, one switch per person, and the default for people who join later. */
function accessSection(access) {
  if (!access) return null;
  const toggle = (pressed, label, onclick) => h("button", {
    class: "who-chip", type: "button", "aria-pressed": String(pressed), onclick,
  }, label);
  return h("section", { class: "home-section friends-access" },
    h("div", { class: "section-head" }, h("h2", { class: "section-title" }, t("friends.access_title"))),
    h("p", { class: "meta" }, t("friends.access_hint")),
    access.people.length
      ? h("ul", { class: "access-list" }, access.people.map((person) => h("li", null,
        h("span", null, person.name),
        toggle(person.allowed, t(person.allowed ? "friends.access_allowed" : "friends.access_blocked"),
          () => saveAccess({ user: person.id, allowed: !person.allowed })))))
      : h("p", { class: "meta" }, t("friends.access_nobody")),
    h("label", { class: "access-new" },
      h("input", { type: "checkbox", checked: access.new, onchange: (event) => saveAccess({ new: event.target.checked }) }),
      " ", t("friends.access_new")));
}

async function saveAccess(body) {
  try {
    state.friends = await api("/api/friends/access", body);
    toast(state.friends.message);
  } catch (error) {
    toast(error.message, true);
  }
  renderIntro();
}

function gapText(seconds) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  return minutes < 60 ? t("friends.gap_min", { count: minutes }) : t("friends.gap_h", { count: Math.round(minutes / 60) });
}

function feedList(events) {
  if (!events.length) return h("p", { class: "meta" }, t("friends.feed_empty"));
  return h("ol", { class: "tracks feed" }, events.map((event) => {
    const track = event.track;
    const artist = track.artists[0]?.name || "";
    const text = t("friends.match", { friend: event.friend, title: track.title, artist, gap: gapText(event.gap_s) });
    return h("li", { class: "track feed-item", "data-uri": track.uri },
      h("button", {
        class: "track-button",
        type: "button",
        title: t("action.play_title", { title: track.title }),
        onclick: () => command({ action: "play", uris: [track.uri] }),
      },
        track.image ? h("img", { class: "track-art", src: track.image, alt: "", loading: "lazy" }) : h("span", { class: "track-art" }),
        h("span", { class: "track-text" },
          h("span", { class: "feed-text" }, text),
          h("span", { class: "track-sub" }, whenText(event.at * 1000, false)))));
  }));
}

async function joinFriends() {
  if (state.friends && !state.friends.ready) {
    toast(t("friends.join_authorize"), false, { label: t("player.auth_button"), href: "/login" });
    return;
  }
  try {
    state.friends = await api("/api/friends", { share: true });
    toast(state.friends.message);
  } catch (error) {
    toast(error.message, true);
  }
  renderIntro();
}

/** Two clicks: the first asks, the second leaves and deletes the history. */
async function leaveFriends() {
  if (!state.confirmLeave) {
    state.confirmLeave = true;
    renderIntro();
    return;
  }
  state.confirmLeave = false;
  try {
    state.friends = await api("/api/friends", { share: false, forget: true });
    toast(state.friends.message);
  } catch (error) {
    toast(error.message, true);
  }
  renderIntro();
}

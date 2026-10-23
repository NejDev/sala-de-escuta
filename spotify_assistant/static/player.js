"use strict";

// ---------- Player

async function refreshPlayer() {
  try {
    state.player = await api("/api/player");
  } catch (error) {
    state.player = { item: null, error: error.message };
  }
  state.playerSyncedAt = performance.now();
  renderPlayer();
}

/** Polls the player without waste: 5 s while playing, 15 s when stopped, nothing with the tab hidden. */
function schedulePlayerPoll() {
  clearTimeout(state.pollTimer);
  const delay = state.player?.is_playing ? 5000 : 15000;
  state.pollTimer = setTimeout(async () => {
    if (!document.hidden) await refreshPlayer();
    schedulePlayerPoll();
  }, delay);
}

function refreshPlayerSoon(delay = 400) {
  clearTimeout(state.refreshTimer);
  state.refreshTimer = setTimeout(refreshPlayer, delay);
}

function position() {
  const player = state.player;
  if (!player?.item) return 0;
  const elapsed = player.is_playing ? performance.now() - state.playerSyncedAt : 0;
  return Math.min(player.progress_ms + elapsed, player.item.duration_ms);
}

function syncProgress(progressMs = position()) {
  state.player.progress_ms = progressMs;
  state.playerSyncedAt = performance.now();
}

function renderPlayer() {
  const bar = $("#player");
  const player = state.player || {};
  if (player.needs_scope) {
    bar.dataset.state = "auth";
    return;
  }
  const item = player.item;
  bar.dataset.state = item ? (player.is_playing ? "playing" : "paused") : "idle";
  $("#btn-play").setAttribute("aria-label", t(player.is_playing ? "player.pause" : "player.play"));
  $("#now-title").textContent = item ? item.title : t("player.nothing");
  $("#now-sub").textContent = item ? item.subtitle : (player.error || t("player.hint"));
  const art = $("#now-art");
  if (item?.image) {
    if (art.getAttribute("src") !== item.image) art.src = item.image;
    art.hidden = false;
  } else {
    art.hidden = true;
  }
  $("#btn-shuffle").setAttribute("aria-pressed", String(Boolean(player.shuffle)));
  const like = $("#btn-like");
  const likeLabel = t(player.liked ? "player.unlike" : "player.like");
  like.hidden = !item || !/^spotify:(track|episode):/.test(item.uri);
  like.setAttribute("aria-pressed", String(Boolean(player.liked)));
  like.setAttribute("aria-label", likeLabel);
  like.title = likeLabel;
  $("#btn-review").hidden = !item?.album_id;
  $("#btn-lyrics").hidden = !item;
  loadSong();
  const repeat = $("#btn-repeat");
  const mode = player.repeat || "off";
  repeat.dataset.mode = mode;
  repeat.setAttribute("aria-pressed", String(mode !== "off"));
  repeat.setAttribute("aria-label", t(`player.repeat_${mode}`));
  repeat.title = t(`player.repeat_${mode}`);
  const volume = $("#volume");
  volume.disabled = player.device?.volume == null;
  if (!volume.disabled && document.activeElement !== volume) {
    volume.value = player.device.volume;
    paintRange(volume);
  }
  $("#device").textContent = player.device?.name ? t("player.on_device", { name: player.device.name }) : "";
  $("#home-now")?.replaceWith(nowCard());
  tick();
  markPlaying();
}

function tick() {
  if (state.seeking) return;
  const duration = state.player?.item?.duration_ms || 0;
  const now = position();
  const seek = $("#seek");
  seek.max = String(Math.max(duration, 1));
  seek.value = String(now);
  paintRange(seek);
  $("#time-pos").textContent = clock(now);
  $("#time-dur").textContent = clock(duration);
  // The track ended: fetch the next one without waiting for the normal cycle.
  if (state.player?.is_playing && duration && now >= duration) refreshPlayerSoon(800);
}

function paintRange(input) {
  const min = Number(input.min);
  const span = (Number(input.max) - min) || 1;
  input.style.setProperty("--fill", `${((Number(input.value) - min) / span) * 100}%`);
}

function markPlaying() {
  const player = state.player || {};
  for (const item of document.querySelectorAll(".nav-item")) {
    const active = Boolean(item.dataset.uri) && item.dataset.uri === player.context_uri;
    item.classList.toggle("is-playing", active && Boolean(player.is_playing));
    item.classList.toggle("is-paused", active && !player.is_playing);
  }
  for (const row of document.querySelectorAll(".track")) {
    row.classList.toggle("is-current", Boolean(player.item) && row.dataset.uri === player.item.uri);
  }
}

async function command(body, optimistic) {
  if (state.player?.needs_scope) {
    toast(t("player.authorize_first"), true);
    return;
  }
  if (optimistic && state.player?.item) {
    optimistic(state.player);
    renderPlayer();
  }
  try {
    await api("/api/player", body);
  } catch (error) {
    toast(error.message, true);
  }
  refreshPlayerSoon(350);
}

function play(contextUri, offsetUri) {
  return command({ action: "play", context_uri: contextUri, offset_uri: offsetUri });
}

/** Plays a loose list of tracks (a sensation or discovery result) without creating a playlist. */
function playFinds(finds, offsetUri) {
  return command({ action: "play", uris: finds.map((find) => find.uri), offset_uri: offsetUri });
}

/** The heart: saves the song (or episode) playing in the person's Spotify library, or takes it out. */
async function toggleLike() {
  const player = state.player;
  const item = player?.item;
  if (!item) return;
  if (!player.library_ready) {
    toast(t("player.like_authorize"), false, { label: t("player.auth_button"), href: "/login" });
    return;
  }
  const liked = !player.liked;
  player.liked = liked;
  renderPlayer();
  try {
    toast((await api("/api/player", { action: "like", uri: item.uri, value: liked })).message);
  } catch (error) {
    if (state.player?.item?.uri === item.uri) state.player.liked = !liked;
    renderPlayer();
    toast(error.message, true);
  }
}

function togglePlay() {
  const player = state.player;
  if (player?.is_playing) {
    return command({ action: "pause" }, (p) => { syncProgress(); p.is_playing = false; });
  }
  if (player?.item) {
    return command({ action: "play" }, (p) => { syncProgress(); p.is_playing = true; });
  }
  const playlist = current();
  if (playlist?.uri) return play(playlist.uri);
}

function bindPlayer() {
  $("#btn-play").addEventListener("click", togglePlay);
  $("#btn-like").addEventListener("click", toggleLike);
  $("#btn-review").addEventListener("click", () => state.player?.item?.album_id && openReview(state.player.item.album_id));
  $("#btn-lyrics").addEventListener("click", toggleSong);
  $("#btn-prev").addEventListener("click", () => command({ action: "previous" }));
  $("#btn-next").addEventListener("click", () => command({ action: "next" }));
  $("#btn-shuffle").addEventListener("click", () => {
    const enabled = !state.player?.shuffle;
    command({ action: "shuffle", value: enabled }, (p) => { p.shuffle = enabled; });
  });
  // Repeat goes around like in Spotify: off -> the whole list -> this track -> off.
  $("#btn-repeat").addEventListener("click", () => {
    const next = { off: "context", context: "track", track: "off" }[state.player?.repeat || "off"];
    command({ action: "repeat", value: next }, (p) => { p.repeat = next; });
  });

  const seek = $("#seek");
  seek.addEventListener("input", () => {
    state.seeking = true;
    paintRange(seek);
    $("#time-pos").textContent = clock(Number(seek.value));
  });
  seek.addEventListener("change", () => {
    const value = Number(seek.value);
    state.seeking = false;
    command({ action: "seek", value }, () => syncProgress(value));
  });

  const volume = $("#volume");
  volume.addEventListener("input", () => paintRange(volume));
  volume.addEventListener("change", () => command({ action: "volume", value: Number(volume.value) }));
}

"use strict";

// ---------- Start

function bindGlobal() {
  $("#console-close").addEventListener("click", () => { $("#console").hidden = true; });
  $(".brand").addEventListener("click", (event) => {
    event.preventDefault();
    go("home");
  });
  $("#adder-input").addEventListener("input", (event) => {
    clearTimeout(state.searchTimer);
    const query = event.target.value;
    state.searchTimer = setTimeout(() => search(query), 300);
  });
  // The picker follows its button when the page scrolls or the window changes size.
  $("#stage").addEventListener("scroll", placePicker, { passive: true });
  window.addEventListener("scroll", placePicker, { passive: true });
  window.addEventListener("resize", placePicker);

  document.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "Escape") {
      if (state.picker) closePicker();
      else if (state.song?.open && !document.querySelector("dialog[open]")) closeSong();
      else $("#console").hidden = true;
      return;
    }
    const typing = event.target.closest?.("input, textarea, select");
    if (typing || state.picker || $("#tour")?.open || document.body.classList.contains("is-gated")) return;
    if (event.code === "Space") {
      if (event.target.closest?.("button, a")) return;  // space presses the focused button
      event.preventDefault();
      togglePlay();
    } else if (event.key === "ArrowRight") {
      command({ action: "next" });
    } else if (event.key === "ArrowLeft") {
      command({ action: "previous" });
    } else if (/^[1-9]$/.test(event.key) && state.overview) {
      const key = shelfKeys()[Number(event.key) - 1];
      if (key) go(key);
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refreshPlayer();
  });

  // Bookmarks and the back button only change the #; replaceState in select() doesn't fire this event.
  window.addEventListener("hashchange", () => {
    const key = decodeURIComponent(location.hash.slice(1));
    const showing = state.view === "playlist" ? state.selected : state.view;
    if (state.overview && key && (VIEW_ALIASES[key] || key) !== showing) go(key);
  });
}

async function init() {
  translatePage();
  bindGlobal();
  bindPlayer();
  try {
    await loadOverview();
  } catch (error) {
    if (!document.body.classList.contains("is-gated")) {
      $("#sleeve").replaceChildren(h("p", { class: "tracks-empty" }, error.message));
    }
    return;
  }
  // pollHunt resumes a discovery that was running when the page was reloaded.
  await Promise.all([go(state.initialKey), refreshPlayer(), pollHunt()]);
  schedulePlayerPoll();
  setInterval(tick, 500);
  setInterval(pollMedals, 120_000);
  if (!memory.get("tour-seen")) openTour(0);
}

init();

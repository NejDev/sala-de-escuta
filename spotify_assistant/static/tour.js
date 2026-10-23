"use strict";

// ---------- How it works: a short tour with the mascot

const TOUR = [
  { key: "welcome", art: "hero", focus: "50% 50%" },
  { key: "shelf", art: "shelf", focus: "50% 50%" },
  { key: "sense", art: "sensations", focus: "50% 50%" },
  { key: "discover", art: "roulette", focus: "50% 50%" },
  { key: "news", art: "news", focus: "50% 50%" },
  { key: "keep", art: "keep", focus: "50% 50%" },
];

function openTour(step = 0) {
  let dialog = $("#tour");
  if (!dialog) {
    dialog = h("dialog", { class: "tour", id: "tour", "aria-labelledby": "tour-title" });
    dialog.addEventListener("close", () => memory.set("tour-seen", "1"));
    // A click on the dimmed backdrop lands on the dialog itself.
    dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
    document.body.append(dialog);
  }
  closePicker({ restoreFocus: false });
  showTourStep(step);
  if (!dialog.open) dialog.showModal();
  dialog.querySelector(".tour-next")?.focus();
}

function showTourStep(step) {
  const dialog = $("#tour");
  state.tourStep = step;
  const { key, art, focus } = TOUR[step];
  const last = step === TOUR.length - 1;
  const goTo = (next) => {
    showTourStep(next);
    dialog.querySelector(".tour-next")?.focus();
  };
  dialog.replaceChildren(
    h("img", { class: "tour-art", src: `/mascot-${art}.webp?v=2`, alt: "", style: `object-position: ${focus}` }),
    h("div", { class: "tour-body" },
      h("p", { class: "tour-step" }, t("tour.step", { n: step + 1, total: TOUR.length })),
      h("h2", { class: "tour-title", id: "tour-title" }, t(`tour.${key}.title`, { name: state.overview?.me?.name || "" })),
      h("p", { class: "tour-text" }, t(`tour.${key}.text`)),
      h("ol", { class: "tour-dots", "aria-hidden": "true" },
        TOUR.map((_, index) => h("li", { class: index === step ? "is-current" : null }))),
      h("div", { class: "tour-actions" },
        step > 0 && h("button", { class: "text-button", type: "button", onclick: () => goTo(step - 1) }, t("common.back")),
        h("button", { class: "play-button tour-next", type: "button", onclick: () => (last ? dialog.close() : goTo(step + 1)) },
          t(last ? "tour.start" : "tour.next")))),
    h("button", { class: "tour-close", type: "button", "aria-label": t("tour.skip"), title: t("tour.skip"), onclick: () => dialog.close() },
      icon(CLOSE_ICON)),
  );
}

// ---------- Curated playlist updates (setup / preview)

async function startJob(dryRun) {
  try {
    renderConsole(await api("/api/jobs", { playlist: current().name, dry_run: dryRun }));
    pollJob();
  } catch (error) {
    toast(error.message, true);
  }
}

async function pollJob() {
  let job;
  try {
    job = await api("/api/jobs/current");
  } catch (error) {
    toast(error.message, true);
    return;
  }
  renderConsole(job);
  if (job.status === "running") {
    setTimeout(pollJob, 600);
    return;
  }
  if (job.status === "error") {
    toast(t("job.failed"), true);
    return;
  }
  if (job.dry_run) {
    toast(t("job.preview_ready"));
    return;
  }
  const outcome = job.lines.filter((line) => /gravada no Spotify|saved to Spotify|ficou vazia|came out empty/.test(line)).pop();
  toast(outcome ? outcome.trim() : t("job.done"));
  await Promise.all([loadOverview(), loadDetail()]);
}

function renderConsole(job) {
  const panel = $("#console");
  panel.hidden = false;
  panel.dataset.status = job.status;
  const name = job.name;
  $("#console-title").textContent = {
    running: `${job.label}…`,
    done: t(job.dry_run ? "job.title_preview_done" : "job.title_done", { name }),
    error: t("job.title_error", { name }),
  }[job.status];
  const box = $("#console-lines");
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  box.replaceChildren(...job.lines.map((line) => h("p", { class: lineClass(line) }, line.trim())));
  if (atBottom) box.scrollTop = box.scrollHeight;
}

function lineClass(line) {
  if (/não encontrado|not found/.test(line)) return "line is-warning";
  if (line.startsWith("   ")) return "line is-item";
  if (/: \d+ (itens|items)$/.test(line)) return "line is-heading";
  return "line";
}

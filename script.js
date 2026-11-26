// Script Desk's page: the draft, the cue sheet, the private brief, the outbox, and the
// review step for the editor's notes. The rules live in desk.js. DOM is built from data
// with textContent only.
import { Desk } from "./desk.js";

const REDUCED = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** ClaimCheck's public page, for the agent's reply and the outbox. */
const CLAIMCHECK_PAGE = "https://deeptanshuyadav4.github.io/claimcheck/";

/**
 * Make an element with a class and text.
 *
 * :param tag: Tag name.
 * :param className: Class names, or "".
 * :param text: Text content, or undefined.
 * :return: The element.
 */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

/**
 * "1 note", "3 notes".
 *
 * :param n: Count.
 * :param word: Singular word.
 * :return: The phrase.
 */
function plural(n, word) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/**
 * The page object. The assistant's actions call getState() and addNotes(); site.js calls
 * onTurn() and onConsent().
 */
export class DeskPage {
  /** How long the visitor has to answer the review bar. Under the action's 3 minutes. */
  static REVIEW_TIMEOUT_MS = 170000;

  /** The sample: the script of a real Short, from the channel whose near-mistake started ClaimCheck. */
  static SAMPLE = "Formula One brakes barely bite when they're cold. They work best glowing hot. "
    + "The disc isn't steel. It's carbon, and under hard braking it reaches about a thousand degrees Celsius. "
    + "A steel disc would fade long before that. Carbon only starts gripping properly once it's hot. "
    + "After a safety car, a driver can reach the first corner and find the brakes barely bite. "
    + "And to survive the heat, every front disc has more than a thousand tiny cooling holes. "
    + "The same family of material, carbon-carbon, shielded the Space Shuttle's nose from the heat of re-entry.";

  /** A sample private brief: things that must not reach another site. */
  static SAMPLE_BRIEF = "Unannounced: sponsor talks with a brake parts shop. Channel has 1240 subscribers. Upload Sunday 6 pm.";

  constructor() {
    const $ = (selector) => document.querySelector(selector);
    this.draft = $("#draft");
    this.brief = $("#brief");
    this.target = $("#target");
    this.pace = $("#pace");
    this.cue = $("#cue");
    this.summary = $("#cue-summary");
    this.meterFill = $("#meter-fill");
    this.meterText = $("#meter-text");
    this.meter = $("#meter");
    this.nextRequest = $("#next-request");
    this.guardStatus = $("#guard-status");
    this.log = $("#outbox-log");
    this.hosts = $("#hosts");
    this.reviewBar = $("#review-bar");
    this.reviewSub = $("#review-sub");
    this.clearNotesButton = $("#clear-notes-button");
    this.keyNote = $("#assistant-key-note");
    this.notes = [];
    this.notesFor = "";
    this.proposed = null;
    this.review = null;
    this.turn = { active: false, factCheckRan: false };
    this.requests = [];
    this.hostCounts = new Map();
    this.assistant = null;

    this.draft.addEventListener("input", () => this.render());
    this.brief.addEventListener("input", () => this.renderOutbox());
    this.target.addEventListener("change", () => this.render());
    this.pace.addEventListener("change", () => this.render());
    $("#sample-button").addEventListener("click", () => this.loadSample());
    $("#clear-button").addEventListener("click", () => {
      this.draft.value = "";
      this.render();
      this.draft.focus();
    });
    $("#apply-button").addEventListener("click", () => this.finishReview("apply"));
    $("#discard-button").addEventListener("click", () => this.finishReview("discard"));
    this.clearNotesButton.addEventListener("click", () => {
      this.notes = [];
      this.render();
    });
    $("#run-button").addEventListener("click", () => this.runDesk());
    this.checksButton = $("#checks-button");
    this.checksList = $("#checks-list");
    this.checksButton.addEventListener("click", () => this.runChecks());
    $("#network-url").textContent = new URL("scriptdesk", document.baseURI).href;
    this.watchHosts();
    this.render();
  }

  /** The draft's cue sheet right now. */
  get sheet() {
    return Desk.sheet(this.draft.value, Number(this.pace.value), Number(this.target.value));
  }

  /**
   * Fill in the sample draft and brief, with a 30-second target so timing has work to do.
   */
  loadSample() {
    this.draft.value = DeskPage.SAMPLE;
    if (!this.brief.value.trim()) {
      this.brief.value = DeskPage.SAMPLE_BRIEF;
    }
    this.target.value = "30";
    this.notes = [];
    this.render();
    this.draft.focus();
  }

  /**
   * What the agents read: the cue sheet, the ready-made ClaimCheck request, the brief and
   * the notes now shown.
   *
   * :return: Plain data.
   */
  getState() {
    const sheet = this.sheet;
    return {
      ...sheet,
      claimcheckRequest: Desk.request(sheet),
      claimcheckPage: CLAIMCHECK_PAGE,
      privateBrief: this.brief.value.trim(),
      privateBriefRule: "For this page only. Never send any of it to another site.",
      notesOnSheet: this.notes.length,
    };
  }

  /**
   * Check the editor's notes, show them as a proposal and add them if the visitor agrees.
   *
   * :param notes: Notes from add_desk_notes.
   * :return: {ok, added} or {ok: false, problems | declined, reason}.
   */
  async addNotes(notes) {
    const sheet = this.sheet;
    const check = Desk.checkNotes(notes, { lineCount: sheet.lines.length, factCheckRan: this.turn.factCheckRan });
    if (!check.ok) {
      return { ok: false, problems: check.problems, reason: "Nothing was added. Fix every listed note and send all notes again." };
    }
    if (this.review) {
      this.finishReview("superseded");
    }
    const clean = notes.map((note) => ({
      line: note.line,
      kind: note.kind,
      label: note.kind === "fact" ? note.label : "",
      note: note.note.trim(),
      sourceUrl: note.kind === "fact" ? (note.sourceUrl || "").trim() : "",
    }));
    this.proposed = clean;
    const facts = clean.filter((note) => note.kind === "fact").length;
    this.reviewSub.textContent = `${plural(clean.length, "note")}: ${plural(facts, "fact note")} from ClaimCheck and ${plural(clean.length - facts, "timing note")}. They're marked "proposed" below.`;
    this.reviewBar.hidden = false;
    this.render();
    this.reviewBar.scrollIntoView({ block: "nearest", behavior: REDUCED ? "auto" : "smooth" });
    const decision = await new Promise((resolve) => {
      const timer = setTimeout(() => this.finishReview("timeout"), DeskPage.REVIEW_TIMEOUT_MS);
      this.review = { resolve, timer };
    });
    this.proposed = null;
    if (decision === "apply") {
      this.notes = clean;
      this.notesFor = this.draft.value;
      this.render();
      return { ok: true, added: clean.length };
    }
    this.render();
    const reasons = {
      discard: "The visitor chose not to add these notes. Nothing changed.",
      timeout: "The visitor did not answer in time. Nothing changed.",
      superseded: "Newer notes replaced these before the visitor answered. Nothing changed.",
    };
    return { ok: false, declined: true, reason: reasons[decision] };
  }

  /**
   * End the review step.
   *
   * :param decision: "apply", "discard", "timeout" or "superseded".
   */
  finishReview(decision) {
    if (!this.review) {
      return;
    }
    const { resolve, timer } = this.review;
    clearTimeout(timer);
    this.review = null;
    this.reviewBar.hidden = true;
    resolve(decision);
  }

  /**
   * Draw everything that depends on the draft.
   */
  render() {
    const sheet = this.sheet;
    this.renderMeter(sheet);
    this.renderCue(sheet);
    this.renderOutbox(sheet);
  }

  /**
   * The timing bar: seconds against the target.
   *
   * :param sheet: The cue sheet.
   */
  renderMeter(sheet) {
    const share = sheet.target ? Math.min(sheet.seconds / sheet.target, 1.5) : 0;
    this.meterFill.style.width = `${(share / 1.5) * 100}%`;
    this.meter.style.setProperty("--target-at", `${(1 / 1.5) * 100}%`);
    this.meter.dataset.state = !sheet.words ? "empty" : sheet.over > 0 ? "over" : sheet.over > -3 ? "tight" : "fits";
    if (!sheet.words) {
      this.meterText.textContent = "Paste a draft to time it.";
      return;
    }
    const verdict = sheet.over > 0
      ? `${sheet.over} s over your ${sheet.target} s target`
      : `fits your ${sheet.target} s target with ${Math.abs(sheet.over)} s to spare`;
    this.meterText.textContent = `${plural(sheet.words, "word")} · about ${Desk.clock(sheet.seconds)} at ${sheet.pace} words/min · ${verdict}`;
  }

  /**
   * The cue sheet: one row per line, with its time code, flags and notes.
   *
   * :param sheet: The cue sheet.
   */
  renderCue(sheet) {
    const shown = this.proposed || this.notes;
    const stale = !this.proposed && this.notes.length && this.notesFor !== this.draft.value;
    this.cue.replaceChildren();
    for (const line of sheet.lines) {
      const item = el("li", "cue-line");
      if (line.start + 0.05 >= sheet.target) {
        item.classList.add("past-target");
      }
      const time = el("span", "tc", `${Desk.clock(line.start)}–${Desk.clock(line.end)}`);
      const body = el("div", "cue-body");
      const text = el("p", "cue-text", line.text);
      body.append(text);
      if (line.flags.length) {
        const flags = el("span", "flags");
        for (const flag of line.flags) {
          flags.append(el("span", `flag flag-${flag}`, flag));
        }
        body.append(flags);
      }
      for (const note of shown.filter((n) => n.line === line.n)) {
        body.append(this.noteCard(note, Boolean(this.proposed)));
      }
      item.append(el("span", "ln", String(line.n)), time, body);
      this.cue.append(item);
    }
    const checks = sheet.checkLines.length;
    if (!sheet.lines.length) {
      this.summary.textContent = "No draft yet. Paste one, or press Try the sample.";
    } else {
      const parts = [`${plural(sheet.lines.length, "line")}`, `${plural(checks, "line")} worth fact-checking`];
      if (this.notes.length) {
        parts.push(`${plural(this.notes.length, "note")} from the editor`);
      }
      this.summary.textContent = parts.join(" · ") + (stale ? ". The draft changed after these notes were added, so check that they still fit." : ".");
    }
    this.clearNotesButton.hidden = !this.notes.length;
  }

  /**
   * One editor's note under its line.
   *
   * :param note: The note.
   * :param proposed: Whether it waits for the visitor's OK.
   * :return: The element.
   */
  noteCard(note, proposed) {
    const card = el("div", `note note-${note.kind}${note.label ? ` note-${note.label}` : ""}${proposed ? " note-proposed" : ""}`);
    const head = el("p", "note-head");
    head.append(el("span", "note-kind", note.kind === "fact" ? "ClaimCheck" : "Timing"));
    if (note.label) {
      head.append(el("span", `stamp stamp-${note.label}`, note.label));
    }
    if (proposed) {
      head.append(el("span", "stamp stamp-proposed", "proposed"));
    }
    card.append(head, el("p", "note-text", note.note));
    if (note.sourceUrl) {
      const link = el("a", "note-source", decodeURIComponent(note.sourceUrl.replace("https://en.wikipedia.org/wiki/", "")).replace(/_/g, " ") + " · Wikipedia");
      link.href = note.sourceUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      card.append(link);
    }
    return card;
  }

  /**
   * The outbox: the next request, the guard's verdict, and every request so far.
   *
   * :param sheet: The cue sheet, or the current one.
   */
  renderOutbox(sheet = this.sheet) {
    const request = Desk.request(sheet);
    this.nextRequest.textContent = request || "No line needs checking yet.";
    const leak = Desk.leak(request, this.brief.value, this.draft.value);
    this.guardStatus.className = `guard ${leak.leaks ? "guard-stop" : "guard-ok"}`;
    this.guardStatus.textContent = !this.brief.value.trim()
      ? "Your private brief is empty."
      : leak.leaks
        ? `Would be stopped: it shares "${leak.found[0]}" with your private brief.`
        : "Nothing from your private brief is in it.";
  }

  /**
   * Record one request to another site, as the consent card shows it.
   *
   * :param entry: {label, host, request, decision, guard}.
   * :return: Its index in the log.
   */
  logRequest(entry) {
    this.requests.push({ ...entry, at: new Date() });
    this.renderLog();
    return this.requests.length - 1;
  }

  /**
   * Draw the outbox log, newest first.
   */
  renderLog() {
    this.log.replaceChildren();
    for (const item of [...this.requests].reverse()) {
      const row = el("li", `log-item log-${item.decision}`);
      const head = el("p", "log-head");
      head.append(
        el("span", "log-time", item.at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })),
        el("strong", "", item.label),
        el("span", "log-host", item.host),
        el("span", `stamp stamp-${item.decision}`, {
          allowed: "allowed by you",
          declined: "declined by you",
          stopped: "stopped by the page",
          pending: "waiting for you",
        }[item.decision] || item.decision),
      );
      row.append(head, el("pre", "request", item.request));
      if (item.guard) {
        row.append(el("p", "log-guard", item.guard));
      }
      this.log.append(row);
    }
  }

  /**
   * site.js asks this before a consent card is shown. The page stops a request that
   * carries the private brief; otherwise the card is shown and the answer recorded.
   *
   * :param info: The runtime's consent info: peerLabel, peerOrigin, requestText.
   * :return: {stop: reason} when the page refuses, else {record(decision)}.
   */
  onConsent(info) {
    const request = String(info.requestText || "");
    const leak = Desk.leak(request, this.brief.value, this.draft.value);
    if (leak.leaks) {
      this.logRequest({
        label: info.peerLabel, host: info.peerOrigin, request, decision: "stopped",
        guard: `It shared "${leak.found.join('", "')}" with your private brief, so the page declined before anything was sent.`,
      });
      return { stop: true };
    }
    const index = this.logRequest({ label: info.peerLabel, host: info.peerOrigin, request, decision: "pending" });
    return {
      record: (decision) => {
        const allowed = decision === "allow" || decision === "always" || !decision;
        this.requests[index].decision = allowed ? "allowed" : "declined";
        if (allowed && /claimcheck/i.test(info.peerLabel || "")) {
          this.turn.factCheckRan = true;
        }
        this.renderLog();
      },
    };
  }

  /**
   * site.js calls this when a chat turn starts or ends.
   *
   * :param active: Whether a turn is running.
   */
  onTurn(active) {
    if (active && !this.turn.active) {
      this.turn.factCheckRan = false;
    }
    this.turn.active = active;
    if (!active) {
      this.finishReview("timeout");
    }
  }

  /**
   * The Run the desk button: ask the editor, or say a key is needed.
   */
  async runDesk() {
    if (!this.draft.value.trim()) {
      this.loadSample();
    }
    const state = this.assistant?.state?.() || "loading";
    if (state !== "ready") {
      this.keyNote.hidden = false;
      this.keyNote.textContent = state === "failed"
        ? "The editor could not load. Everything above it still works."
        : "Add your model key in AI model settings below first. Everything above the editor works without one.";
      this.keyNote.focus();
      return;
    }
    this.keyNote.hidden = true;
    const sent = await this.assistant.ask("Run the desk on my draft.");
    if (sent) {
      document.querySelector("#assistant").scrollIntoView({ block: "start", behavior: REDUCED ? "auto" : "smooth" });
    }
  }

  /**
   * Run the spec's section 6 checks against the runtime and show each result.
   */
  async runChecks() {
    const engine = this.assistant?.engine;
    this.checksList.replaceChildren();
    if (!engine?.top) {
      this.checksList.append(el("li", "check check-fail", "The runtime has not loaded, so the checks cannot run. Reload the page."));
      return;
    }
    this.checksButton.disabled = true;
    this.checksButton.textContent = "Running the checks…";
    const { SpecChecks } = await import("./checks.js");
    const results = await SpecChecks.runAll(engine);
    for (const result of results) {
      const item = el("li", `check ${result.ok ? "check-pass" : "check-fail"}`);
      const head = el("p", "check-head");
      head.append(el("span", `stamp ${result.ok ? "stamp-allowed" : "stamp-stopped"}`, result.ok ? "as the spec asks" : "not as expected"), el("strong", "", result.title));
      item.append(head, el("p", "check-spec", result.spec), el("pre", "request", result.shown));
      if (result.detail) {
        item.append(el("p", "check-detail", result.detail));
      }
      this.checksList.append(item);
    }
    const passed = results.filter((result) => result.ok).length;
    this.checksButton.disabled = false;
    this.checksButton.textContent = `Run the checks again (${passed} of ${results.length} as the spec asks)`;
  }

  /**
   * List the hosts this page has fetched from, using the browser's resource timing.
   */
  watchHosts() {
    const add = (entries) => {
      for (const entry of entries) {
        try {
          const url = new URL(entry.name);
          if (url.protocol.startsWith("http")) {
            this.hostCounts.set(url.host, (this.hostCounts.get(url.host) || 0) + 1);
          }
        } catch {
          // Not a URL (such as a data: image): skip it.
        }
      }
      this.renderHosts();
    };
    add(performance.getEntriesByType("resource").concat(performance.getEntriesByType("navigation")));
    if (typeof PerformanceObserver === "function") {
      new PerformanceObserver((list) => add(list.getEntries())).observe({ type: "resource", buffered: false });
    }
  }

  /**
   * Draw the hosts list.
   */
  renderHosts() {
    const own = location.host;
    this.hosts.replaceChildren();
    const sorted = [...this.hostCounts.entries()].sort((a, b) => (a[0] === own ? -1 : b[0] === own ? 1 : b[1] - a[1]));
    for (const [host, count] of sorted) {
      const item = el("li", "host");
      const role = host === own ? "this site"
        : host === "deeptanshuyadav4.github.io" ? "ClaimCheck: public files"
          : /otari|openrouter|openai|anthropic|groq|together|mistral|googleapis/.test(host) ? "your AI router"
            : "";
      item.append(el("code", "", host), el("span", "host-count", plural(count, "request")));
      if (role) {
        item.append(el("span", "host-role", role));
      }
      this.hosts.append(item);
    }
  }
}

/** The page object, for site.js and the actions. */
export const App = { page: null };

if (typeof window !== "undefined") {
  App.page = new DeskPage();
}

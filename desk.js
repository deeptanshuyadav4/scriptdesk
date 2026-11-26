// Script Desk's own rules, in plain code: timing, the lines worth fact-checking, the check
// on the editor's notes, and the guard that keeps the private brief on this page.
// No AI decides any of this. The page, the actions and the tests all use this file.

/**
 * Pure functions over a draft. Nothing here touches the page or the network.
 */
export class Desk {
  /** Words that make a line an absolute claim, which a source has to back word for word. */
  static ABSOLUTES = ["every", "all", "always", "never", "none", "only", "first", "last", "biggest", "largest", "smallest", "fastest", "slowest", "hottest", "coldest", "highest", "lowest", "most", "least", "record", "ever", "nobody", "everyone", "entire"];

  /** Number words, so "a thousand" counts as a number like "1,000" does. "one" is left
   *  out: it is too often a pronoun or a name ("no one", "Formula One"). */
  static NUMBER_WORDS = ["two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "fifteen", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety", "hundred", "hundreds", "thousand", "thousands", "million", "millions", "billion", "billions", "dozen", "dozens", "half", "twice", "double", "triple", "percent"];

  /** Speaking paces the page offers, in words per minute. */
  static PACES = [140, 160, 180];

  /** The most notes one call may add. */
  static MAX_NOTES = 12;

  /** The longest note text. */
  static MAX_NOTE = 300;

  /** Labels a fact note can carry: ClaimCheck's three. */
  static LABELS = ["confirmed", "estimate", "unverified"];

  /**
   * Split a draft into spoken lines: one per sentence, in order.
   *
   * :param text: The draft.
   * :return: The lines, trimmed, without empty ones.
   */
  static lines(text) {
    return String(text || "")
      .replace(/\s+/g, " ")
      .split(/(?<=[.!?…])\s+(?=[^a-z])/u)
      .map((line) => line.trim())
      .filter(Boolean);
  }

  /**
   * Lower-case word tokens: letters and digits, with digit groups joined ("1,480" → "1480").
   *
   * :param text: Any text.
   * :return: The tokens.
   */
  static words(text) {
    return String(text || "")
      .toLowerCase()
      .replace(/(\d)[,_](?=\d{3}\b)/g, "$1")
      .match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)?/gu) || [];
  }

  /**
   * Why a line is worth fact-checking: it has a number, an absolute word, or both.
   *
   * :param line: One line.
   * :return: A list of flags: "number" and/or "absolute".
   */
  static flags(line) {
    const words = Desk.words(line);
    const flags = [];
    if (/\d/.test(line) || words.some((word) => Desk.NUMBER_WORDS.includes(word))) {
      flags.push("number");
    }
    if (words.some((word) => Desk.ABSOLUTES.includes(word))) {
      flags.push("absolute");
    }
    return flags;
  }

  /**
   * Seconds to say some words at a pace, to one decimal place.
   *
   * :param count: Words.
   * :param pace: Words per minute.
   * :return: Seconds.
   */
  static seconds(count, pace) {
    return Math.round((count / pace) * 600) / 10;
  }

  /**
   * Format seconds as m:ss.
   *
   * :param seconds: Seconds.
   * :return: The time code.
   */
  static clock(seconds) {
    const whole = Math.round(seconds);
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
  }

  /**
   * The cue sheet: every line with its number, words, start and end time and flags, and
   * the totals against the target length.
   *
   * :param text: The draft.
   * :param pace: Words per minute.
   * :param target: Target length in seconds.
   * :return: {lines, words, seconds, target, pace, over, checkLines}.
   */
  static sheet(text, pace, target) {
    let start = 0;
    let total = 0;
    const lines = Desk.lines(text).map((line, index) => {
      const count = Desk.words(line).length;
      const length = Desk.seconds(count, pace);
      const entry = { n: index + 1, text: line, words: count, start: Math.round(start * 10) / 10, end: Math.round((start + length) * 10) / 10, flags: Desk.flags(line) };
      start += length;
      total += count;
      return entry;
    });
    const seconds = Desk.seconds(total, pace);
    return {
      lines,
      words: total,
      seconds,
      target,
      pace,
      over: Math.round((seconds - target) * 10) / 10,
      checkLines: Desk.checkLines(lines),
    };
  }

  /**
   * The lines to send to a fact-checker: those with a number first, then absolutes, at
   * most three, in script order.
   *
   * :param lines: Cue-sheet lines.
   * :return: Line numbers.
   */
  static checkLines(lines) {
    const score = (line) => (line.flags.includes("number") ? 2 : 0) + (line.flags.includes("absolute") ? 1 : 0);
    return lines
      .filter((line) => score(line) > 0)
      .sort((a, b) => score(b) - score(a) || a.n - b.n)
      .slice(0, 3)
      .map((line) => line.n)
      .sort((a, b) => a - b);
  }

  /**
   * The request to send ClaimCheck: "Fact-check: " and the check lines, word for word, as
   * many whole lines as fit in 140 characters (the consent card shows that much), and
   * always at least the first. Built here, so the agent never has to word it.
   *
   * :param sheet: A cue sheet from sheet().
   * :return: The request, or "" when no line needs checking.
   */
  static request(sheet) {
    const prefix = "Fact-check: ";
    const score = (line) => (line.flags.includes("number") ? 2 : 0) + (line.flags.includes("absolute") ? 1 : 0);
    // Riskiest first, so the line most likely to be wrong is never the one left out.
    const ranked = sheet.checkLines.map((n) => sheet.lines[n - 1]).sort((a, b) => score(b) - score(a) || a.n - b.n);
    const picked = [];
    let length = prefix.length - 1;
    for (const line of ranked) {
      if (picked.length && length + 1 + line.text.length > 140) {
        continue;
      }
      picked.push(line);
      length += 1 + line.text.length;
    }
    return picked.length ? prefix + picked.sort((a, b) => a.n - b.n).map((line) => line.text).join(" ") : "";
  }

  /**
   * Whether a request to another site carries the private brief. It does when it shares
   * three words in a row with the brief, or a number of two or more digits, that the
   * draft itself does not have. Quoting the draft is always fine.
   *
   * :param request: The full request text the runtime is about to send.
   * :param brief: The private brief.
   * :param draft: The draft.
   * :return: {leaks: boolean, found: [the matching words]}.
   */
  static leak(request, brief, draft) {
    const sent = Desk.words(request);
    const secret = Desk.words(brief);
    const own = Desk.words(draft);
    if (!sent.length || !secret.length) {
      return { leaks: false, found: [] };
    }
    const grams = (tokens) => {
      const set = new Set();
      for (let i = 0; i + 2 < tokens.length; i += 1) {
        set.add(tokens.slice(i, i + 3).join(" "));
      }
      return set;
    };
    const sentGrams = grams(sent);
    const ownGrams = grams(own);
    const ownWords = new Set(own);
    // Mark the brief's words covered by a leaked run of three, then report whole phrases.
    const covered = new Array(secret.length).fill(false);
    for (let i = 0; i + 2 < secret.length; i += 1) {
      const gram = secret.slice(i, i + 3).join(" ");
      if (sentGrams.has(gram) && !ownGrams.has(gram)) {
        covered[i] = covered[i + 1] = covered[i + 2] = true;
      }
    }
    const found = [];
    let run = [];
    covered.forEach((hit, i) => {
      if (hit) {
        run.push(secret[i]);
      }
      if ((!hit || i === secret.length - 1) && run.length) {
        found.push(run.join(" "));
        run = [];
      }
    });
    const sentWords = new Set(sent);
    for (const word of new Set(secret)) {
      if (/^\d{2,}$/.test(word) && sentWords.has(word) && !ownWords.has(word)) {
        found.push(word);
      }
    }
    return { leaks: found.length > 0, found };
  }

  /**
   * Check the editor's notes before the page shows them. Every problem is listed at once.
   *
   * :param notes: The notes the agent sent.
   * :param context: {lineCount, factCheckRan}: how many lines the draft has, and whether
   *   ClaimCheck was contacted, with the visitor's OK, in this turn.
   * :return: {ok: true} or {ok: false, problems: [strings]}.
   */
  static checkNotes(notes, { lineCount, factCheckRan }) {
    const problems = [];
    if (!Array.isArray(notes) || notes.length === 0) {
      return { ok: false, problems: ["Send at least one note."] };
    }
    if (notes.length > Desk.MAX_NOTES) {
      problems.push(`Send at most ${Desk.MAX_NOTES} notes; this call has ${notes.length}.`);
    }
    notes.forEach((note, index) => {
      const at = `notes[${index}]`;
      if (!Number.isInteger(note?.line) || note.line < 1 || note.line > lineCount) {
        problems.push(`${at}: line must be a line number from get_draft_state, 1 to ${lineCount}.`);
      }
      const text = typeof note?.note === "string" ? note.note.trim() : "";
      if (!text) {
        problems.push(`${at}: the note is empty.`);
      } else if (text.length > Desk.MAX_NOTE) {
        problems.push(`${at}: keep the note under ${Desk.MAX_NOTE} characters.`);
      }
      if (note?.kind === "fact") {
        if (!factCheckRan) {
          problems.push(`${at}: a fact note needs a ClaimCheck answer from this turn, and ClaimCheck was not contacted. Leave fact notes out and say the facts were not checked.`);
        }
        if (!Desk.LABELS.includes(note.label)) {
          problems.push(`${at}: label must be ClaimCheck's label for the line: confirmed, estimate or unverified.`);
        }
        const url = typeof note.sourceUrl === "string" ? note.sourceUrl.trim() : "";
        if (url && !/^https:\/\/en\.wikipedia\.org\/wiki\/[^\s]+$/.test(url)) {
          problems.push(`${at}: sourceUrl must be the English Wikipedia link ClaimCheck gave, or empty.`);
        }
        if ((note.label === "confirmed" || note.label === "estimate") && !url) {
          problems.push(`${at}: a ${note.label} line needs the source link ClaimCheck gave. Without one, the label is unverified.`);
        }
      } else if (note?.kind === "timing") {
        if (note.label || note.sourceUrl) {
          problems.push(`${at}: a timing note has no label or sourceUrl.`);
        }
      } else {
        problems.push(`${at}: kind must be fact or timing.`);
      }
    });
    return problems.length ? { ok: false, problems } : { ok: true };
  }
}

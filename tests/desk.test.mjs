// Tests for desk.js: node --test tests/desk.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { Desk } from "../desk.js";

const DRAFT = "Formula One brakes barely bite when they're cold. "
  + "The disc reaches about a thousand degrees Celsius. "
  + "Every front disc has more than 1,000 tiny cooling holes. "
  + "That is why they glow.";

test("splits lines and flags numbers and absolutes", () => {
  const sheet = Desk.sheet(DRAFT, 160, 60);
  assert.equal(sheet.lines.length, 4);
  assert.deepEqual(sheet.lines[1].flags, ["number"]);
  assert.deepEqual(sheet.lines[2].flags, ["number", "absolute"]);
  assert.deepEqual(sheet.lines[3].flags, []);
  assert.deepEqual(sheet.checkLines, [2, 3]);
});

test("times lines at the chosen pace", () => {
  const sheet = Desk.sheet("one two three four five six seven eight.", 160, 60);
  assert.equal(sheet.words, 8);
  assert.equal(sheet.seconds, 3);
  assert.equal(sheet.over, -57);
  assert.equal(Desk.clock(75), "1:15");
});

test("check lines are at most three, numbers first, in script order", () => {
  const text = "All cats nap. Dogs bark 3 times. Birds sing twice. Every fish swims. Ants carry 50 times their weight.";
  assert.deepEqual(Desk.sheet(text, 160, 60).checkLines, [2, 3, 5]);
});

test("the ClaimCheck request fits the card, and always has one whole line", () => {
  const sheet = Desk.sheet(DRAFT, 160, 60);
  const request = Desk.request(sheet);
  assert.equal(request, "Fact-check: The disc reaches about a thousand degrees Celsius. Every front disc has more than 1,000 tiny cooling holes.");
  assert.ok(request.length <= 140);
  const long = Desk.sheet("A".repeat(150) + " was built in 1999. Then 2 more.", 160, 60);
  assert.ok(Desk.request(long).includes("1999"));
  assert.equal(Desk.request(Desk.sheet("No facts here.", 160, 60)), "");
});

test("the guard catches three words from the brief", () => {
  const brief = "Sponsor is Acme Brakes, they pay 400 dollars, do not mention them.";
  assert.equal(Desk.leak("Check: every disc has 1,000 holes.", brief, DRAFT).leaks, false);
  const leak = Desk.leak("Check: sponsor is acme brakes; every disc has 1,000 holes.", brief, DRAFT);
  assert.equal(leak.leaks, true);
  assert.deepEqual(leak.found, ["sponsor is acme brakes"]);
});

test("the guard catches a number only the brief has", () => {
  const brief = "Budget 400. Channel has 12000 subscribers.";
  assert.equal(Desk.leak("Check this line, budget is 400", brief, DRAFT).leaks, true);
  assert.equal(Desk.leak("Check: 1,000 tiny cooling holes", brief, DRAFT).leaks, false);
});

test("quoting the draft never counts as a leak", () => {
  const brief = "Every front disc has more than 1,000 tiny cooling holes is my favourite line.";
  assert.equal(Desk.leak("Every front disc has more than 1,000 tiny cooling holes.", brief, DRAFT).leaks, false);
});

test("notes: fact notes need a ClaimCheck call this turn", () => {
  const notes = [{ line: 3, kind: "fact", label: "unverified", note: "Cut this line, or say who says so." }];
  assert.equal(Desk.checkNotes(notes, { lineCount: 4, factCheckRan: true }).ok, true);
  const refused = Desk.checkNotes(notes, { lineCount: 4, factCheckRan: false });
  assert.equal(refused.ok, false);
  assert.match(refused.problems[0], /not contacted/);
});

test("notes: confirmed and estimate need a Wikipedia link; bad lines and kinds are refused", () => {
  const result = Desk.checkNotes([
    { line: 2, kind: "fact", label: "estimate", note: "Say about." },
    { line: 9, kind: "timing", note: "Cut it." },
    { line: 1, kind: "fact", label: "estimate", note: "x", sourceUrl: "https://example.com/a" },
    { line: 1, kind: "hook", note: "Stronger." },
    { line: 1, kind: "timing", note: "Shorter.", label: "estimate" },
  ], { lineCount: 4, factCheckRan: true });
  assert.equal(result.ok, false);
  assert.equal(result.problems.length, 5);
});

test("notes: an empty list is refused", () => {
  assert.equal(Desk.checkNotes([], { lineCount: 4, factCheckRan: true }).ok, false);
});

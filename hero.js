// The hero's sample cue sheet: the real sample script, timed by the same desk.js code the
// desk uses, so its numbers are never typed by hand. Presentation only: it reads the
// sample and drives the page's own "Load the sample" button.
import { Desk } from "./desk.js";
import { DeskPage } from "./script.js";

const HERO_TARGET = 30;
const HERO_PACE = 160;

/**
 * Make an element with a class and text.
 *
 * :param tag: Tag name.
 * :param className: Class names.
 * :param text: Text content, or undefined.
 * :return: The element.
 */
function el(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

/**
 * Draw the sample cue sheet, with the red target rule above the first line past it.
 */
function drawHeroSheet() {
  const list = document.querySelector("#hero-cue");
  const sum = document.querySelector("#hero-cue-sum");
  if (!list || !sum) {
    return;
  }
  const sheet = Desk.sheet(DeskPage.SAMPLE, HERO_PACE, HERO_TARGET);
  let ruled = false;
  sheet.lines.forEach((line, index) => {
    // A line that ends after the target runs past it, so the rule goes above that line.
    const past = line.end > sheet.target + 0.05;
    if (past && !ruled) {
      const rule = el("li", "hero-target");
      rule.setAttribute("aria-label", `Target ${Desk.clock(sheet.target)}`);
      rule.style.setProperty("--i", String(index));
      rule.append(el("span", "", `${Desk.clock(sheet.target)} target. Everything below runs over.`));
      list.append(rule);
      ruled = true;
    }
    const row = el("li", `hero-line${past ? " past" : ""}`);
    row.style.setProperty("--i", String(index));
    row.append(el("span", "ln", String(line.n)), el("span", "tc", `${Desk.clock(line.start)}–${Desk.clock(line.end)}`), el("span", "tx", line.text));
    list.append(row);
  });
  const verdict = sheet.over > 0 ? `${sheet.over} s over` : `${Math.abs(sheet.over)} s to spare`;
  sum.textContent = `${sheet.lines.length} lines · ${Desk.clock(sheet.seconds)} · ${verdict}`;
}

drawHeroSheet();

document.querySelector("#hero-sample")?.addEventListener("click", () => {
  document.querySelector("#sample-button")?.click();
  document.querySelector("#desk")?.scrollIntoView({ block: "start" });
});

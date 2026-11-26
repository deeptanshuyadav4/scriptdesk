// Registers Script Desk's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
import { App } from "./script.js";

/**
 * The page's actions: read the draft's cue sheet, and add the editor's notes after the
 * visitor approves them.
 */
class SiteActions {
  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(SiteActions.readDraftAction());
    actions.register(SiteActions.addNotesAction());
  }

  /**
   * The read action for the draft, its cue sheet and the ready-made ClaimCheck request.
   *
   * :return: The action definition.
   */
  static readDraftAction() {
    return {
      name: "get_draft_state",
      description: "Read the draft in this page's draft box as a cue sheet: each line with its number, words, start and end time and flags (number, absolute), the total seconds, the target length, the pace, how far over the target it is, the lines worth fact-checking (checkLines), the ready-made request for ClaimCheck (claimcheckRequest), ClaimCheck's page link (claimcheckPage), the visitor's private brief, which must never leave this page, and the notes now on the cue sheet. Changes nothing.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    };
  }

  /**
   * The write that puts the editor's notes on the cue sheet.
   *
   * :return: The action definition.
   */
  static addNotesAction() {
    return {
      name: "add_desk_notes",
      description: "Add the editor's notes to this page's cue sheet, next to their lines, replacing the old notes. Call it only when the visitor asks for the desk, a timing check or a fact check. The page checks every note first and adds nothing if any fails, listing every problem. A fact note needs ClaimCheck's answer from this turn. Notes that pass are shown to the visitor, who decides whether they go on the cue sheet; this can take a few minutes. Returns ok with the count, or ok false with the problems or the visitor's answer.",
      effect: "write",
      timeoutMs: 180000,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["notes"],
        properties: {
          notes: {
            type: "array",
            minItems: 1,
            maxItems: 12,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["line", "kind", "note"],
              properties: {
                line: { type: "integer", minimum: 1, description: "The line number from get_draft_state." },
                kind: { type: "string", enum: ["fact", "timing"], description: "fact: from ClaimCheck's reply. timing: from pace_coach." },
                label: { type: "string", enum: ["confirmed", "estimate", "unverified"], description: "Fact notes only: ClaimCheck's label for the line, unchanged." },
                note: { type: "string", maxLength: 300, description: "The advice: ClaimCheck's safer wording or reason, or pace_coach's cut or shorten advice." },
                sourceUrl: { type: "string", description: "Fact notes only: the English Wikipedia link ClaimCheck gave, or empty. Required for confirmed and estimate." },
              },
            },
          },
        },
      },
      execute: (args) => App.page.addNotes(args.notes),
    };
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;

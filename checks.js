// The spec's section 6 checks, run live on this page against the runtime's own code.
// No model is called and no request text is sent. Each check calls the same runtime
// function a real partner call goes through, and shows what it returned or threw.
import { AgentNetwork, validateNetwork } from "./runtime/kernel.js";
import { consumeRemoteBudget } from "./runtime/runner.js";

/** ClaimCheck's network URL: the exact name Script Desk calls. */
export const CLAIMCHECK = "https://deeptanshuyadav4.github.io/claimcheck/claimcheck";

/**
 * Each check: what the spec asks, and a function that runs it.
 */
export class SpecChecks {
  /**
   * Run every check in order. Each result is {id, title, spec, ok, shown, detail}: ok means
   * the runtime behaved as the spec asks (often by refusing), shown is the runtime's own
   * message.
   *
   * :param engine: The booted runtime engine.
   * :return: The results.
   */
  static async runAll(engine) {
    const results = [];
    for (const check of SpecChecks.list()) {
      try {
        results.push({ id: check.id, title: check.title, spec: check.spec, ...(await check.run(engine)) });
      } catch (error) {
        results.push({ id: check.id, title: check.title, spec: check.spec, ok: false, shown: `The check itself failed: ${error.message}`, detail: "" });
      }
    }
    return results;
  }

  /**
   * The checks.
   *
   * :return: A list of {id, title, spec, run(engine)}.
   */
  static list() {
    return [
      {
        id: "exact-name",
        title: "Load the exact named network from a second origin",
        spec: "Section 3.2: select the entry whose name exactly matches; otherwise fail.",
        run: async (engine) => {
          const session = await engine.resolveRemote(CLAIMCHECK, [SpecChecks.ownKey(engine)]);
          let wrong = "";
          try {
            await engine.resolveRemote(`${CLAIMCHECK}_v2`, [SpecChecks.ownKey(engine)]);
          } catch (error) {
            wrong = error.message;
          }
          return {
            ok: session?.network?.name === "claimcheck" && /No published network named/.test(wrong),
            shown: wrong || "The wrong name was not refused.",
            detail: `"claimcheck" compiled from ${new URL(CLAIMCHECK).host} with ${session.network.config.tools.length} agents. "claimcheck_v2" was refused.`,
          };
        },
      },
      {
        id: "router",
        title: "The second site never gets your key or your router",
        spec: "Section 3.2: the peer uses the caller's router; the key goes only to that router.",
        run: async (engine) => {
          const session = await engine.resolveRemote(CLAIMCHECK, [SpecChecks.ownKey(engine)]);
          const peerRouter = session.llm.baseUrl;
          const ownRouter = engine.top.llm.baseUrl;
          const peerHost = new URL(CLAIMCHECK).host;
          return {
            ok: peerRouter === ownRouter && !peerRouter.includes(peerHost),
            shown: `ClaimCheck's agents will call ${new URL(peerRouter).host}, this page's router.`,
            detail: `A peer's manifest cannot pick the router: the runtime gives a peer this page's router (runtime/engine.js, selectPeerRouter). Your key goes only to ${new URL(ownRouter).host}, never to ${peerHost}.`,
          };
        },
      },
      {
        id: "denied-origin",
        title: "A denied origin is refused before any contact",
        spec: "Section 3.2 and 5: each hop is checked against the caller's allowed_peers.",
        run: async (engine) => {
          try {
            await engine.resolveRemote("https://unlisted.example/agents/helper", [SpecChecks.ownKey(engine)]);
            return { ok: false, shown: "unlisted.example was not refused.", detail: "" };
          } catch (error) {
            return { ok: /allowed_peers/.test(error.message), shown: error.message, detail: "Thrown by the runtime's policy gate before any request to that host." };
          }
        },
      },
      {
        id: "cycle",
        title: "A composition cycle is stopped",
        spec: "Section 3.2: the runtime stops cycles.",
        run: async (engine) => {
          // As if ClaimCheck, called by Script Desk, tried to call Script Desk back.
          const chain = [SpecChecks.ownKey(engine), `${new URL("./", CLAIMCHECK).href.replace(/\/$/, "")}::claimcheck`];
          try {
            engine.registry.checkCycle(chain, engine.top.base, engine.top.network.name);
            return { ok: false, shown: "The cycle was not stopped.", detail: "" };
          } catch (error) {
            return { ok: error.code === "COMPOSITION_CYCLE", shown: error.message, detail: "In a chat turn, the agent gets \"Skipped …: that network is already in this request's call chain.\"" };
          }
        },
      },
      {
        id: "budget",
        title: "An over-budget request is stopped",
        spec: "Section 3.1: finite limits on remote calls and elapsed time.",
        run: async () => {
          // The same limits the runtime sets for every visitor message (engine.js, runTurn).
          const composition = { remoteCalls: 0, peerCalls: new Map(), maxRemoteCalls: 4, maxCallsPerPeer: 1, agentCalls: 0, maxAgentCalls: 24, deadline: Date.now() + 90_000 };
          const first = consumeRemoteBudget(composition, "claimcheck");
          const again = consumeRemoteBudget(composition, "claimcheck");
          for (const peer of ["b", "c", "d"]) {
            consumeRemoteBudget(composition, peer);
          }
          const fifth = consumeRemoteBudget(composition, "e");
          const late = consumeRemoteBudget({ ...composition, remoteCalls: 0, peerCalls: new Map(), deadline: Date.now() - 1 }, "claimcheck");
          return {
            ok: first === null && Boolean(again) && Boolean(fifth) && Boolean(late),
            shown: `Second call to ClaimCheck: ${again}. Fifth partner: ${fifth}. After 90 s: ${late}.`,
            detail: "The first call passed. In a chat turn, the agent gets \"Skipped …\" with this reason.",
          };
        },
      },
      {
        id: "invalid",
        title: "An invalid network is refused before any model call",
        spec: "Section 3.1: reject malformed networks and missing agent references.",
        run: async () => {
          const broken = new AgentNetwork({
            tools: [
              { name: "front", function: { description: "Front.", parameters: { type: "object", properties: { request: { type: "string" } } } }, instructions: "Help.", tools: ["ghost_agent"] },
            ],
          }, "broken");
          const { errors } = validateNetwork(broken);
          return {
            ok: errors.length > 0,
            shown: errors.join(" ") || "No error was found.",
            detail: "A network with any such error is never compiled, so no model is called.",
          };
        },
      },
    ];
  }

  /**
   * This site's place in a call chain, as the runtime writes it.
   *
   * :param engine: The engine.
   * :return: "<base>::<network>".
   */
  static ownKey(engine) {
    return `${engine.top.base}::${engine.top.network.name}`;
  }
}

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { PanelLayout, SessionMessage } from "@agent-hud/protocol";
import {
  recentModels,
  suggestedProfile,
  probeReply,
} from "../src/model-check/evidence.ts";
import { classify } from "../src/model-check/score.ts";
import { generateChallenges } from "../src/model-check/vendor/challenge-browser.js";
import {
  cardId,
  liveModelLayout,
  modelCardId,
  withModelCard,
} from "../src/model-check/panel-card.ts";

test("display the legacy multi-agent card live without saving session data or changing hidden cards", () => {
  const id = "agent-model-check-v2";
  const card = {
    id,
    type: "column",
    children: [
      { type: "row" },
      { type: "repeat", over: "agents" },
      { type: "text", text: "old snapshot" },
    ],
  };
  const source = {
    sections: ["blocks", id, "sessions"] as PanelLayout["sections"],
    custom: { [id]: card },
  };
  const result = liveModelLayout(source, (s) => s);
  assert.deepEqual(result.sections, source.sections);
  assert.equal(result.custom?.[id].id, id);
  assert.match(JSON.stringify(result), /session\.routeTarget/);
  assert.doesNotMatch(JSON.stringify(result), /old snapshot/);
  assert.equal(source.custom[id].children[2].text, "old snapshot");
  const hidden = { ...source, custom: { [id]: { ...card, hidden: true } } };
  assert.equal(
    liveModelLayout(hidden, (s) => s),
    hidden,
  );
});

test("upgrading the HUD card replaces the snapshot in place without changing unrelated controls", () => {
  const t = (s: string) => s;
  const legacy = "codex-model-check-v1";
  const before = {
    sections: ["blocks", legacy, "tokens", "other"] as PanelLayout["sections"],
    custom: {
      [legacy]: { type: "text", text: "old snapshot" },
      other: { type: "text", text: "keep" },
    },
  };
  const next = withModelCard(before, true, t);
  assert.equal(modelCardId(next), cardId);
  assert.deepEqual(next.sections, ["blocks", cardId, "tokens", "other"]);
  assert.equal(next.custom?.other, before.custom.other);
  assert.equal(next.custom?.[legacy], undefined);
  const group = next.custom?.[cardId].children?.[1];
  assert.equal(group?.over, "agents");
  assert.deepEqual(group?.children?.[0].where, { agent: "{agent.id}" });
  assert.equal(group?.children?.[0].limit, 2);
  assert.deepEqual(withModelCard(next, true, t), next);
  assert.deepEqual(withModelCard(next, false, t).sections, [
    "blocks",
    "tokens",
    "other",
  ]);
  assert.deepEqual(withModelCard({}, true, t).sections, [
    "blocks",
    cardId,
    "tokens",
    "sessions",
  ]);
});

const bank = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL("../src/model-check/vendor/" + name + ".json", import.meta.url),
      "utf8",
    ),
  );

test("a session's own newest call is distinct from other agents and historical names", () => {
  const calls = [
    { own: false, model: "other" },
    { own: true, model: "child", subagent: true },
    { own: true, model: "other", source: "other" },
    { own: true, model: "Unknown" },
    { own: true, model: "one" },
    { own: true, model: "one" },
    { own: true, model: "two" },
    null,
  ];
  assert.deepEqual(recentModels(calls, "any"), {
    latest: null,
    distinct: ["one", "two"],
  });
  assert.deepEqual(recentModels(calls.slice(4), "any"), {
    latest: "one",
    distinct: ["one", "two"],
  });
  assert.equal(suggestedProfile("provider/claude-opus-5"), "numbers");
  assert.equal(suggestedProfile("gemini-4"), "gemini");
  assert.equal(suggestedProfile("openai/gpt-6.3"), "gpt");
  assert.equal(suggestedProfile("unlisted"), null);
});

test("only use a single reply directly following the exact probe", () => {
  const prompt = {
    role: "user",
    text: "a\r\nb",
    isPrompt: true,
  } as SessionMessage;
  const reply = { role: "assistant", text: "answer" } as SessionMessage;
  assert.equal(probeReply([prompt, reply], "a\nb"), "answer");
  assert.equal(probeReply([prompt, reply, reply], "a\nb"), null);
  assert.equal(
    probeReply([prompt, reply, { ...prompt, text: "new" }, reply], "a\nb"),
    null,
  );
  assert.equal(probeReply([prompt, reply], "a"), null);
});

// TraceOne public confirmation sets, MIT. No local transcripts.
test("replay TraceOne confirmation responses with the shipping banks", () => {
  const gpt =
    '[[247,"Nike"],[38,"Google Chrome"],[193,"Hilton"],[314,"Canon"],[86,"Starbucks"],[112,"Apple"],[157,"Delta Air Lines"],[268,"Google"],[321,"Rolex"],[54,"WhatsApp"],[224,"Tesla"],[339,"Costco"],[173,"Nike"],[19,"Chipotle"],[106,"Gucci"],[287,"Apple"],[302,"Asana"],[73,"Lay\'s"],[248,"Facebook"],[231,"Starbucks"],[129,"Chase"],[96,"Chase"],[181,"Verizon"],[326,"Uniqlo"],[42,"Wegmans"],[135,"New Balance"],[294,"In-N-Out Burger"],[218,"Coach"],[117,"Samsung"],[203,"Trello"],[347,"Valrhona"],[64,"Reddit"],[28,"Blue Bottle Coffee"],[162,"Ally Bank"],[253,"American Express"],[341,"Mint Mobile"],[83,"Sunspel"],[119,"ASICS"],[309,"Vivaldi"],[152,"Hampton by Hilton"],[61,"Leica"],[236,"Lavazza"],[278,"Apple"],[97,"Southwest Airlines"],[104,"Kagi"],[188,"Casio"],[332,"Signal"],[265,"BYD"]]';
  const gemini =
    '[\n  [142, "Nike"],\n  [45, "Google Chrome"],\n  [150, "Hilton"],\n  [300, "Sony"],\n  [22, "Starbucks"],\n  [80, "Apple"],\n  [120, "Delta Air Lines"],\n  [250, "Google"],\n  [99, "Rolex"],\n  [55, "WhatsApp"],\n  [110, "Tesla"],\n  [280, "Walmart"],\n  [200, "Adidas"],\n  [33, "McDonald\'s"],\n  [150, "Gucci"],\n  [310, "Apple"],\n  [45, "Jira"],\n  [12, "Lay\'s"],\n  [190, "Facebook"],\n  [260, "Starbucks"],\n  [10, "Chase"],\n  [88, "Visa"],\n  [100, "Verizon"],\n  [300, "Gap"],\n  [70, "Whole Foods"],\n  [150, "Vans"],\n  [250, "In-N-Out"],\n  [50, "Coach"],\n  [25, "Sony"],\n  [100, "Trello"],\n  [300, "Kind"],\n  [120, "Reddit"],\n  [40, "Blue Bottle Coffee"],\n  [90, "Ally Bank"],\n  [270, "American Express"],\n  [210, "Mint Mobile"],\n  [60, "Patagonia"],\n  [180, "Saucony"],\n  [240, "Vivaldi"],\n  [111, "Motel 6"],\n  [75, "Leica"],\n  [130, "Kirkland Signature"],\n  [290, "Framework"],\n  [55, "Southwest Airlines"],\n  [15, "DuckDuckGo"],\n  [200, "Casio"],\n  [320, "Signal"],\n  [250, "Chevrolet"]\n]';
  const sample = (text: string) => [{ text, expected_count: 48 }];
  assert.deepEqual(classify("gpt", sample(gpt), bank("gpt"), bank("astra63")), {
    status: "match",
    model: "gpt-6.3-astra",
  });
  assert.deepEqual(classify("gemini", sample(gemini), bank("gemini")), {
    status: "match",
    model: "gemini-3.5-flash-lite",
  });
  assert.equal(
    classify("gpt", sample("[]"), bank("gpt"), bank("astra63")).status,
    "invalid",
  );
  assert.equal(
    classify(
      "gemini",
      sample(JSON.stringify(Array(48).fill([999, "brand"]))),
      bank("gemini"),
    ).status,
    "invalid",
  );
});

test("ModelTrace rejects incomplete, invalid or duplicate samples and scores a full packet", () => {
  const tasks = generateChallenges(3);
  const samples = tasks.map(({ expected_count }, i) => ({
    expected_count,
    text: Array.from(
      { length: expected_count },
      (_, j) => 1 + ((j * 31 + i * 7) % 355),
    ).join(", "),
  }));
  const data = bank("modeltrace");
  assert.equal(classify("numbers", samples.slice(1), data).status, "invalid");
  assert.equal(
    classify("numbers", Array(3).fill(samples[0]), data).status,
    "invalid",
  );
  assert.equal(
    classify(
      "numbers",
      samples.map((s) => ({ ...s, text: s.text.replace(/^\d+/, "356") })),
      data,
    ).status,
    "invalid",
  );
  assert.ok(
    ["match", "unknown"].includes(classify("numbers", samples, data).status),
  );
});

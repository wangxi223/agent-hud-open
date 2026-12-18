import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import type { PanelLayout, SessionMessage } from "@agent-hud/protocol";
import {
  recentModels,
  suggestedProfile,
  probeReply,
} from "../src/model-check/evidence.ts";
import { classify } from "../src/model-check/score.ts";
import { generateChallenges } from "../src/model-check/vendor/challenge-browser.js";
import { decodeDetector } from "../src/model-check/vendor/dubias/detector-codec.ts";
import { supportsSharedDetector } from "../src/model-check/vendor/dubias/shared-detector.ts";
import { generateChallenges as generateDubiasChallenges } from "../src/model-check/vendor/dubias/challenge-browser.js";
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
  assert.equal(suggestedProfile("deepseek-v4-pro"), "dubias");
  assert.equal(suggestedProfile("kimi-k3.1-pro"), "dubias");
  assert.equal(suggestedProfile("glm-5.4"), "dubias");
  assert.equal(suggestedProfile("qwen4-max"), "dubias");
  assert.equal(suggestedProfile("minimax-m4"), "dubias");
  assert.equal(suggestedProfile("grok-4.7"), "dubias");
  assert.equal(suggestedProfile("claude-fable-5.2"), "dubias");
  assert.equal(suggestedProfile("unlisted"), null);
});

test("only use a single reply directly following the exact probe", () => {
  const prompt = {
    role: "user",
    text: "a\r\nb",
    isPrompt: true,
  } as SessionMessage;
  const reply = { role: "assistant", text: "answer" } as SessionMessage;
  const thinking = {
    id: "step-1:thinking",
    role: "assistant",
    kind: "thinking",
    text: "reasoning",
  } as SessionMessage;
  const legacyThinking = {
    id: "step-1:thinking",
    role: "assistant",
    text: "reasoning",
  } as SessionMessage;
  const toolCall = {
    id: "step-1:tool:0",
    role: "assistant",
    kind: "tool",
    text: "",
    toolCall: { id: "c1", name: "read_file" },
  } as SessionMessage;
  assert.equal(probeReply([prompt, reply], "a\nb"), "answer");
  assert.equal(probeReply([prompt, thinking, reply], "a\nb"), "answer");
  assert.equal(probeReply([prompt, legacyThinking, reply], "a\nb"), "answer");
  assert.equal(probeReply([prompt, thinking, toolCall, reply], "a\nb"), null);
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

test("Dubias 83-model bank scores full, partial, sorted, and short samples", () => {
  const dubiasBank = JSON.parse(
    readFileSync(
      new URL("../src/model-check/vendor/dubias/bank.json", import.meta.url),
      "utf8",
    ),
  );
  const detector = decodeDetector(
    gunzipSync(
      readFileSync(
        new URL(
          "../src/model-check/vendor/dubias/shared_detector.bin.gz",
          import.meta.url,
        ),
      ),
    ),
  );
  assert.equal(dubiasBank.models.length, 83);
  assert.equal(supportsSharedDetector(dubiasBank, detector), true);
  assert.equal(generateDubiasChallenges(3).length, 3);

  const haikuSamples = [
    {
      text: "```json\n[47, 203, 12, 289, 156, 84, 231, 19, 312, 105, 248, 73, 167, 326, 41, 198, 82, 264, 137, 355, 29, 214, 91, 172, 303, 118, 256, 68, 185, 339, 34, 227, 142, 301, 77, 210, 163, 49, 274, 120, 8, 195, 337, 61, 235, 89, 152, 316, 26, 178, 98, 270, 145, 313, 55, 222, 176, 104, 281, 38, 244, 129, 352, 67, 189, 131, 298, 51, 269, 206, 86, 320, 16, 273, 139, 99, 347, 44, 217, 170, 304, 72, 328, 123, 57, 242, 191, 365, 79, 151, 224, 102, 288, 62, 241, 168, 113, 294, 35, 247, 154, 318, 21, 309, 96, 259, 140, 181, 76, 333, 27, 201, 134, 324, 54, 266, 111, 194, 353, 88, 264, 175, 60, 237, 122, 290, 69, 251, 159, 309, 37, 212, 197, 83, 327, 50, 229, 142, 268, 108, 295, 46, 222, 136, 351, 65, 278, 119, 292, 30, 244, 173, 101, 331, 42, 258, 127, 205, 87, 315, 23, 310, 148, 276, 64, 186, 335, 33, 219, 161, 298, 78, 250, 138, 314, 53, 225, 109, 274, 72, 344, 18, 262, 94, 322, 124, 199, 365, 39, 267, 151, 297, 85, 235, 170, 117, 289, 22, 204, 177, 63, 328, 40, 255, 143, 300, 69, 216, 134, 279, 98, 352, 45, 271, 158, 307, 11, 232, 186, 103, 337, 56, 245, 128, 293, 74, 182, 115, 355, 20, 266, 141, 310, 81, 258, 166, 321, 28, 201, 193, 75, 348, 52, 238, 165, 304, 36, 223]\n```",
      expected_count: 241,
    },
    {
      text: "```json\n[47, 289, 156, 312, 93, 201, 328, 64, 271, 18, 339, 102, 245, 167, 291, 52, 213, 344, 79, 126, 298, 41, 178, 315, 88, 267, 139, 223, 352, 73, 194, 119, 304, 31, 256, 142, 209, 76, 333, 165, 281, 98, 51, 229, 346, 137, 284, 69, 248, 175, 320, 112, 39, 261, 191, 353, 82, 216, 143, 307, 234, 57, 301, 168, 89, 250, 122, 277, 36, 199, 325, 147, 264, 109, 292, 60, 226, 151, 83, 318, 241, 173, 103, 335, 74, 217, 298, 129, 258, 44, 185, 321, 77, 266, 139, 212, 349, 96, 53, 280, 163, 231, 108, 67, 289, 154, 345, 91, 219, 132, 302, 37, 252, 178, 84, 315, 247, 170, 106, 290, 61, 227, 144, 269, 38, 200, 323, 87, 153, 268, 72, 214, 342, 118, 281, 46, 95, 229, 166, 304, 79, 262, 189, 63, 297, 130, 248, 175, 43, 220, 338, 99, 54, 282, 159, 236, 113, 326, 81, 194, 310, 69, 251, 137, 286, 56, 224, 162, 308, 89, 141, 265, 115, 345, 41, 201, 322, 76, 233, 148, 287, 102, 38, 270, 180, 97, 52, 218, 151, 319, 74, 257, 127, 303, 61, 207, 169, 330, 85, 242, 111, 276, 45, 260, 128, 293, 66, 185, 239, 104, 328, 77, 213, 354, 140, 269, 92, 229, 59, 178, 306, 83, 249, 33, 198, 312]\n```",
      expected_count: 218,
    },
    {
      text: "```json\n[47, 203, 89, 312, 156, 28, 341, 95, 267, 134, 19, 298, 73, 188, 251, 12, 167, 334, 44, 209, 121, 286, 55, 172, 9, 315, 238, 66, 148, 291, 103, 227, 76, 1, 194, 35, 257, 118, 352, 82, 201, 142, 268, 21, 87, 333, 176, 64, 245, 114, 38, 296, 159, 220, 7, 274, 50, 137, 308, 92, 180, 25, 261, 130, 43, 355, 211, 68, 169, 97, 16, 239, 110, 275, 58, 191, 77, 347, 13, 232, 99, 140, 270, 51, 184, 61, 305, 128, 222, 41, 162, 39, 287, 105, 198, 27, 256, 72, 144, 318, 84, 3, 217, 145, 278, 32, 247, 119, 337, 173, 208, 46, 263, 85, 101, 6, 330, 186, 53, 265, 124, 214, 67, 94, 237, 147, 22, 281, 74, 310, 132, 18, 289, 157, 36, 242, 90, 175, 29, 251, 108, 193, 63, 350, 116, 344, 44, 200, 125, 269, 86, 20, 245, 170, 62, 104, 296, 153, 234, 41, 11, 177, 300, 135, 219, 75, 30, 248, 122, 354, 91, 165, 215, 68, 55, 139, 283, 112, 189, 23, 336, 70, 252, 140, 8, 224, 182, 60, 195, 33, 276, 151, 311, 98, 17, 264, 129, 79, 206, 38, 163, 293, 115, 272, 51, 180, 24, 109, 349, 142, 52, 221, 88, 314]\n```",
      expected_count: 239,
    },
  ];
  const full = classify("dubias", haikuSamples, dubiasBank, detector);
  assert.equal(full.status, "match");
  if (full.status === "match") {
    assert.match(full.model, /haiku[- ]4\.5/i);
    assert.equal(full.partial, false);
    assert.ok((full.probability ?? 0) > 0.99);
  }

  const partial = classify("dubias", [haikuSamples[0]], dubiasBank, detector);
  assert.equal(partial.status, "match");
  if (partial.status === "match") {
    assert.match(partial.model, /haiku[- ]4\.5/i);
    assert.equal(partial.partial, true);
    assert.equal(partial.probability, null);
  }

  const sortedText = Array.from({ length: 300 }, (_, i) => i + 1).join(", ");
  assert.deepEqual(
    classify(
      "dubias",
      [{ text: sortedText, expected_count: 300 }],
      dubiasBank,
      detector,
    ),
    { status: "invalid", reason: "not_model" },
  );

  assert.equal(
    classify(
      "dubias",
      [{ text: "1, 2, 3", expected_count: 300 }],
      dubiasBank,
      detector,
    ).status,
    "invalid",
  );
});

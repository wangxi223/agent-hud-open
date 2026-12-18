import type { Profile } from "./evidence.ts";
import { preparePairs48 as prepareGPT, identifyCodex } from "./vendor/gpt.js";
import {
  preparePairs48 as prepareGemini,
  identifyPairs48,
} from "./vendor/gemini.js";
import { analyzeGlobalOutputs } from "./vendor/fingerprint-core.js";

export type Result =
  | { status: "invalid" | "unknown" | "error" }
  | { status: "match"; model: string };
export type Sample = { text: string; expected_count: number };

function unfence(text: string) {
  return text
    .trim()
    .replace(/^```(?:json|text)?\s*\n([\s\S]*?)\s*```$/i, "$1")
    .trim();
}

function sequences(samples: Sample[]) {
  if (samples.length !== 3) return null;
  const outputs: Sample[] = [];
  for (const sample of samples) {
    const text = unfence(sample.text)
      .replace(/^\[([\s\S]+)\]$/, "$1")
      .trim();
    if (!/^\d+(?:[\s,，]+\d+)*$/.test(text)) return null;
    const values = text.split(/[\s,，]+/).map(Number);
    if (
      values.length !== sample.expected_count ||
      values.some((n) => n < 1 || n > 355) ||
      new Set(values).size < 10
    )
      return null;
    outputs.push({
      text: values.join(", "),
      expected_count: sample.expected_count,
    });
  }
  return new Set(outputs.map((o) => o.text)).size === 3 ? outputs : null;
}

export function classify(
  profile: Profile,
  samples: Sample[],
  bank: unknown,
  extension?: unknown,
): Result {
  if (samples.some((s) => s.text.length > 16000)) return { status: "invalid" };
  if (profile === "numbers") {
    const responses = sequences(samples);
    if (!responses) return { status: "invalid" };
    const result = analyzeGlobalOutputs(responses, bank);
    return result.used_outputs === 3 &&
      result.decision === "accept" &&
      result.accepted_model
      ? { status: "match", model: result.accepted_model }
      : { status: "unknown" };
  }
  if (samples.length !== 1) return { status: "invalid" };
  const text = unfence(samples[0].text);
  const scored =
    profile === "gpt"
      ? identifyCodex(text, prepareGPT(bank), extension)
      : identifyPairs48(text, prepareGemini(bank));
  if (!scored.valid) return { status: "invalid" };
  return scored.label
    ? { status: "match", model: scored.label }
    : { status: "unknown" };
}

export async function score(profile: Profile, samples: Sample[]) {
  if (profile === "numbers")
    return classify(
      profile,
      samples,
      JSON.parse((await import("./vendor/modeltrace.json?raw")).default),
    );
  if (profile === "gemini")
    return classify(
      profile,
      samples,
      JSON.parse((await import("./vendor/gemini.json?raw")).default),
    );
  const [bank, extension] = await Promise.all([
    import("./vendor/gpt.json?raw"),
    import("./vendor/astra63.json?raw"),
  ]);
  return classify(
    profile,
    samples,
    JSON.parse(bank.default),
    JSON.parse(extension.default),
  );
}

import type { Profile } from "./evidence.ts";
import { preparePairs48 as prepareGPT, identifyCodex } from "./vendor/gpt.js";
import {
  preparePairs48 as prepareGemini,
  identifyPairs48,
} from "./vendor/gemini.js";
import { analyzeGlobalOutputs } from "./vendor/fingerprint-core.js";
import { parseNumbers as parseDubiasNumbers } from "./vendor/dubias/fingerprint-core.js";
import { decodeDetector } from "./vendor/dubias/detector-codec.ts";
import { initRerank } from "./vendor/dubias/rerank.ts";
import {
  analyzeSharedOutputs,
  type SharedDetector,
} from "./vendor/dubias/shared-detector.ts";
import type { Bank as DubiasBank } from "./vendor/dubias/types.ts";

export type Candidate = {
  model: string;
  probability: number | null;
  score: number;
};

export type Result =
  | { status: "invalid" | "unknown" | "error"; reason?: "not_model" }
  | {
      status: "match";
      model: string;
      partial?: boolean;
      probability?: number | null;
      top?: Candidate[];
    };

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

function prepareDubiasSamples(samples: Sample[]): Sample[] | null {
  if (samples.length < 1 || samples.length > 3) return null;
  const nonEmpty = samples.filter((s) => s.text.trim().length > 0);
  if (nonEmpty.length === 0) return null;
  const prepared: Sample[] = [];
  const normalized = new Set<string>();
  for (const sample of nonEmpty) {
    const text = unfence(sample.text)
      .replace(/^\[([\s\S]+)\]$/, "$1")
      .trim();
    const numbers = parseDubiasNumbers(text);
    const minimum = Math.max(80, Math.ceil(sample.expected_count * 0.55));
    if (numbers.length < minimum) {
      prepared.push({ text: "", expected_count: sample.expected_count });
      continue;
    }
    const kept =
      numbers.length > sample.expected_count
        ? numbers.slice(0, sample.expected_count)
        : numbers;
    const joined = kept.join(", ");
    if (normalized.has(joined)) return null;
    normalized.add(joined);
    prepared.push({ text: joined, expected_count: sample.expected_count });
  }
  return prepared;
}

export function classify(
  profile: Profile,
  samples: Sample[],
  bank: unknown,
  extension?: unknown,
): Result {
  if (samples.some((s) => s.text.length > 16000)) return { status: "invalid" };
  if (profile === "dubias") {
    const prepared = prepareDubiasSamples(samples);
    if (!prepared) return { status: "invalid" };
    const analysis = analyzeSharedOutputs(
      prepared,
      bank as DubiasBank,
      extension as SharedDetector,
      { allowPartial: true },
    );
    if (analysis.decision === "not_model")
      return { status: "invalid", reason: "not_model" };
    if (analysis.decision === "unscorable" || !analysis.prediction)
      return { status: "invalid" };
    return {
      status: "match",
      model: analysis.prediction_name || analysis.prediction,
      partial: analysis.decision === "partial",
      probability: analysis.probability,
      top: analysis.results.slice(0, 3).map((r) => ({
        model: r.display_name || r.model,
        probability: r.probability,
        score: r.score,
      })),
    };
  }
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

let dubiasAssets: Promise<{
  bank: DubiasBank;
  detector: SharedDetector;
}> | null = null;

async function loadDubias() {
  if (!dubiasAssets) {
    dubiasAssets = (async () => {
      const [bankRaw, gzModule] = await Promise.all([
        import("./vendor/dubias/bank.json?raw"),
        import("./vendor/dubias/shared_detector.bin.gz?url"),
        initRerank(),
      ]);
      const response = await fetch(gzModule.default);
      if (!response.ok || !response.body)
        throw new Error("Could not load bundled Dubias detector.");
      const decompressed = response.body.pipeThrough(
        new DecompressionStream("gzip"),
      );
      const bytes = new Uint8Array(
        await new Response(decompressed).arrayBuffer(),
      );
      return {
        bank: JSON.parse(bankRaw.default) as DubiasBank,
        detector: decodeDetector(bytes),
      };
    })().catch((error) => {
      dubiasAssets = null;
      throw error;
    });
  }
  return dubiasAssets;
}

export async function score(profile: Profile, samples: Sample[]) {
  if (profile === "dubias") {
    const { bank, detector } = await loadDubias();
    return classify(profile, samples, bank, detector);
  }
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

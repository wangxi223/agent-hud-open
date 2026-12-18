export function analyzeGlobalOutputs(
  outputs: { text: string; expected_count: number }[],
  bank: unknown,
): { decision: string; accepted_model: string | null; used_outputs: number };

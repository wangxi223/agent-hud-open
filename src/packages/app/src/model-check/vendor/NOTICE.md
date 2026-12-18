# Third-party notice

Agent HUD bundles offline scoring assets from three MIT-licensed projects.

- [TraceOne](https://github.com/wangchao0708/TraceOne) provides the GPT and
  Gemini classifiers, the 48-pair prompt, the reference banks and two public
  confirmation samples used by the tests. The JS modules omit the site's data
  loaders. See [LICENSE-TraceOne](LICENSE-TraceOne).
- [ModelTrace](https://github.com/xqy2006/ModelTrace) provides
  `challenge-browser.js`, `fingerprint-core.js` and the unified reference
  bank bundled as `modeltrace.json`. See [ModelTrace-LICENSE](ModelTrace-LICENSE).
- [Dubias](https://github.com/Ikaleio/dubias) (pinned commit `99c77bca4a9e07c9d17b9f3e44fd0c274e3356b7`,
  reference bank built `2026-12-17T10:18:43.421Z`, 83 models) provides the
  multi-family scorer (`vendor/dubias/shared-detector.ts`, `positional.ts`,
  `rerank.ts`, `rerank-wasm.js`, `detector-codec.ts`, `challenge-browser.js`,
  `fingerprint-core.js`), `bank.json` and the gzipped `shared_detector.bin.gz`
  reference detector. See [LICENSE-Dubias](dubias/LICENSE-Dubias).

## TraceOne upstream notice

TraceOne includes and adapts the ModelTrace feature extractor, reference bank,
and reference corpus from commit `3f0dd2f4b451ad424f3b165a108a468efe4d4d81`.

The seven-route release additionally incorporates ModelTrace's updated 16-model
reference corpus and bank from commit
`55a2e4a55170423b484d701e9a82ab62b268c811`. Both pinned snapshots remain
in this repository so the historical five-route result can still be audited.

- Source: https://github.com/xqy2006/ModelTrace
- Copyright: 2026 xqy2006
- License: MIT; see `ModelTrace-LICENSE`

ModelTrace is not merely a comparator: it is the direct intellectual and
implementation foundation of TraceOne. We gratefully recognize the originality,
clarity, reproducibility, and generosity of xqy2006's open-source contribution.

TraceOne's guard layer, one-response protocol, grouped evaluation, provenance
capture, and paired degradation test are separate additions. The inclusion of
ModelTrace data does not make the two projects' published metrics directly
comparable.

## 48-pair brand task

The 48-pair probe adapts brand categories from Table 2 of Tapan Parikh's
[How Language Models Learn Taste: Brand Preference in LLMs](https://arxiv.org/abs/2610.28272v1) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)).
TraceOne selects and reorders a subset of the categories, adds numeric ranges, and extends naming and recommendation with value and specialist tasks. TraceOne collected the Codex 48-pair references and responses and fitted the Codex scorer.

## Antigravity Gemini profile

The integrated profile uses the Gemini scorer, fitted model and archived public responses from TraceAGY v0.1.0, commit `d5de777dc017bb74a41ca6baf47b4da3095617c9`. TraceOne adapts the scorer for its shared frontend, local replay and platform selection. The numeric and brand prompt is shared with Codex. Copyright (c) 2026 TraceOne contributors. TraceAGY’s MIT copyright and permission notice are identical to the included root license. [TraceAGY source](https://github.com/wangchao0708/Trace_AGY/tree/d5de777dc017bb74a41ca6baf47b4da3095617c9) · [MIT license](../LICENSE) · [Gemini results](../docs/antigravity.en.md)

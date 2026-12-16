/**
 * Reproducible Mermaid backend benchmark: `pele` (zero-DOM) vs `mermaid` (official v12).
 *
 * Run from repo root:
 *   node --experimental-strip-types ./tooling/scripts/benchmark-mermaid.ts
 */

import { readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { pathToFileURL } from "node:url";

const repoRoot = resolve(import.meta.dirname, "../..");
const rootRequire = createRequire(join(repoRoot, "package.json"));
const mermaidPkgRequire = createRequire(
  join(repoRoot, "packages/mermaid/package.json"),
);

/** Recursively computes total directory size in bytes. */
const dirSizeBytes = (dir: string): number => {
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    total += entry.isDirectory()
      ? dirSizeBytes(fullPath)
      : statSync(fullPath).size;
  }
  return total;
};

const { Window } = await import(
  pathToFileURL(rootRequire.resolve("happy-dom")).href
);

// Minimal browser DOM shim required by official `mermaid`
const win = new Window();
Object.assign(globalThis, {
  window: win,
  document: win.document,
  DOMParser: win.DOMParser,
  XMLSerializer: win.XMLSerializer,
  HTMLElement: win.HTMLElement,
  SVGElement: win.SVGElement,
  Node: win.Node,
  CSSStyleSheet: win.CSSStyleSheet,
});

if (typeof win.SVGElement !== "undefined") {
  win.SVGElement.prototype.getBBox = () => ({
    x: 0,
    y: 0,
    width: 120,
    height: 40,
  });
  win.SVGElement.prototype.getComputedTextLength = () => 60;
}

const DIAGRAMS: Record<string, string> = {
  flowchart: `flowchart TD
    A[Start] --> B{Decision}
    B -->|Yes| C[Process 1]
    B -->|No| D[Process 2]
    C --> E[End]
    D --> E`,
  sequence: `sequenceDiagram
    Alice->>John: Hello John, how are you?
    John-->>Alice: Great!
    Alice-)John: See you later!`,
  class: `classDiagram
    class Animal {
      +int age
      +String gender
      +isMammal() bool
    }
    Animal <|-- Duck`,
  state: `stateDiagram-v2
    [*] --> Still
    Still --> Moving
    Moving --> Crash
    Crash --> [*]`,
  pie: `pie title Pets adopted by volunteers
    "Dogs" : 386
    "Cats" : 85
    "Rats" : 15`,
  gantt: `gantt
    title A Gantt Diagram
    dateFormat YYYY-MM-DD
    section Section
    A task :a1, 2026-01-01, 30d
    Another task :after a1, 20d`,
  mindmap: `mindmap
  root((mindmap))
    Origins
      Long history
    Research
      On effectiveness`,
  gitGraph: `gitGraph
    commit
    branch develop
    checkout develop
    commit
    checkout main
    merge develop`,
};

/** Benchmarks `pele` vs official `mermaid` import, cold render, and batch timings. */
async function runBenchmark() {
  const pelePkgDir = dirname(mermaidPkgRequire.resolve("pele/package.json"));
  const mermaidPkgDir = dirname(
    mermaidPkgRequire.resolve("mermaid/package.json"),
  );

  // 1. pele (zero-DOM)
  const peleImportStart = performance.now();
  const { render: renderPele } = await import(
    pathToFileURL(mermaidPkgRequire.resolve("pele")).href
  );
  const peleImportMs = performance.now() - peleImportStart;

  const peleColdStart = performance.now();
  const peleFirst = renderPele(DIAGRAMS.flowchart);
  const peleColdMs = performance.now() - peleColdStart;

  const peleResults: Record<string, string> = {};
  const peleBatchStart = performance.now();
  for (let round = 0; round < 3; round++) {
    for (const [name, code] of Object.entries(DIAGRAMS)) {
      try {
        const res = renderPele(code);
        peleResults[name] = res.svg.includes("<svg") ? "ok" : "empty";
      } catch (err) {
        peleResults[name] = `err: ${(err as Error).message}`;
      }
    }
  }
  const peleBatchMs = (performance.now() - peleBatchStart) / 3;

  // 2. official mermaid (requires DOM)
  const mmdImportStart = performance.now();
  const mermaid = (
    await import(pathToFileURL(mermaidPkgRequire.resolve("mermaid")).href)
  ).default;
  mermaid.initialize({ startOnLoad: false, suppressErrorRendering: true });
  const mmdImportMs = performance.now() - mmdImportStart;

  const mmdColdStart = performance.now();
  await mermaid.render("m_cold", DIAGRAMS.flowchart);
  const mmdColdMs = performance.now() - mmdColdStart;

  const mmdResults: Record<string, string> = {};
  const mmdBatchStart = performance.now();
  let idx = 0;
  for (let round = 0; round < 3; round++) {
    for (const [name, code] of Object.entries(DIAGRAMS)) {
      try {
        const res = await mermaid.render(`m_${idx++}`, code);
        mmdResults[name] = res.svg.includes("<svg") ? "ok" : "empty";
      } catch (err) {
        mmdResults[name] = `err: ${(err as Error).message}`;
      }
    }
  }
  const mmdBatchMs = (performance.now() - mmdBatchStart) / 3;

  console.log(
    JSON.stringify(
      {
        pele: {
          unpackedKB: Number((dirSizeBytes(pelePkgDir) / 1024).toFixed(1)),
          importMs: Number(peleImportMs.toFixed(2)),
          coldMs: Number(peleColdMs.toFixed(2)),
          avg8DiagramsMs: Number(peleBatchMs.toFixed(2)),
          firstSvgBytes: peleFirst.svg.length,
          results: peleResults,
        },
        mermaidOfficial: {
          unpackedKB: Number((dirSizeBytes(mermaidPkgDir) / 1024).toFixed(1)),
          importMs: Number(mmdImportMs.toFixed(2)),
          coldMs: Number(mmdColdMs.toFixed(2)),
          avg8DiagramsMs: Number(mmdBatchMs.toFixed(2)),
          results: mmdResults,
        },
      },
      null,
      2,
    ),
  );
}

runBenchmark().catch(console.error);

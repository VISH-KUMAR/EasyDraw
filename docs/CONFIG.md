# Config files explained — TypeScript & Vite

A line-by-line tour of the toolchain configuration in this repo. Read this
alongside the files themselves; it explains *why* each option is set, not
just what it does.

## The big picture — why THREE tsconfig files?

```
tsconfig.json          ← root: no real config, just "references" to the two below
tsconfig.app.json      ← everything in src/ (browser code: React + engine)
tsconfig.node.json     ← vite.config.ts only (Node-side tooling code)
```

Two different *environments* live in this repo:

- **`src/`** runs in the **browser** — needs DOM types, JSX, browser libs.
- **`vite.config.ts`** runs in **Node** when Vite boots — must not see DOM
  globals (and wouldn't typecheck if it tried to use them).

One `tsconfig.json` can't express both, so the standard Vite pattern splits
them. The root file's only job is to *reference* the two sub-configs:

```jsonc
// tsconfig.json
{ "files": [], "references": [{ "path": "./tsconfig.app.json" }, { "path": "./tsconfig.node.json" }] }
```

- `"files": []` — this config compiles *nothing itself*.
- `"references"` — TypeScript **project references**: `tsc -b` ("build mode")
  builds each referenced project separately, each with its own
  `include`/`compilerOptions`. This is why `npm run build` runs `tsc -b`
  and not just `tsc`.
- Bonus: editors (VS Code) use the references to pick the right rules per
  file automatically.

---

## `tsconfig.app.json` — the app code (line by line)

```jsonc
"target": "ES2022"
```
The JavaScript version TS *emits* semantics for / typechecks the standard
library against. ES2022 (class fields, `Array.at()`, top-level `await` in
modules…) — supported by every modern browser. Doesn't matter much here
because **`noEmit` is on** (Vite does the actual transpiling), but it still
controls which built-in APIs typecheck.

```jsonc
"useDefineForClassFields": true
```
Makes `class Foo { x = 1 }` compile to the *spec behavior*
(`Object.defineProperty`) rather than legacy constructor assignment. Matters
if we later write engine classes that get subclassed or proxied — keeps React
and spec semantics consistent.

```jsonc
"lib": ["ES2022", "DOM", "DOM.Iterable"]
```
Which built-in type declarations are visible:

- `ES2022` — `Map`, `Promise`, `Array.at`, etc.
- `DOM` — `document`, `CanvasRenderingContext2D`, `PointerEvent`,
  `Path2D`, `ResizeObserver` — the engine lives on these.
- `DOM.Iterable` — lets you `for…of`/`[...spread]` DOM collections
  (`document.querySelectorAll`, `FormData`, etc.).

```jsonc
"module": "ESNext"
```
Emit/parse code as native ES modules (`import`/`export`). Vite serves real
ESM in dev and bundles to ESM — never CommonJS.

```jsonc
"skipLibCheck": true
```
Skip typechecking inside `node_modules/@types/*` and library `.d.ts` files.
Huge speedup; also shields us from third-party type bugs we can't fix. We
still typecheck *our* code fully.

### Bundler-mode module resolution

```jsonc
"moduleResolution": "bundler"
```
How `import "./x"` resolves. `"bundler"` models what Vite/webpack actually
do (e.g. allow `package.json` `exports` fields, extensionless imports).
The older `"node"`/`"node16"` modes model Node's stricter rules and would
reject imports Vite handles fine.

```jsonc
"allowImportingTsExtensions": true
```
Lets you write `import x from "./x.ts"`. Harmless here because `noEmit` is
set (TS will never have to produce the odd output this enables). Included
from the Vite template; we mostly don't use `.ts` extensions in imports.

```jsonc
"isolatedModules": true
```
Every file is transpiled *one file at a time* by esbuild/Vite (no
whole-program info). This flag makes TS error on constructs that break
under single-file transpilation — e.g. re-exporting a `type` without
`export type`. It forces the `import type { ToolId }` style we already use.

```jsonc
"moduleDetection": "force"
```
Treat every `.ts` file as a module even if it has no imports/exports.
Prevents subtle bugs where a script-like file's top-level names become
globals. (Our `src/tools/index.ts` stub uses `export {}` for the same
reason — this flag makes it redundant but harmless.)

```jsonc
"noEmit": true
```
TS is used **only for typechecking**; Vite/esbuild does the transpile+emit.
Two tools, two jobs — faster and avoids double-compilation drift.

```jsonc
"jsx": "react-jsx"
```
The modern JSX transform: `<div/>` compiles to `jsx("div", …)` calls
imported automatically from `react/jsx-runtime`. This is why our files
don't need `import React from "react"` at the top.

### Strictness — the section that actually matters for us

```jsonc
"strict": true
```
Master switch enabling ~8 checks at once. The ones you'll feel daily:

- `strictNullChecks` — `string | null` can't be used where `string` is
  expected; `?.`/`!`/narrowing required.
- `noImplicitAny` — every parameter/variable needs an inferable or explicit
  type. No silent `any`.
- `strictBindCallApply`, `strictFunctionTypes`,
  `strictPropertyInitialization`, `useUnknownInCatchVariables`,
  `noImplicitThis` — assorted soundness rules.

```jsonc
"noUncheckedIndexedAccess": true   // ← beyond `strict`
```
Indexing returns `T | undefined`: `doc.shapes.get(id)` already returns
`Shape | undefined`, and now `doc.order[i]` gives `Id | undefined` too.
Slightly more verbose (`!` or guards needed) but catches real out-of-bounds
bugs — worth it since the engine indexes `Map`s and `order[]` constantly.

```jsonc
"noUnusedLocals": true, "noUnusedParameters": true
```
Dead code = compile error. Keeps the codebase clean in a learning project;
prefix intentionally-unused params with `_` to silence (e.g. `_e`).

```jsonc
"noFallthroughCasesInSwitch": true
```
`switch` on the `Shape` discriminated union must `break`/`return` per case —
no accidental fall-through. Pairs well with our `switch (shape.type)` plan.

```jsonc
"exactOptionalPropertyTypes": false
```
Left **off** deliberately. When on, `foo?: T` can't be assigned explicit
`undefined` — it complicates optional `style` fields on shapes for little
gain here.

```jsonc
"include": ["src"]
```
Only `src/` belongs to this project. `vite.config.ts` at root is handled by
`tsconfig.node.json` instead.

---

## `tsconfig.node.json` — tooling code

Nearly the same shape, with three key differences:

```jsonc
"lib": ["ES2023"]                    // no DOM — Node environment
"include": ["vite.config.ts"]        // only the config file itself
"moduleResolution": "bundler"        // same resolution as the app
```

No `jsx`, no `DOM` lib. If we add Node-side scripts later (e.g. a codegen
script), they'd go in this project's `include`.

---

## `vite.config.ts`

```ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({ plugins: [react()] });
```

- **`defineConfig`** — an identity function that exists purely for typing:
  gives you autocomplete + checking on the config object.
- **`@vitejs/plugin-react`** — wires React into Vite:
  - transforms JSX/TSX via esbuild (fast) in dev,
  - provides **Fast Refresh** (HMR that preserves React component state —
    edit a component and it hot-swaps without losing `useState`),
  - in production builds, swaps to Babel for full transforms.

Things Vite gives us with **zero config**:

- Dev server at `:5173` serving native ESM — each module fetched and
  transpiled on demand (instant startup regardless of app size).
- `import "./app.css"` and asset imports (`svg`, `png` → URLs).
- `vite build` → Rollup production bundle into `dist/` (the `227 kB` output
  you saw — mostly React).
- Path/env conventions: `import.meta.env.DEV`, `import.meta.env.PROD`
  (Vite's replacement for `process.env.NODE_ENV`).

Options we may add in later stages (documented now so they aren't a
surprise):

```ts
// test: { environment: "node" }        // Vitest — engine tests are pure Node
// resolve: { alias: { "@": "/src" } }  // if imports get deep
// build: { sourcemap: true }           // if we profile the prod bundle
```

---

## `package.json` scripts — how it all connects

| Script | Runs | Purpose |
|--------|------|---------|
| `dev` | `vite` | dev server, instant ESM, fast refresh |
| `build` | `tsc -b && vite build` | **typecheck both tsconfigs first**, then bundle — a type error fails the build |
| `typecheck` | `tsc -b` | same check without bundling |
| `test` | `vitest run` | unit tests (engine logic, Stage 3+) |
| `preview` | `vite preview` | serve the production `dist/` locally |

## Mental model to keep

> **Vite/esbuild = runs the code. TypeScript = checks the code.**
> They never both compile. `noEmit` everywhere; `tsc -b` is a gate,
> not a compiler. This is the standard modern setup — you'll see it in
> every Vite/Next-adjacent codebase.

# Slice 1: Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An empty MovieFinder app that the user can download and open, with every automatic check in place before the first feature.

**Architecture:** Electron main process and a React window that exchange typed messages. Actions on data live in `commands`. A test server in test builds calls the same actions. A module list in one file drives the dependency check, the coupling metrics and the architecture catalogue.

**Tech Stack:** Electron 45, React 19, TypeScript 6, electron-vite 6, React Aria Components, Zod 4, MCP SDK 1, Vitest 5, Playwright 1.66, ESLint 10 with SonarJS, dependency-cruiser 18, electron-builder 26, GitHub Actions.

**Spec:** [MVP design](../specs/2026-12-29-moviefinder-mvp-design.md), slice 1 of section 13

## Global Constraints

- Mac only, Apple silicon. The code must also start on Linux, so that Claude can test it in the cloud.
- TypeScript stays at 6.0.x, because typescript-eslint 8 accepts only versions below 6.1. All versions are pinned exactly in `package.json`.
- Cyclomatic complexity at most 10 and cognitive complexity at most 15 per function. No circular dependencies. No module depends on a less stable one.
- Modules depend only on what section 3 of the design allows.
- The window runs with `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`.
- The test server is absent from release builds.
- No key, personal data or real service response in the repository.
- Colours and texts come from the prototype. Theme Charcoal, font Roboto, both shipped with the app.
- The name of each acceptance test starts with the requirement it proves, for example `RUN-1:`.

## Review Focus

1. **The last window is closed with the red button.** The app exits, as with Cmd+Q, instead of staying in the Dock. Test in Task 3.
2. **The app is started again while its window is minimized.** The window is restored and focused. Test in Task 3.
3. **A page tries to open a link or navigate away.** Nothing loads in the window. Test in Task 3.
4. **A message with an unknown name or a wrong value reaches the main process.** It is refused with a readable error, and the app keeps running. Tests in Tasks 2 and 3.
5. **The window is made small (800 × 600).** The navigation stays reachable, with nothing cut off. Test in Task 3.

## Files

```
package.json, tsconfig.json, electron.vite.config.ts, eslint.config.js, vitest.config.ts,
playwright.config.ts, electron-builder.yml, .dependency-cruiser.cjs
src/domain/views.ts            the five views and their texts
src/domain/command.ts          result and app info types, shared with the window
src/commands/registry.ts       runs a named command after checking its input
src/commands/app-info.ts       first command
src/bridge/contract.ts         message names and types
src/bridge/preload.ts          exposes the bridge to the window
src/ui/index.html, main.tsx, App.tsx, Sidebar.tsx, EmptyView.tsx, view-actions.ts, theme.css
src/main/index.ts              starts and connects everything
src/main/window.ts             window and its security settings
src/main/smoke.ts              start check for release builds
src/test-server/server.ts      MCP server, test builds only
quality/modules.json           modules and what each may depend on
quality/metrics.ts             calculates and checks the metrics
quality/architecture.ts        checks the architecture documentation
tests/acceptance/*.spec.ts     Playwright tests
docs/architecture/             documentation and diagrams
.github/workflows/ci.yml, codeql.yml, release.yml, .github/dependabot.yml
```

Unit tests sit beside the code as `*.test.ts`.

---

### Task 1: Toolchain and the list of views

**Files:** Create the configuration files above except packaging, `src/domain/views.ts`, `src/domain/views.test.ts`, `.gitignore`

**Interfaces:**
- Produces: `type ViewId = 'browse' | 'watchlist' | 'watched' | 'blacklist' | 'preferences'`; `interface View { id: ViewId; label: string; heading: string; emptyTitle: string; emptyText: string }`; `VIEWS: readonly View[]`; `findView(id: string): View | undefined`

- [ ] **Step 1: Create the toolchain.** Scripts in `package.json`: `build`, `build:test`, `typecheck`, `lint`, `test` (Vitest), `test:acceptance` (Playwright). ESLint sets `complexity: ['error', 10]` and `sonarjs/cognitive-complexity: ['error', 15]`. TypeScript is `strict` with `noUncheckedIndexedAccess`.
- [ ] **Step 2: Write the failing test**

```ts
test('lists the views in the order of the prototype', () => {
  expect(VIEWS.map(v => v.label)).toEqual(['Browse', 'Watchlist', 'Watched', 'Blacklist', 'Preferences']);
  expect(findView('watchlist')?.heading).toBe('Your watchlist');
  expect(findView('watchlist')?.emptyTitle).toBe('Nothing here yet');
  expect(findView('nope')).toBeUndefined();
});
```

- [ ] **Step 3:** Run `npm test`. Expected: FAIL, `views` not found.
- [ ] **Step 4:** Implement `views.ts`. Headings are "Find something to watch", "Your watchlist", "What you have watched", "Your blacklist" and "Preferences". The empty texts for watchlist, watched and blacklist are the prototype's. Browse says "Movie data comes in the next version." and Preferences says "Your settings come in the next version."
- [ ] **Step 5:** Run `npm test && npm run typecheck && npm run lint`. Expected: PASS.
- [ ] **Step 6:** Commit "Set up the toolchain and the list of views".

### Task 2: Command registry

**Files:** Create `src/domain/command.ts` (types `Result` and `AppInfo`, because `bridge` may not use `commands`), `src/commands/registry.ts`, `src/commands/app-info.ts`, and a test for each

**Interfaces:**
- Produces: `interface Command<I, O> { name: string; description: string; input: ZodType<I>; run(input: I): Promise<O> }`; `createRegistry(commands): Registry` with `list(): { name; description; input }[]` and `invoke(name: string, input: unknown): Promise<Result>`; `type Result = { ok: true; value: unknown } | { ok: false; error: string }`; `appInfoCommand(info: AppInfo): Command<{}, AppInfo>` named `get_app_info`; `interface AppInfo { name: string; version: string }`

- [ ] **Step 1: Write the failing tests**

```ts
test('runs a known command', async () => {
  const r = createRegistry([appInfoCommand({ name: 'MovieFinder', version: '0.1.0' })]);
  expect(await r.invoke('get_app_info', {})).toEqual({ ok: true, value: { name: 'MovieFinder', version: '0.1.0' } });
});
test('refuses an unknown command', async () => {
  expect(await createRegistry([]).invoke('nope', {})).toEqual({ ok: false, error: 'Unknown command: nope' });
});
test('refuses wrong input without running the command', async () => {
  const run = vi.fn();
  const r = createRegistry([{ name: 'rate', description: '', input: z.object({ stars: z.number().max(5) }), run }]);
  expect((await r.invoke('rate', { stars: 9 })).ok).toBe(false);
  expect(run).not.toHaveBeenCalled();
});
test('turns a thrown error into a result', async () => {
  const r = createRegistry([{ name: 'x', description: '', input: z.object({}), run: async () => { throw new Error('disk full'); } }]);
  expect(await r.invoke('x', {})).toEqual({ ok: false, error: 'disk full' });
});
test('refuses two commands with the same name', () => {
  const c = appInfoCommand({ name: 'a', version: '1' });
  expect(() => createRegistry([c, c])).toThrow('Duplicate command: get_app_info');
});
```

- [ ] **Step 2:** Run `npm test`. Expected: FAIL, `registry` not found.
- [ ] **Step 3:** Implement the three files.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit "Add the command registry".

### Task 3: Window, bridge and navigation

**Files:** Create everything in `src/bridge`, `src/ui`, `src/main/index.ts`, `src/main/window.ts`, `tests/acceptance/launch.ts`, `tests/acceptance/shell.spec.ts`

**Interfaces:**
- Consumes: `VIEWS`, `createRegistry`, `appInfoCommand`
- Produces: `window.movieFinder: { invoke(name: string, input: unknown): Promise<Result>; onViewAction(fn: (a: ViewAction) => void): () => void; reportView(s: ViewState): void }`; `type ViewAction = { type: 'open_view'; view: ViewId }`; `interface ViewState { view: ViewId }`; `launchApp(opts?: { userData?: string; env?: Record<string, string> }): Promise<{ app: ElectronApplication; window: Page; userData: string }>`
- In test builds only, `MOVIEFINDER_USER_DATA` sets the data folder, so that tests do not share it

- [ ] **Step 1: Write the failing acceptance tests**

| Test | Steps and assertion |
|---|---|
| `RUN-4: the user can open each view` | Click each navigation button. Its heading is visible and the button has `aria-current="page"` |
| `RUN-4: the navigation works with the keyboard` | Tab to "Watchlist", press Enter. "Your watchlist" is visible |
| `RUN-4: a small window stays usable` | Size 800 × 600. All five buttons are in the viewport, and `document.documentElement.scrollWidth` is at most `800` |
| `RUN-6: the app uses Charcoal and Roboto` | The body background is `rgb(24, 24, 24)`, and `document.fonts.check('16px Roboto')` is true with the network off |
| `RUN-1: a second start brings the first window to the front` | Minimize, start again with the same data folder. The second process exits with 0, and the first window is not minimized |
| `RUN-1: closing the window ends the app` | Close the window. The process ends within 5 s |
| `Security: the window cannot leave the app` | `location.href = 'https://example.com'` and `window.open('https://example.com')`. The URL is unchanged and there is one window |
| `Security: the window has no access to Node` | `typeof require` and `typeof process` are both `'undefined'` |
| `Security: a bad message is refused` | `movieFinder.invoke('nope', {})` returns `{ ok: false, error: 'Unknown command: nope' }`, and navigation still works |

- [ ] **Step 2:** Run `npm run build:test && npm run test:acceptance`. Expected: FAIL, no app to start.
- [ ] **Step 3:** Implement. Pages load from `app://moviefinder/` with the policy `default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'none'`. Colours are the prototype's `t-char` values. The sidebar shows the version from `get_app_info` at the bottom.
- [ ] **Step 4:** Run the same command. Expected: PASS, 9 tests.
- [ ] **Step 5:** Commit "Add the window, bridge and navigation".

### Task 4: Test server

**Files:** Create `src/test-server/server.ts`, `tests/acceptance/test-server.spec.ts`. Modify `src/main/index.ts`, `electron.vite.config.ts`

**Interfaces:**
- Consumes: `Registry`, `ViewAction`, `ViewState`
- Produces: `startTestServer(deps: { registry: Registry; sendViewAction(a: ViewAction): void; currentView(): ViewState; token: string; port: number }): Promise<{ url: string; close(): Promise<void> }>`. Tools: every registry command, `open_view`, `get_view_state`
- Starts only when the build constant `__TEST_BUILD__` is true and `MOVIEFINDER_TEST_TOKEN` is set. `MOVIEFINDER_TEST_PORT` defaults to 0, meaning any free port. Prints `test-server <url>`

- [ ] **Step 1: Write the failing tests**

| Test | Assertion |
|---|---|
| `DEV-14: a direct call changes what the user sees` | An MCP client calls `open_view` with `watchlist`. Playwright sees "Your watchlist", and `get_view_state` returns `{ view: 'watchlist' }` |
| `DEV-14: a click is visible to a direct call` | Click "Watched". `get_view_state` returns `{ view: 'watched' }` |
| `DEV-14: commands are offered as tools` | The tool list contains `get_app_info` |
| `Security: the test server refuses strangers` | No token gives 401. A `Host` other than `127.0.0.1:<port>` gives 403. The server listens on `127.0.0.1` only |
| `Security: a release build has no test server` | After `npm run build`, no file in `out/` contains `test-server` or `MOVIEFINDER_USER_DATA` |

- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement with the MCP SDK's streamable HTTP transport.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit "Add the test server for test builds".

### Task 5: Quality gate

**Files:** Create `quality/modules.json`, `quality/metrics.ts`, `quality/metrics.test.ts`, `quality/fixtures/`, `.dependency-cruiser.cjs`. Modify `package.json`

**Interfaces:**
- Produces: `modules.json` as `{ "<module>": { "mayUse": string[], "purpose": string } }` with only the modules that exist in this slice; `measure(root: string): Promise<Metrics>`; `interface Metrics { modules: { name: string; afferent: number; efferent: number; instability: number }[]; functions: { file: string; name: string; cyclomatic: number; cognitive: number }[] }`; `findViolations(m: Metrics, edges: [string, string][]): string[]`; scripts `quality` (all checks) and `metrics:write` (writes `docs/architecture/metrics.md`)
- Instability is efferent ÷ (afferent + efferent) between modules, and 0 when both are 0

- [ ] **Step 1: Write the failing tests.** Each fixture is a small source folder.

| Fixture | Expected |
|---|---|
| `clean` | No violations |
| `cyclomatic-11` | One violation that names the function and `11 > 10` |
| `cognitive-16` | One violation that names the function and `16 > 15` |
| `circle` | One violation that names both modules |
| `unstable` | One violation: `a (0.33) depends on b (0.50)` |
| `forbidden` | One violation: `ui may not use commands` |

- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement. Complexity comes from running ESLint's own rules with a limit of 0, so the report and the gate cannot disagree. Module edges come from dependency-cruiser.
- [ ] **Step 4:** Run `npm test && npm run quality`. Expected: PASS for the fixtures and for the real code.
- [ ] **Step 5:** Commit "Reject code that misses the quality limits".

### Task 6: Checks on GitHub

**Files:** Create `.github/workflows/ci.yml`, `.github/workflows/codeql.yml`, `.github/dependabot.yml`

- [ ] **Step 1:** `ci.yml` runs on pull requests and on `main`, with read-only permissions and actions pinned to full commit ids. Job `checks` on Ubuntu: typecheck, lint, unit tests, `quality`, `npm audit --audit-level=high`. Job `acceptance` on `macos-latest`: test build and acceptance tests. On failure it uploads the Playwright report.
- [ ] **Step 2:** `codeql.yml` scans JavaScript/TypeScript and workflow files on pull requests, on `main` and weekly. `dependabot.yml` checks npm and GitHub Actions weekly, with minor and patch updates grouped.
- [ ] **Step 3:** Push and open the pull request. Expected: `checks`, `acceptance` and [CodeQL](https://codeql.github.com/) pass. The `acceptance` job is the ADR trial on a GitHub Mac.
- [ ] **Step 4: Prove that the gate rejects.** On a temporary branch, add a function with a cyclomatic complexity of 11 and open a draft pull request. Expected: `checks` fails and names the function. Close it and delete the branch.
- [ ] **Step 5:** Turn on secret scanning with push protection, [Dependabot](https://docs.github.com/en/code-security/tutorials/secure-your-dependencies/dependabot-quickstart) alerts, and a rule for `main` that requires `checks`, `acceptance` and CodeQL. If Claude's access does not allow this, give the owner the exact settings page and values.

### Task 7: Architecture documentation

**Files:** Create `quality/architecture.ts`, `quality/architecture.test.ts`, `docs/architecture/README.md`, `components.md`, `runtime.md`, `decisions.md`, `quality.md`, `security.md`, `performance.md`, `metrics.md` (generated), `diagrams/*.html` and `*.svg`

**Interfaces:**
- Consumes: `modules.json`, `measure`
- Produces: `checkArchitecture(root: string): Promise<string[]>`, added to `npm run quality`

- [ ] **Step 1: Write the failing tests** for `checkArchitecture`: it reports a module missing from the catalogue in `components.md`, a catalogue row without a module, a `metrics.md` that differs from a fresh calculation, and a diagram that a page links but that does not exist.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL. Implement, then expect PASS.
- [ ] **Step 3:** Draw three diagrams with Diagram Design in its `graphite` preset and system fonts, and export them as SVG: context (the user, MovieFinder, the three services, the Keychain), components (section 3 of the design), and runtime (a click and a direct call reaching the same action). Planned parts are drawn dashed and labelled "planned".
- [ ] **Step 4:** Write the pages. Below each diagram there is a catalogue of exactly its components.

| Page | Covers |
|---|---|
| `README.md` | ARCH-1, context diagram, links to the rest |
| `components.md` | ARCH-2, component diagram |
| `runtime.md` | ARCH-4, runtime diagram |
| `decisions.md` | ARCH-6: languages, libraries and services, with the discarded alternatives. Links to ADR 0001 |
| `quality.md` | ARCH-3 |
| `security.md`, `performance.md` | ARCH-7, ARCH-8 |
| `metrics.md` | ARCH-9 |

- [ ] **Step 5:** Run `npm run quality`. Expected: PASS. Look at each SVG at the size GitHub shows it: no overlap, no cut-off text.
- [ ] **Step 6:** Commit "Add the architecture documentation and its check".

### Task 8: Release

**Files:** Create `src/main/smoke.ts`, `electron-builder.yml`, `.github/workflows/release.yml`, `tests/release/check.mjs`, `docs/releasing.md`. Modify `src/main/index.ts`, `package.json`, `README.md`

**Interfaces:**
- Produces: the start option `--smoke-test`, which opens the window, prints `smoke-test ok <version>` when the first screen is drawn, and exits with 0, or exits with 1 after 20 s. Script `package:mac`

- [ ] **Step 1: Write the failing check.** `check.mjs <path to .app>` asserts: the smoke test prints the version from `package.json`; `codesign --verify --deep --strict` passes; `RunAsNode`, `EnableNodeOptionsEnvironmentVariable` and `EnableNodeCliInspectArguments` are disabled; the packaged code contains no `test-server`.
- [ ] **Step 2:** Configure electron-builder: arm64, `dmg` and `zip`, ad hoc signature, the fuses above. Add the smoke test.
- [ ] **Step 3:** `release.yml` runs on tags `v*`. It stops if the tag differs from `package.json` or the tagged commit is not on `main`. It runs all checks, packages, runs `check.mjs`, and publishes a GitHub release with both files and their SHA-256 values. A manual run does the same without publishing.
- [ ] **Step 4:** `docs/releasing.md` and the release notes explain how to allow the unsigned app at its first start on the current macOS.
- [ ] **Step 5:** Run the workflow manually from the pull request branch. Expected: PASS, with the `.dmg` and `.zip` as build results.
- [ ] **Step 6: Repeat the ADR trial on the owner's Mac.** Run `npm ci && npm run build:test && npm run test:acceptance` there. Record the result in ADR 0001 under "Still to confirm".
- [ ] **Step 7:** Commit "Add packaging and automatic releases".
- [ ] **Step 8:** After the pull request is merged, tag `v0.1.0`. Expected: the release page offers both files.

## Done when

- The owner has downloaded v0.1.0, opened it and clicked through the five views.
- All checks pass on the pull request, and the deliberate violation in Task 6 was rejected.
- The acceptance tests passed on Linux, on a GitHub Mac and on the owner's Mac.

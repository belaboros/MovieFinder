# Decisions

## Languages, libraries and frameworks

| Choice | Why | Discarded |
|---|---|---|
| Electron | Strongest tools for automated tests, and the prototype could be reused | Tauri, SwiftUI, Flutter ([ADR 0001](../adr/0001-ui-library.md)) |
| React | Mature accessible components | Svelte, Vue (ADR 0001) |
| TypeScript 6 | One language on both sides, with checked messages between them. Version 7 is not supported by typescript-eslint yet | JavaScript: no type checks. Rust or Swift: a second language |
| React Aria Components | Keyboard and screen reader support is built in, and clear roles help the tests | Own controls: easy to get wrong |
| Filtering in the window | The rules are pure functions in `domain`, and one pass over 11,000 titles takes a few milliseconds | Filtering in SQLite: every click would wait for the main process |
| A second copy of the user's data as `my-data.json` | A damaged database must not cost the lists and ratings. Google Drive will use the same format | Only the database: nothing to restore from until slice 4 |
| TanStack Virtual | Draws only the visible rows of a long list | Drawing all rows: slow with 11,000 titles |
| SQLite, built into Node | Saves safely after every page, and needs no extra library. Only `store` uses it, because Node still calls it a release candidate | better-sqlite3: must be compiled for each Electron version. JSON files: a crash can damage them |
| The Mac's `security` tool | Reads the Keychain items that the user made by hand, and works in an app without an Apple signature | Electron's own storage: tied to the signature, which an unsigned app does not keep |
| Zod | Checks outside data and gives the TypeScript type at the same time | Checks by hand: easy to forget |
| MCP SDK | Claude already speaks this protocol | WebMCP: still experimental (ADR 0001) |
| electron-vite | Builds the main process, bridge and window with one configuration | Separate Vite configurations: more to maintain |
| Vitest | Fast, and uses the same build tool | Jest: needs its own TypeScript setup |
| Playwright | Clicks through the real application | WebdriverIO: the fallback if Playwright drops Electron |
| ESLint with SonarJS | Measures cyclomatic and cognitive complexity | SonarQube: needs a server or an account |
| dependency-cruiser | Reads the dependencies between files | Madge: finds circles, but not our other rules |
| electron-builder | Makes the `.dmg` and `.zip` with an ad hoc signature | Electron Forge: also possible, more parts to configure |

## External services

The [requirements](../requirements.md#3-data-source-comparison) compare the data sources in detail.

| Choice | Why | Discarded |
|---|---|---|
| Streaming Availability API | Documents new, changed and removed titles per country | TMDB: no list of availability changes. Watchmode: changes only in paid plans |
| MDBList | IMDb, Tomatometer and Popcornmeter in one place | OMDb: no Popcornmeter. Rotten Tomatoes: partners only |
| Google Drive | Chosen by the owner. The user signs in inside the application | The folder of Google's Drive app: cannot confirm an upload |
| GitHub | Code, checks and releases in one place, free for public repositories | Not compared with others |

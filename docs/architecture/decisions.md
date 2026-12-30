# Decisions

## Languages, libraries and frameworks

| Choice | Why | Discarded |
|---|---|---|
| Electron | Strongest tools for automated tests, and the prototype could be reused | Tauri, SwiftUI, Flutter ([ADR 0001](../adr/0001-ui-library.md)) |
| React | Mature accessible components | Svelte, Vue (ADR 0001) |
| TypeScript 6 | One language on both sides, with checked messages between them. Version 7 is not supported by typescript-eslint yet | JavaScript: no type checks. Rust or Swift: a second language |
| React Aria Components | Keyboard and screen reader support is built in, and clear roles help the tests | Own controls: easy to get wrong |
| Filtering in the window | The rules are pure functions in `domain`, and one pass over 11,000 titles takes a few milliseconds | Filtering in SQLite: every click would wait for the main process |
| A second copy of the user's data as `my-data.json` | A damaged database must not cost the lists and ratings. The copy in [Google Drive](https://workspace.google.com/products/drive/) has the same format | Only the database: without Google Drive, nothing to restore from |
| TanStack Virtual | Draws only the visible rows of a long list | Drawing all rows: slow with 11,000 titles |
| Merging two copies per title, by the time of the change | Two Macs can both change something, for example without a connection, and nothing is lost | The newest file wins: loses the changes in the other one |
| Google's client libraries are not used | MovieFinder needs six kinds of requests, which the shared request code already retries and checks | googleapis: a very large library for this |
| SQLite, built into Node | Saves safely after every page, and needs no extra library. Only `store` uses it, because Node still calls it a release candidate | better-sqlite3: must be compiled for each Electron version. JSON files: a crash can damage them |
| The Mac's `security` tool | Reads the Keychain items that the user made by hand, and works in an app without an Apple signature | Electron's own storage: tied to the signature, which an unsigned app does not keep |
| Zod | Checks outside data and gives the TypeScript type at the same time | Checks by hand: easy to forget |
| MCP SDK | Claude already speaks this protocol | WebMCP: still experimental (ADR 0001) |
| electron-vite | Builds the main process, bridge and window with one configuration | Separate Vite configurations: more to maintain |
| Vitest | Fast, and uses the same build tool | Jest: needs its own TypeScript setup |
| Playwright | Clicks through the real application | WebdriverIO: the fallback if Playwright drops Electron |
| ESLint with SonarJS | Measures cyclomatic and cognitive complexity | [SonarQube](https://www.sonarsource.com/products/sonarqube/): needs a server or an account |
| dependency-cruiser | Reads the dependencies between files | Madge: finds circles, but not our other rules |
| electron-builder | Makes the `.dmg` and `.zip` with an ad hoc signature | Electron Forge: also possible, more parts to configure |

## External services

The [requirements](../requirements.md#3-data-source-comparison) compare the data sources in detail.

| Choice | Why | Discarded |
|---|---|---|
| [Streaming Availability API](https://developers.movieofthenight.com/) | Documents new, changed and removed titles per country | [TMDB](https://www.themoviedb.org/): no list of availability changes. [Watchmode](https://api.watchmode.com/): changes only in paid plans |
| [MDBList](https://mdblist.com/) | [IMDb](https://www.imdb.com/), Tomatometer and Popcornmeter in one place | [OMDb](https://omdbapi.com): no Popcornmeter. [Rotten Tomatoes](https://www.rottentomatoes.com/): partners only |
| Google Drive | Chosen by the owner. The user signs in with the browser, through a Google project of their own in "Personal" mode. That mode needs no review by Google, and the sign-in does not end after 7 days | The folder of Google's Drive app: cannot confirm an upload. A project in "Testing" mode: a new sign-in every week |
| Access to MovieFinder's own files only (`drive.file`) | The application cannot see anything else in the user's Drive | Access to all of Drive: not needed |
| GitHub | Code, checks and releases in one place, free for public repositories | Not compared with others |

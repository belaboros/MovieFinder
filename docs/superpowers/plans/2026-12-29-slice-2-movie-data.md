# Slice 2: Movie Data Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The user connects the two data services, chooses a country, downloads the real [Apple TV](https://tv.apple.com/) catalogue with its scores, and sees it as a plain list that can be refreshed.

**Architecture:** `sync` runs the download and the refresh. It knows only the interfaces in `domain/services.ts`, which `catalogue`, `scores`, `store` and `secrets` implement and `main` connects. New titles collect in a staging table and become visible in one step. The main process pushes progress to the window, which draws only the visible rows.

**Tech Stack:** As in slice 1, plus Node's built-in SQLite (24.24 in Electron 45.8.2) and `@tanstack/react-virtual` 3.15.5.

**Spec:** [MVP design](../specs/2026-12-29-moviefinder-mvp-design.md), slice 2 of section 13. Sections 4, 5, 7, 9 and 10 give the rules. The results in section 12 change the refresh: it asks for "new" and "removed" instead of "updated".

## What the user can do afterwards

| Included | Comes in slice 3 |
|---|---|
| Setup: connect services, choose the country, download | The setup steps for genres and scores |
| A plain list: title, year, movie or series, included or rent/buy, five scores | Posters, details, filters, sorting, search |
| "Refresh movie data" with progress | Watchlist, watched, blacklist and ratings |
| Service keys in Preferences | Changing the country later |

The question at start whether to refresh (DATA-7) comes with the other start and exit dialogs in slice 4, as the design says.

## Global Constraints

- The constraints of [slice 1](2026-12-29-slice-1-foundation.md#global-constraints) stay valid: Mac only but startable on Linux, exact versions, quality limits, window isolation, no test server in releases, prototype colours and texts, and requirement IDs in the names of acceptance tests.
- Module dependencies follow section 3 of the design: `catalogue`, `scores`, `store`, `secrets` and `sync` use only `domain`. `commands` uses `domain` and `sync`.
- Tests never call the real services and never touch the real Keychain. Test data is invented.
- Keys never appear in a log, an error message, a command line, or an answer to the window or the test server.
- Limits: 1,000 catalogue requests per month, 1,000 [MDBList](https://mdblist.com/) requests per day, at most 200 titles per MDBList request.
- Scores, styles and [Rotten Tomatoes](https://www.rottentomatoes.com/) links are deleted 7 days after they were fetched.
- "Data via MDBList", with a link, is visible wherever scores are visible.
- At most three retries with growing pauses. If more than 5% of the titles in a download or refresh cannot be read, it stops and the old data stays.
- A refresh looks back at most 31 days.

## Review Focus

1. **The app is closed or crashes in the middle of the first download.** It continues from the last saved page and does not ask for finished pages again. Test in Task 6.
2. **The monthly limit is reached halfway.** What has arrived stays usable, "Movie list incomplete" is shown, and the app does not keep asking. Test in Task 6.
3. **A pasted key has spaces or a line break around it, or is wrong.** Spaces are removed. A wrong key is refused by name, and a key that worked before is kept. Tests in Tasks 5 and 8.
4. **"Refresh" is clicked twice, or while the download still runs.** Only one job runs. Test in Task 6.
5. **The Mac was off for a week or longer.** Expired scores are gone at the next start, the titles stay, and the list says "Refresh to renew". Tests in Tasks 2 and 8.

## Files

```
src/domain/title.ts            title, scores, offer
src/domain/styles.ts           nine styles and their keywords
src/domain/services.ts         interfaces of catalogue, scores, store, secrets
src/domain/sync-status.ts      progress and state shown in the window
src/domain/request.ts          retries, given a fetch function
src/catalogue/client.ts, parse.ts
src/scores/client.ts, parse.ts
src/store/database.ts, schema.ts
src/secrets/keychain.ts
src/sync/engine.ts, download.ts, refresh.ts
src/commands/services.ts, movie-data.ts, pages.ts
src/main/connect.ts            creates the modules and connects them
src/bridge/contract.ts         one new message: sync status
src/ui/setup/*, TitleList.tsx, ServiceRows.tsx, RefreshPanel.tsx, use-sync.ts
tests/stand-in/server.ts       both services with invented data, for all levels of tests
tests/stand-in/security.mjs    stands in for the Mac's `security` tool
quality/modules.json, docs/architecture/*
```

---

### Task 1: Rules in `domain`

**Files:** Create the five files in `src/domain`, with tests

**Interfaces, produced:**

```ts
type SourceId = 'imdb' | 'tomatometer' | 'popcornmeter' | 'tmdb' | 'metacritic';
type StyleId = 'slow-burning' | 'dystopian' | 'mind-bending' | 'feel-good' | 'sitcom' | 'dark-humour' | 'true-story' | 'space' | 'spy';
interface Title { id: string; kind: 'movie' | 'series'; imdbId: string | null; tmdbId: number | null; name: string; year: number | null; overview: string; genres: string[]; poster: string | null; offer: 'included' | 'store' | 'gone' }
interface TitleScores { kind: Title['kind']; tmdbId: number; scores: Partial<Record<SourceId, number>>; styles: StyleId[]; rottenTomatoes: string | null }
interface TitleRow extends Title { scores: TitleScores['scores']; styles: StyleId[]; isNew: boolean }
interface Page<T> { items: T[]; skipped: number; next: string | null }   // next is the saved position
interface Catalogue { checkKey(): Promise<void>; countries(): Promise<{ code: string; name: string }[]>; titles(country, offer: 'included' | 'store', cursor): Promise<Page<Title>>; changes(country, type: 'new' | 'removed', from: Date, cursor): Promise<Page<Title>> }
interface ScoreService { checkKey(): Promise<void>; scores(kind, tmdbIds: number[]): Promise<TitleScores[]> }
interface Secrets { read(service: ServiceId): Promise<string | null>; save(service: ServiceId, key: string): Promise<void> }
type ServiceId = 'catalogue' | 'scores';
class ServiceError extends Error { service: ServiceId; reason: 'offline' | 'key' | 'limit' | 'busy' | 'cursor' | 'data' }
offerOf(types: string[]): Title['offer']
stylesFrom(keywords: string[]): StyleId[]
cleanKey(text: string): string            // throws when the key cannot be valid
requestJson(options: { service; url: URL; init?; fetch; wait(ms): Promise<void> }): Promise<unknown>
type SyncStatus = { state: 'empty' | 'running' | 'ready' | 'stopped'; job: 'download' | 'refresh' | null; step: 'included' | 'store' | 'scores' | 'changes' | null; read: number; lastRefresh: string | null; incomplete: boolean; scoresExpired: boolean; newTitles: number; error: { reason: ServiceError['reason']; service: ServiceId; text: string } | null }
```

- [ ] **Step 1: Write the failing tests**

| Test | Assertion |
|---|---|
| `offerOf` | `['subscription','buy']` and `['free']` give `included`. `['rent']` and `['buy']` give `store`. `['addon']` and `[]` give `gone` |
| `stylesFrom` | `['dystopia','kiss']` gives `['dystopian']`. `['dark-comedy']` gives `['dark-humour']`. `['spy','space-travel']` gives `['space','spy']`. Unknown keywords give `[]`. Upper case and spaces instead of dashes match too |
| `cleanKey` | `' abc12345\n'` gives `'abc12345'`. `''`, `'a b c d e f g'` and a key with a quote throw "This does not look like a key" |
| `requestJson` retries | Two answers of 503 and then 200: the result is returned, and `wait` was called with 1,000 and 3,000. Four times 503: `busy` after three retries |
| `requestJson` does not retry | 401 and 403 give `key`. 400 gives `cursor` when the address has a cursor, otherwise `data` |
| `requestJson` limits | 429 with `Retry-After` of up to 10 waits that long. Any other 429 gives `limit` |
| `requestJson` hides keys | The text of every error contains neither the address's query nor a header |

- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement. `cleanKey` accepts `^[A-Za-z0-9._~+/=-]{8,256}$` after trimming. Each request ends after 30 s. The first keyword lists use the words seen on 29 December, such as `dystopia`, `space-travel`, `space-program`, `dark-comedy`, `workplace-comedy`, `based-on-true-story` and `spy`, and common variants. Task 9 measures and improves them.
- [ ] **Step 4:** Run `npm test && npm run typecheck && npm run lint`. Expected: PASS.
- [ ] **Step 5:** Commit "Add the rules for titles, scores and requests".

### Task 2: Local database

**Files:** Create `src/store/schema.ts`, `src/store/database.ts` and tests

**Interfaces:**
- Consumes: `Title`, `TitleScores`, `TitleRow`
- Produces: `openStore(file: string, now: () => Date): Store`, where `Store` is an interface in `domain/services.ts`:

```ts
interface SyncState { country: string | null; job: 'download' | 'refresh' | null; step: string | null; cursor: string | null; jobStarted: string | null; lastRefresh: string | null; incomplete: boolean; read: number; skipped: number }
interface Store {
  state(): SyncState; saveState(change: Partial<SyncState>): void
  savePage(titles: Title[], change: Partial<SyncState>): void       // titles go to staging, in one transaction with the position
  publish(mode: 'add' | 'replace'): { added: number }               // staging becomes visible, in one transaction
  discardStaging(): void
  tmdbIds(kind: Title['kind'], from: 'staging' | 'titles'): number[]
  saveScores(scores: TitleScores[]): void
  removeExpiredScores(): number
  rows(): TitleRow[]
  countRequest(service: ServiceId): void; requestsThisMonth(service: ServiceId): number
  saveKeywordCounts(counts: Record<string, number>): void
  close(): void
}
```

- [ ] **Step 1: Write the failing tests**, each with a file in a temporary folder

| Test | Assertion |
|---|---|
| A page and its position are saved together | After `savePage`, reopen the file. The staged titles and `cursor` are both there. When one title breaks a rule of the table, neither is there |
| Staged titles stay hidden | `rows()` is empty before `publish` |
| `publish('add')` | Adds and updates titles, keeps others, returns how many are new, and marks only those as `isNew` |
| `publish('replace')` | Titles missing from staging get the offer `gone`. They are not deleted, because slice 3 attaches the user's entries to them |
| `rows()` | Leaves out titles that are `gone`. Sorts by name, ignoring case, with accents in their alphabetical place |
| Scores expire | With `now` 7 days and 1 minute later, `removeExpiredScores()` removes scores, styles and links. The titles stay |
| Requests per month | Counted per calendar month. The count is 0 in the next month |
| A damaged file | `openStore` renames it to `moviefinder-damaged-<time>.db` and starts with an empty one |
| A database from a newer version | `openStore` throws "This data was saved by a newer version of MovieFinder" and changes nothing |

- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement with `node:sqlite`, WAL mode, `STRICT` tables and `PRAGMA user_version = 1`. Only prepared statements with parameters.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit "Add the local database".

### Task 3: Catalogue client and the stand-in server

**Files:** Create `src/catalogue/client.ts`, `parse.ts`, tests, and `tests/stand-in/server.ts`

**Interfaces:**
- Consumes: `Catalogue`, `requestJson`
- Produces: `createCatalogue(options: { key(): Promise<string>; onRequest(): void; fetch; wait; baseUrl?: string }): Catalogue`. The default address is `https://api.movieofthenight.com/v4`
- Produces: `startStandIn(options?: { titles?: number }): Promise<{ catalogueUrl; scoresUrl; requests: { path: string; query: Record<string, string> }[]; fail(rule: { path: string; status: number; times: number; after?: number }): void; change(edit): void; close() }>`. It checks the keys, 20 titles or 25 changes per page, and has invented titles that include one with a missing name, one without a [TMDB](https://www.themoviedb.org/) id, one with only `addon`, and one both included and for sale

- [ ] **Step 1: Write the failing contract tests**

| Test | Assertion |
|---|---|
| Included titles | Query has `country=nl`, `catalogs=apple.subscription,apple.free`, `series_granularity=show`, `order_by=original_title`, and the key only in `X-API-Key` |
| Titles to rent or buy | `catalogs=apple.rent,apple.buy` |
| Next page | `next` of page one is sent as `cursor` for page two. The last page gives `null` |
| One bad title | It is left out, `skipped` is 1, and the other 19 are returned |
| Changes | `change_type` is `new` or `removed`, `item_type=show`, and `from` is in Unix seconds. The titles come from `shows`, with their current offer |
| A title that lost only its rent option | Its offer is still `store` |
| Countries | Only countries where `apple` is offered, sorted by name |
| Every attempt is counted | `onRequest` is called once per request sent, including retries |

- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement. Zod checks each title on its own. `imdbId` and `tmdbId` such as `movie/123` are split. A poster address is kept only when it uses `https`.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit "Read the catalogue from Streaming Availability".

### Task 4: Scores client

**Files:** Create `src/scores/client.ts`, `parse.ts` and tests. Extend the stand-in server

**Interfaces:**
- Consumes: `ScoreService`, `requestJson`, `stylesFrom`
- Produces: `createScores(options: { key; onRequest; onKeywords(counts: Record<string, number>): void; fetch; wait; baseUrl? }): ScoreService`. The default address is `https://api.mdblist.com`

- [ ] **Step 1: Write the failing contract tests**

| Test | Assertion |
|---|---|
| One batch | `POST /tmdb/movie` or `/tmdb/show` with integer `ids` and `append_to_response: ['keyword']`. 201 ids throw |
| Sources | `imdb`, `tomatoes`, `popcorn`, `tmdb` and `metacritic` fill the five scores from the field `score`, 0–100. `metacriticuser` and others are ignored |
| Missing score | `score` null and `value` null gives no entry, not 0 |
| Rotten Tomatoes link | Kept only when it leads to `https://www.rottentomatoes.com/`. A relative path is completed. Anything else gives `null` |
| Unknown title in the answer | It is ignored |
| A refused key | `ServiceError` with `key`. Its text does not contain the key, although the key is part of the address |

- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit "Read scores and keywords from MDBList".

### Task 5: Keys in the Keychain

**Files:** Create `src/secrets/keychain.ts`, tests, `tests/stand-in/security.mjs`, `tests/acceptance/keychain.spec.ts`

**Interfaces:**
- Consumes: `Secrets`, `cleanKey`
- Produces: `createKeychain(options?: { tool?: string; keychain?: string }): Secrets`. Item names are `MovieFinder-StreamingAvailability` and `MovieFinder-MDBList`

- [ ] **Step 1: Write the failing tests**

| Test | Assertion |
|---|---|
| Reading | An existing item is returned. No item gives `null`. A refusal by the user throws "macOS did not allow MovieFinder to read the key" |
| Saving over an item that the user created by hand | The existing item is changed, with its own account name. There is still one item |
| The key is never on a command line | The stand-in tool records its arguments. None contains the key |
| `Security: keys survive in a real Keychain` (Mac only) | Saves, reads and replaces a key in a temporary keychain file, which is deleted afterwards. The user's own Keychain is not opened |

- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement with `/usr/bin/security`. Saving uses its `-i` mode, which reads the command from the input.
- [ ] **Step 4:** Run the unit tests, and the last test on the owner's Mac. Expected: PASS.
- [ ] **Step 5:** Commit "Keep the service keys in the Keychain".

### Task 6: Download and refresh

**Files:** Create `src/sync/engine.ts`, `download.ts`, `refresh.ts` and tests

**Interfaces:**
- Consumes: `Catalogue`, `ScoreService`, `Store`, `SyncStatus`
- Produces: `createSync(options: { catalogue; scores; store; now; onStatus(s: SyncStatus): void; log(line: string): void }): { status(): SyncStatus; start(country: string): void; refresh(): void; resume(): void; idle(): Promise<void> }`

**Order of the first download:** included titles, their scores, publish, titles to rent or buy, their scores, publish. **Order of a refresh:** "new" changes, "removed" changes, all scores, publish.

- [ ] **Step 1: Write the failing tests** against the stand-in server, with a real database file

| Test | Assertion |
|---|---|
| First download | Included titles with scores are visible before the first rent or buy page is asked for. At the end all titles are there and `state` is `ready` |
| Stopped halfway | Stop after page 3, create everything again with the same file, `resume()`. Pages 1–3 are not asked for again, and the result equals that of an undisturbed download |
| A saved position is refused | The current step starts again once. A second refusal stops with `cursor` |
| Limit reached | `fail` with 429 after page 5: published titles stay, `incomplete` is true, the reason is `limit`, and no further request is sent. `resume()` in the next month continues |
| Refresh | Asks for changes since the start of the last download or refresh, minus one day. A new title appears with `isNew`, and `newTitles` is 1. A title without any Apple option disappears. A title that moved from rent to subscription becomes `included` |
| Changes during a download | A title added after the download began is found by the next refresh |
| Last refresh more than 31 days ago | `refresh()` does a full download with `publish('replace')`. The old list stays visible until it is complete |
| Network lost during a refresh | The list and `lastRefresh` are unchanged, and the reason is `offline` |
| Too many bad titles | 6 of 100 cannot be read: it stops with `data` and publishes nothing. 5 of 100 is accepted and written to the log |
| Two calls | `refresh()` twice, or during `start()`: one job runs |
| Wrong MDBList key during the first download | The titles are published without scores, and the reason is `key` with service `scores` |

- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement. The number of bad titles is judged once 100 titles were read, and at the end.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit "Download and refresh the movie data".

### Task 7: Commands and connections

**Files:** Create `src/commands/services.ts`, `movie-data.ts`, `pages.ts`, `src/main/connect.ts` and tests. Modify `src/main/index.ts`, `src/bridge/contract.ts`, `src/bridge/preload.ts`, `tests/acceptance/launch.ts`

**Interfaces, produced:**

| Command | Input | Answer |
|---|---|---|
| `check_services` | none | Per service `{ found: boolean; connected: boolean; error: string \| null }` |
| `save_key` | `{ service, key }` | The same for that service. A key is tested first and saved only when it works |
| `list_countries` | none | `{ code, name }[]` |
| `start_download` | `{ country }` of two small letters | The sync status |
| `refresh_movie_data` | none | The sync status |
| `get_sync_status` | none | The sync status |
| `list_titles` | none | `TitleRow[]` without overview |
| `open_page` | `{ page: 'mdblist' \| 'mdblist-key' \| 'streaming-availability-key' }` | Opens a fixed address in the normal browser |

- `MovieFinderBridge` gains `onSyncStatus(listener: (status: SyncStatus) => void): () => void`
- In test builds only: `MOVIEFINDER_CATALOGUE_URL`, `MOVIEFINDER_SCORES_URL` and `MOVIEFINDER_SECURITY_TOOL`. Without them a test build refuses to start its services, so that a test can never reach the real ones

- [ ] **Step 1: Write the failing tests**

| Test | Assertion |
|---|---|
| A wrong key keeps the old one | `save_key` with a refused key returns an error that names the service. The saved key is unchanged |
| No answer contains a key | Call every command after saving `SECRET-KEY-123`. No answer and no log line contains it |
| `open_page` | An unknown page is refused. Known pages open only the three fixed `https` addresses |
| The download continues at start | Start the app with an interrupted download. `get_sync_status` becomes `ready` without a click |
| Expired scores | They are removed at start and then once an hour |
| `Security: a release build cannot be pointed at other services` | No file in the release `out/` contains `MOVIEFINDER_CATALOGUE_URL`, `MOVIEFINDER_SCORES_URL` or `MOVIEFINDER_SECURITY_TOOL` |

- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement. The log is one file of at most 1 MB in the data folder.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit "Connect the movie data to the app".

### Task 8: Screens

**Files:** Create `src/ui/setup/Setup.tsx`, `ConnectStep.tsx`, `CountryStep.tsx`, `DownloadStep.tsx`, `src/ui/ServiceRows.tsx`, `TitleList.tsx`, `RefreshPanel.tsx`, `use-sync.ts`, `tests/acceptance/setup.spec.ts`, `movie-data.spec.ts`. Modify `App.tsx`, `Sidebar.tsx`, `theme.css`, `domain/views.ts`

- Setup has three steps in this slice: "Connect your services", "Country and services", "Download movie data". The country starts as "Choose your country", as in the prototype. Keys already in the Keychain show "Found in Keychain" and are tested without a click
- The sidebar gets the prototype's refresh panel: when the data was last refreshed, the button "Refresh movie data", and progress with "You can keep browsing."

- [ ] **Step 1: Write the failing acceptance tests**

| Test | Steps and assertion |
|---|---|
| `DATA-6: the first start leads to a downloaded list` | Paste both keys, choose the Netherlands, press "Download movie data". The list shows titles with year, kind, offer and scores |
| `PREF-1: the country is asked before the download` | "Download movie data" cannot be pressed until a country is chosen. No catalogue page was asked for before that |
| `P-25: a key from the Keychain is found` | With both items present, both rows say "Connected" without typing |
| `P-25: a wrong key is explained` | The row names the service and the reason. "Continue" stays off. The key field hides its text |
| `DATA-6: included titles come first` | While the rent and buy pages are held back, the list already shows the included titles and says "Movie list incomplete" |
| `DATA-9: titles to rent or buy are marked` | Such a title shows "Rent or buy", an included one "Included" |
| `DATA-8: a refresh shows new titles` | "2 new titles" appears, and "Show them" lists exactly those two. The list could be scrolled while the refresh was held back |
| `P-4: an old list is downloaded again` | With the last refresh 32 days ago, the app says that everything must be downloaded again and how many requests are left this month, and asks before it starts |
| `STORE-2: the list works without the network` | Stop the stand-in server and start again. The list appears. A refresh says there is no connection |
| `Scores older than 7 days are gone` | The titles stay, and the list says "Scores have expired. Refresh to renew" |
| `MDBList is credited` | "Data via MDBList" is visible with the list, and its link calls `open_page` |
| `RUN-3: a long list stays fluent` | With 11,000 invented titles, fewer than 100 rows are in the page, and the last title is reached with the End key |
| `RUN-4: setup works with the keyboard` | The whole setup without a mouse, at 800 × 600 with nothing cut off |

- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement. Missing scores show a dash. Progress shows how many titles have arrived, because the service does not say how many there are.
- [ ] **Step 4:** Run the tests. Expected: PASS on Linux and on the owner's Mac.
- [ ] **Step 5:** Commit "Add setup, the title list and refreshing".

### Task 9: Documentation, the real trial and version 0.2.0

**Files:** Modify `docs/architecture/*` with its diagrams, `docs/first-start.md`, `README.md`, `.github/dependabot.yml`, `package.json`, and the design's section 12

- [ ] **Step 1:** Update every architecture page and redraw the component, context and runtime diagrams with Diagram Design. Add how to get both keys to `docs/first-start.md`.
- [ ] **Step 2:** Let [Dependabot](https://docs.github.com/en/code-security/tutorials/secure-your-dependencies/dependabot-quickstart) leave `@types/node` at major version 24, which matches the Node version inside Electron.
- [ ] **Step 3: Real trial on the owner's Mac.** Build the release version there and let the owner do the setup in the window, or do it for them if they prefer. This uses about 600 of the 1,000 free catalogue requests of the month, so it happens **once**, in the app's normal data folder, and the owner keeps the result. Look at the log only, not at the keys.
- [ ] **Step 4:** Record in the design's section 12: number of titles, requests and minutes; the share of titles per score; how long poster addresses stay valid; the share of titles with at least one style, before and after improving the keyword lists from the saved counts. **Below half, the owner decides about the style filter before slice 3.**
- [ ] **Step 5:** Do a refresh at least a day later and record the number of changes. This does not hold up the release.
- [ ] **Step 6:** Fresh review of the whole branch, one pass of fixes, all checks on GitHub, and the owner's approval to merge.
- [ ] **Step 7:** Set version 0.2.0 before the merge. After it, push the tag `v0.2.0` from the owner's Mac, if the owner agrees again.

## Done when

- All acceptance tests pass on Linux, on the owner's Mac and on a GitHub Mac.
- The owner sees the real Dutch catalogue in the released app.
- The open questions in section 12 of the design are answered.

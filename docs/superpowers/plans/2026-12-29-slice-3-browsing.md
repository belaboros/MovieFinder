# Slice 3: Browsing and My Data Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The user works with MovieFinder daily on one Mac: filters and sorts the catalogue with posters, keeps a watchlist, watched titles, ratings and a blacklist, and sets preferences.

**Architecture:** The window holds the compact list and filters it itself with pure rules from `domain`, so no click waits for the main process. Every change to the user's own data goes through a command and is on disk before the window shows it. A new module `posters` downloads and keeps posters, and the window sees them as files of the app itself.

**Tech Stack:** As in slice 2. No new library.

**Spec:** [MVP design](../specs/2026-12-29-moviefinder-mvp-design.md), slice 3 of section 13. Sections 4 to 7 and 10 give the rules. The [accepted prototype](https://claude.ai/code/artifact/1c8efa82-afd8-4fd6-b38f-af43ff753057) gives the layout and the texts.

## What the user can do afterwards

| Included | Comes in slice 4 |
|---|---|
| Browse posters, with search, sorting and all filters of the prototype | Google sign-in, upload and restore |
| Details with description, scores and links to [IMDb](https://www.imdb.com/) and [Rotten Tomatoes](https://www.rottentomatoes.com/) | The questions at start (refresh) and at exit (upload) |
| Watchlist, watched, ratings 1 to 5 and blacklist, each with "Undo" | Protection against use on two computers |
| Preferences for genres, styles and scores, and "Match my preferences" | |
| Changing the home country | |

The data that the user downloaded with 0.2.0 stays. No new download is needed.

## Choices made in this plan

Approving the plan accepts these additions to the design and the prototype.

| Choice | Reason |
|---|---|
| **A second copy of my data on the Mac.** `my-data.json` is written next to the database after every change, and read when the database is damaged | Until slice 4 there is no copy in Drive, and this data cannot be downloaded again. Slice 4 uploads the same format |
| **The 21 genres of the service,** in alphabetical order, instead of the prototype's nine. "Science Fiction" is shown as "Sci-fi" | A genre such as Horror, with 1,133 titles, would otherwise have no filter |
| **The description of a title** in the details | It is already downloaded, and helps to choose |
| **Search ignores accents and capitals** | "Amelie" finds "Amélie" |
| **"Keep Netherlands"** after a stopped download for another country | Going back costs no requests, because the old list is still there |

## Global Constraints

- The constraints of [slice 1](2026-12-29-slice-1-foundation.md#global-constraints) and [slice 2](2026-12-29-slice-2-movie-data.md#global-constraints) stay valid.
- `posters` depends only on `domain`. `ui` keeps depending only on `domain` and `bridge`.
- Results of a filter, sort or search are drawn within 100 ms, and titles are visible within 3 s after the start. Both with 11,000 invented titles on a GitHub Mac, and the first one also during a refresh.
- A refresh, a full download or a change of country never changes or deletes an entry in my data (P-3, P-19).
- The window never gets an outside address. It names a title, and the main process finds the poster or the page.
- Posters come only from `https://cdn.movieofthenight.com`, with at most 2 MB each, 300 MB together and 6 downloads at a time.
- Conditions on missing scores are skipped (P-6). While scores are expired, conditions on styles are skipped too, and a notice says so.

## Review Focus

1. **Version 0.3.0 opens the database of 0.2.0.** The 11,075 titles stay, and nothing is downloaded. If the change of the tables fails halfway, the old file still opens. Test in Task 2.
2. **A title on the watchlist leaves [Apple TV](https://tv.apple.com/),** or the country changes. The entry stays, with "No longer on Apple TV". If the title comes back, it has its marks again. Tests in Tasks 2 and 7.
3. **"Undo" after several quick changes.** It takes back only the last change to that one title, and leaves other titles alone. Test in Task 6.
4. **The database is damaged.** Lists, ratings and preferences come back from the second copy. A damaged second copy does not stop the app, and is not overwritten. Tests in Task 2.
5. **Scrolling quickly through 11,000 titles.** Posters that have left the view are not downloaded, and old ones are removed from the disk in time. Tests in Tasks 4 and 5.

## Files

```
src/domain/genres.ts           the 21 genres and their labels
src/domain/entry.ts            my data per title, and the rules between the lists
src/domain/preferences.ts      preferences, their starting values and the match rule
src/domain/browse.ts           search, filters, sort order and combined score
src/domain/title-list.ts       what the window knows about a title
src/store/database.ts, schema.ts   tables for my data and preferences, change from version 1 to 2
src/store/second-copy.ts       reads and writes my-data.json
src/posters/posters.ts         downloads, keeps and removes posters
src/commands/my-data.ts        change_entry, restore_entry, get_preferences, save_preferences
src/commands/pages.ts          pages of a title
src/main/window.ts             serves posters to the window
src/bridge/contract.ts         filters and the open title become part of the view state
src/ui/browse/*                PosterGrid, Card, FilterBar, Chips, Details, Toast
src/ui/preferences/*           Taste, ScoreRows, Country
src/ui/setup/*                 steps "What you like" and "Scores you trust"
tests/acceptance/browse.spec.ts, my-data.spec.ts, preferences.spec.ts, speed.spec.ts
```

`src/ui/TitleList.tsx`, the plain table of slice 2, is removed.

---

### Task 1: Rules in `domain`

**Files:** Create `genres.ts`, `entry.ts`, `preferences.ts`, `browse.ts`, `title-list.ts` in `src/domain`, with tests

**Interfaces, produced:**

```ts
interface Entry { watched: boolean; rating: 1 | 2 | 3 | 4 | 5 | null; onWatchlist: boolean; onBlacklist: boolean }
type EntryChange = { mark: 'watched' | 'watchlist' | 'blacklist'; on: boolean } | { rating: 1 | 2 | 3 | 4 | 5 | null }
const NO_ENTRY: Entry
changeEntry(entry: Entry, change: EntryChange): Entry

interface Preferences { genres: string[]; styles: StyleId[]; scores: Record<SourceId, { on: boolean; min: number }>; combine: 'and' | 'or' }
const FIRST_PREFERENCES: Preferences
matches(title: ListedTitle, preferences: Preferences, scoresExpired: boolean): boolean

type ListedTitle = Omit<TitleRow, 'overview' | 'poster'> & { entry: Entry; hasPoster: boolean }
interface Filters { search: string; kind: Kind | null; from: number | null; to: number | null; genres: string[]; styles: StyleId[]; hideStore: boolean; hideWatched: boolean; hideBlacklisted: boolean; mine: boolean; onlyNew: boolean }
interface Order { by: 'score' | 'year' | 'title'; down: boolean }
const NO_FILTERS: Filters        // hideBlacklisted is true, everything else is off
combinedScore(scores: Scores, preferences: Preferences): number | null
interface Prepared { title: ListedTitle; score: number | null; searchText: string; place: number }   // place is the position by name
prepare(titles: ListedTitle[], preferences: Preferences): Prepared[]
browse(titles: Prepared[], options: { view: ViewId; filters: Filters; order: Order; preferences: Preferences; scoresExpired: boolean }): { shown: Prepared[]; total: number; hidden: number }
sizes(titles: ListedTitle[], hideBlacklisted: boolean): Record<ViewId, number | null>
```

- [ ] **Step 1: Write the failing tests**

| Test | Assertion |
|---|---|
| Lists exclude each other | Adding to the blacklist removes from the watchlist, and the other way round (P-21 to P-23) |
| Watched | Marking as watched removes from the watchlist. Taking the mark away also removes the rating |
| Rating | A rating also marks as watched and removes from the watchlist. `rating: null` keeps "watched" |
| Combined score | The average of the switched-on scores that exist, rounded. No such score gives `null`. With every score switched off, all five count, as in the prototype |
| Order | `null` scores and years come last in both directions. Equal values are ordered by name |
| Matching with AND and OR | One score below its minimum fails with AND and passes with OR when another is high enough. A missing or switched-off score is skipped. A title without any score passes |
| Matching genres and styles | One genre or one style is enough. Nothing chosen lets every title pass |
| Expired scores | A style filter and a chosen style no longer hide anything. With genres and styles chosen, the genres still count |
| Filters | Any chosen genre is enough, any chosen style is enough, and both groups apply together. A title without a year is hidden only when a year is chosen. "From" later than "to" is swapped |
| Search | `amelie` finds "Amélie", and spaces around the text are ignored |
| Views | Browse leaves out titles that are gone. The lists keep them. "Hide watched" does nothing in Watched and Blacklist, and "Hide blacklisted" only works in Browse |
| 11,000 titles | `browse` with every filter set takes under 50 ms on the build machine |

- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement. Starting minimums as in section 6 of the design. `browse` never compares texts while sorting. It uses `place`.
- [ ] **Step 4:** Run `npm test && npm run typecheck && npm run lint`. Expected: PASS.
- [ ] **Step 5:** Commit "Add the rules for browsing, my data and preferences".

### Task 2: My data in the store

**Files:** Modify `src/store/schema.ts`, `database.ts`, `src/domain/services.ts`. Create `src/store/second-copy.ts` and tests

**Interfaces:**
- Consumes: `Entry`, `Preferences`
- `Store` gains:

```ts
list(): ListedTitle[]                                  // replaces rows(). Includes titles that are gone when they have an entry with a mark
title(id: string): { overview: string; poster: string | null; imdbId: string | null; rottenTomatoes: string | null; name: string } | null
entry(id: string): Entry
saveEntry(id: string, entry: Entry): void              // with the time of the change. An unknown title throws
preferences(): Preferences
savePreferences(preferences: Preferences): void        // with the time of the change
```

- Produces: `createSecondCopy(file: string): { read(): MyData | null; write(data: MyData): void }`, with `MyData = { version: 1; country: string | null; preferences: Preferences; preferencesChanged: string | null; entries: (Entry & { id: string; changed: string })[] }`

- [ ] **Step 1: Write the failing tests**

| Test | Assertion |
|---|---|
| Database of 0.2.0 | A file made with the tables of version 1, copied into the test as text, opens with its titles, scores, state and request counts. Its version is then 2 |
| The change of tables fails | With an error in the middle, the file still has version 1 and all its data |
| Entries survive | After `publish('replace')` without a title, its entry is still there, and `list()` shows it as `gone`. When the title comes back, it has its entry again |
| An entry without marks | It stays in the table with its time, and is not shown for a title that is gone |
| Reading titles | `list()` has neither descriptions nor poster addresses |
| Second copy | After `saveEntry` or `savePreferences`, `my-data.json` has the change. It is written to a temporary file first and then renamed |
| Damaged database | The file is set aside. The new one has entries and preferences from the second copy. Marks reappear with the titles after the next download |
| Damaged second copy | It is set aside under another name, and the app starts |
| Second copy cannot be written | The change is still saved in the database, and the log says so |
| Preferences with an unknown genre, style or score | Unknown names are dropped, and missing scores get their starting values |

- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement. Tables `entries (title_id, watched, rating, on_watchlist, on_blacklist, changed)` and `preferences (id, value, changed)`, both `STRICT`. The change from version 1 to 2 is one transaction. The second copy is written at most once a second and when the app closes.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit "Keep my data and preferences".

### Task 3: Commands

**Files:** Create `src/commands/my-data.ts`. Modify `movie-data.ts`, `pages.ts`, `src/sync/engine.ts`, `src/main/connect.ts`, and tests

**Interfaces, produced:**

| Command | Input | Answer |
|---|---|---|
| `list_titles` | none | `ListedTitle[]` |
| `get_title` | `{ id }` | `{ overview }`. An unknown title is an error |
| `change_entry` | `{ id, change: EntryChange }` | `{ before: Entry; after: Entry }` |
| `restore_entry` | `{ id, entry }` | `{ before; after }`. For "Undo" |
| `get_preferences`, `save_preferences` | none, or the whole `Preferences` | `Preferences` |
| `open_title_page` | `{ id, site: 'imdb' \| 'rottentomatoes' }` | Opens the title's page, or the site's search page when there is no link |
| `start_download` | as before | With the country of the visible list, after a stopped download for another country: goes back without a request |

- [ ] **Step 1: Write the failing tests**

| Test | Assertion |
|---|---|
| Wrong input | A rating of 0, 6 or 2.5, an unknown mark, a minimum of 101 and an unknown style are refused, and nothing changes |
| Saved before the answer | After `change_entry` answers, a second connection to the file sees the change |
| Undo | `restore_entry` with `before` gives the earlier state |
| Pages | Addresses begin with `https://www.imdb.com/` or `https://www.rottentomatoes.com/`. A strange IMDb id or link in the database leads to the search page. The name is encoded |
| Going back to the old country | No request is sent, the saved position is dropped, and `lastRefresh` is as before |
| Changing the country | The old list stays until the new one is complete. `country` in the status names the visible list, and a new field `loadingCountry` names the other |

- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit "Add the commands for my data".

### Task 4: Posters

**Files:** Create `src/posters/posters.ts` and tests. Modify `src/main/window.ts`, `connect.ts`, `quality/modules.json`, `tests/stand-in/server.ts`

**Interfaces, produced:**

```ts
createPosters(options: { folder: string; addressOf(id: string): string | null; fetch; host?: string; limit?: number }): {
  get(id: string, signal: AbortSignal): Promise<{ file: string; type: string } | null>
}
```

The window asks for `app://moviefinder/posters/<title id>`. The content policy stays `img-src 'self'`.

- [ ] **Step 1: Write the failing tests**

| Test | Assertion |
|---|---|
| Download once | Two requests at the same moment and one later cause one download. After a restart there is none |
| Refused | Another host, `http`, a redirect to another host, more than 2 MB and a type other than JPEG, PNG, WebP or AVIF all give `null`, and nothing is kept |
| Not found, expired or offline | `null`. It is tried again after 10 minutes at the earliest, and the app does not wait for it |
| At most 6 at a time | With 50 requests, never more than 6 downloads run. A waiting request that is cancelled is never sent |
| Limit | Above 300 MB, the posters that were not used for the longest time are removed down to 270 MB |
| Strange ids | `../../moviefinder.db` and an encoded slash give 404. File names are made from a hash of the id |
| A new address for the same title | The kept poster stays in use |

- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement. Test builds may use another host through `MOVIEFINDER_POSTER_HOST`, which the release check looks for as well.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit "Download and keep the posters".

### Task 5: Browse screen

**Files:** Create `src/ui/browse/PosterGrid.tsx`, `Card.tsx`, `FilterBar.tsx`, `Chips.tsx`, `use-browse.ts`, `tests/acceptance/browse.spec.ts`, `speed.spec.ts`. Modify `src/bridge/contract.ts`, `view-actions.ts`, `Sidebar.tsx`, `src/test-server/server.ts`, `theme.css`. Remove `TitleList.tsx`

- `ViewState` becomes `{ view; filters: Filters; order: Order; open: string | null; shown: number }`. New view actions `set_filters`, `clear_filters`, `set_order` and `open_title` have tools with the same names in the test server (DEV-14)
- Only the rows of posters in view are drawn, and a few more. The number of columns follows the width
- A card shows the poster or a plain card with the title, combined score, year, kind, "Included" or "Rent or buy", "New" or "Blacklisted", and my rating
- The sidebar shows how many titles each list has

- [ ] **Step 1: Write the failing acceptance tests**

| Test | Assertion |
|---|---|
| `BROWSE-1: filters change the list at once` | Every filter of the prototype, one after the other, changes the count and the cards. "Clear filters" brings everything back |
| `BROWSE-2: movies or series, genre and style` | Two genres show titles with either. A genre and a style show titles with both |
| `BROWSE-3: sort by combined score` | Highest first at the start. "Lowest first" turns it round, and titles without a score stay last |
| `BROWSE-4: filter and sort by year` | The years on offer follow the data |
| `BROWSE-5: hide titles to rent or buy` | Only included titles stay. The setting has no effect on the data |
| `Search finds a title without its accents` | |
| `Nothing matches` | "No titles match" with a button that clears the filters |
| `DATA-8: new titles can be shown` | After a refresh, "2 new titles" and "Show them" filter the grid. The filters and the scroll position were kept until then |
| `Posters load from the Mac` | The second start shows the same posters without the network. A title without one shows its name |
| `Security: the window loads no outside picture` | The page has no address outside `app://moviefinder`, and a request to one is blocked |
| `RUN-3: fast with 11,000 titles` | From a click to the new cards within 100 ms for filter, sort order and search, also during a refresh. Titles visible within 3 s after the start. Fewer than 150 cards in the page |
| `RUN-3: quick scrolling skips posters` | Jumping to the end asks for fewer than 100 posters |
| `RUN-4: works with the keyboard and at 800 × 600` | Filters, cards and buttons can be reached with Tab and used. Nothing is cut off |
| `DEV-14: a direct call sets the filters` | `set_filters` changes what the user sees, and a click is visible in `get_view_state` |

- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement. Typing in the search field stays immediate, and the grid follows with `useDeferredValue`.
- [ ] **Step 4:** Run the tests. Expected: PASS on Linux. The speed limits count on Macs only.
- [ ] **Step 5:** Commit "Browse the catalogue with posters and filters".

### Task 6: Details, lists and ratings

**Files:** Create `src/ui/browse/Details.tsx`, `Toast.tsx`, `src/ui/use-entries.ts`, `tests/acceptance/my-data.spec.ts`

- [ ] **Step 1: Write the failing acceptance tests**

| Test | Assertion |
|---|---|
| `USER-1: mark as watched` | From a card and from the details. It appears in Watched after a restart |
| `USER-2: rate from 1 to 5` | The title also becomes watched. The same star again removes the rating and keeps "watched" |
| `USER-3: keep a watchlist` | Added in Browse, found in Watchlist, and removed when watched |
| `USER-4, P-21: blacklist movies and series` | It leaves Browse and the watchlist, and the count says "1 blacklisted hidden" |
| `USER-5: show blacklisted titles` | They appear with "Blacklisted" and a dimmed poster |
| `Every change can be undone` | For each of the four marks. After changing A and then B, "Undo" restores B only. "Undo" can be reached with the keyboard |
| `P-3: a title that left Apple TV stays in my lists` | After a refresh, it has "No longer on Apple TV" in the watchlist and is gone from Browse |
| `P-16: a crash loses nothing` | Mark a title, end the app by force, start it again: the mark is there |
| `DATA-4: links to IMDb and Rotten Tomatoes` | They open in the normal browser, never in the window |
| `Details show description, five scores and my rating` | A missing score says "None yet". Escape closes the panel, and the focus returns to the card |
| `MDBList is credited` | "Data via MDBList" is visible with the grid and in the details |

- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement. The message with "Undo" stays for 7 seconds, and longer while the mouse or the focus is on it.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit "Add lists, ratings and details".

### Task 7: Preferences and setup

**Files:** Create `src/ui/preferences/Taste.tsx`, `ScoreRows.tsx`, `Country.tsx`, `tests/acceptance/preferences.spec.ts`. Modify `Preferences.tsx`, `src/ui/setup/*`, `RefreshPanel.tsx`

- Setup becomes the prototype's five steps: services, country, "What you like", "Scores you trust", download. The same parts are used in Preferences
- After the first download, "Match my preferences" is on, as in the prototype

- [ ] **Step 1: Write the failing acceptance tests**

| Test | Assertion |
|---|---|
| `PREF-3 and PREF-4: choose genres and styles` | "Match my preferences" shows titles with at least one of them. The choice is there after a restart |
| `PREF-5: choose scores and minimums` | Switching a score off changes the combined score on the cards. Moving a minimum changes the number of matches |
| `PREF-6: AND or OR` | The number of matches changes, and the summary in Browse says "and" or "or" |
| `P-14: all five scores are on at the start` | With the starting minimums of the design |
| `Setup asks for taste and scores` | The five steps in order, with "Back" keeping what was chosen |
| `PREF-1: change the country` | A question first says how many requests it needs and how many are left. The old titles stay, with a line that says for which country they are. My lists are unchanged afterwards (P-19) |
| `Going back to the old country` | After a stopped download, "Keep Netherlands" returns without a request |
| `Expired scores` | The style chips are switched off, and a notice says "Scores and styles have expired. Refresh to renew" |
| `RUN-4: preferences work with the keyboard` | Including the sliders |

- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement. A slider saves when it is let go.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit "Add preferences and changing the country".

### Task 8: Documentation, trial and version 0.3.0

**Files:** Modify `docs/architecture/*` with its diagrams, `README.md`, `package.json`, the design's sections 4, 5 and 12

- [ ] **Step 1:** Update every architecture page, and redraw the component and runtime diagrams with Diagram Design, with `posters` and the second copy.
- [ ] **Step 2:** All acceptance tests on the owner's Mac, in a temporary clone.
- [ ] **Step 3: Trial on the owner's Mac.** First copy the data folder to a safe place on that Mac. Then open 0.3.0 with the data from 0.2.0. **No full download.** Check that the titles are all there, that posters appear and how much space they take.
- [ ] **Step 4:** Refresh once, at least a day after the first download, with about 66 catalogue requests at most. Record the number of changes, and the share of titles with a style after the word lists were widened.
- [ ] **Step 5:** Fresh review of the whole branch, one pass of fixes, and all checks on GitHub.
- [ ] **Step 6:** Set version 0.3.0. Ask the owner about merging and about the release.

## Done when

- All acceptance tests pass on Linux, on the owner's Mac and on a GitHub Mac, and the speed limits are met on the Macs.
- The user's own data survives a restart, a crash, a refresh and a damaged database.
- The user opens 0.3.0 and finds the catalogue of 0.2.0 without a new download.

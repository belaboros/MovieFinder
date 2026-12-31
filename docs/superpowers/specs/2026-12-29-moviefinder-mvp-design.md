# MovieFinder MVP design

- **Status:** Approved by the owner on 29 December 2026.
- **Date:** 29 December 2026
- **Builds on:** [requirements](../../requirements.md), [ADR 0001](../../adr/0001-ui-library.md) and the [accepted prototype](https://claude.ai/code/artifact/1c8efa82-afd8-4fd6-b38f-af43ff753057)

IDs such as DATA-6 and P-17 refer to the requirements. Approving this design also accepts the proposals (P-…) that it uses, with the changes listed in section 15.

## 1. Intent

The user wants to find the next movie or series to watch without searching through each service. MovieFinder keeps the [Apple TV](https://tv.apple.com/) catalogue for the user's country, five scores per title and the user's own lists on the Mac, so that filtering feels instant. [Google Drive](https://workspace.google.com/products/drive/) keeps a lasting copy.

**Goals**

- Everything in the MVP scope of the requirements works on one Mac, with the behaviour of the prototype.
- Claude can test, check and release the application without manual steps.

**Not in the MVP:** other streaming services, Windows, Apple signing, automatic updates, [Trakt](https://app.trakt.tv/) and [Letterboxd](https://letterboxd.com/) scores, prices, and Apple TV Channels (separate paid subscriptions inside Apple TV).

**What would make it a failure**

- A refresh, crash or second computer loses the user's own ratings or lists.
- Browsing waits for the network.
- A key or personal data ends up in the public repository.

## 2. Approaches considered

### Google Drive connection

| Approach | For | Against |
|---|---|---|
| **A. Sign in to Google in the app** (chosen by the owner on 29 December 2026) | Matches the prototype. The app knows when an upload has arrived. Works on any Mac after sign-in | The user creates a private Google project once |
| B. Write into the folder of Google's Drive app | No Google project | Google's Drive app must be installed and running. The app cannot confirm that an upload arrived |

Approach A uses Google's **Personal** mode, meant for apps that only their creator uses. This fits, because each user creates their own Google project. Google says such apps [need no verification and are exempt from the 7-day sign-in limit](https://support.google.com/cloud/answer/15549945?hl=en). The app asks only for the `drive.file` permission, so it can see only the files it created.

### Where filtering happens

| Approach | For | Against |
|---|---|---|
| **A. SQLite on disk, with a compact list in the window's memory** (chosen) | The ADR trial filtered 11,000 titles in about 1 ms this way. Changes are still saved safely | Two forms of the same data |
| B. Ask SQLite for every filter change | One form of the data | Every click crosses between processes |
| C. JSON files only | Simplest | A crash during saving can damage the file |

### Order of work

One long-lived branch for the whole MVP would delay feedback. The work is instead split into the five slices in section 13. Each has its own plan and pull request, and ends in something the user can open.

## 3. Parts of the application

```
 Window (React)                    Main process (Node)
 ┌────────────────────┐  bridge  ┌─────────────────────────────────┐
 │ ui                 │◄────────►│ commands ──► sync               │
 │  screens           │          │                                 │
 │  view actions      │          │ catalogue ──► Streaming Avail.  │
 │  compact title list│          │ scores ─────► MDBList           │
 └────────────────────┘          │ store ──────► SQLite file       │
                                 │ drive ──────► Google Drive      │
   domain: pure rules,           │ secrets ────► macOS Keychain    │
   used on both sides            │                                 │
                                 │ main: starts and connects these │
                                 └─────────────────────────────────┘
```

| Module | One responsibility | May depend on |
|---|---|---|
| `domain` | Title types, filtering, sorting, combined score, preference matching, list and merge rules, and the interfaces of the services below. No input or output | nothing |
| `catalogue` | Talks to the [Streaming Availability API](https://developers.movieofthenight.com/) and turns its answers into titles | `domain` |
| `scores` | Talks to [MDBList](https://mdblist.com/) and turns its answers into scores and styles | `domain` |
| `store` | Reads and writes the local SQLite database | `domain` |
| `drive` | Google sign-in, files in Drive and the in-use marker | `domain` |
| `backup` | Synchronizes, merges and replaces the copies. Added with slice 4 | `domain` |
| `secrets` | Reads and writes Keychain items | `domain` |
| `sync` | Runs the first download and refreshes, with progress and resume | `domain` |
| `commands` | One function per action on data. Checks every input | `domain`, `sync`, `backup` |
| `bridge` | The typed messages between the window and the main process | `domain` |
| `ui` | The React screens and one function per action on the view, such as setting a filter | `domain`, `bridge` |
| `test-server` | MCP server in test builds only. Calls `commands`, and passes view actions to `ui` through the bridge | `commands`, `bridge` |
| `main` | Creates the modules and connects them. Also the window, single instance, start and exit | all except `ui` |

`sync` and `commands` receive the services as arguments and know only their interfaces. Tests can therefore replace any service. It also means that stable modules never depend on less stable ones, which the quality check requires. CI enforces the last column.

**Technology:** Electron, React and TypeScript (ADR 0001), React Aria for accessible controls, TanStack Virtual to draw only visible rows, Node's built-in SQLite, Zod to check outside data, Vitest and Playwright for tests, and electron-builder for packaging. Node's SQLite is still a ["release candidate"](https://nodejs.org/api/sqlite.html). It avoids a separately compiled library, and only `store` touches it, so it can be replaced.

## 4. Data on the Mac

The database lives in the application's own folder under `~/Library/Application Support`.

| Data | Content |
|---|---|
| Titles | Source id, [IMDb](https://www.imdb.com/) and [TMDB](https://www.themoviedb.org/) ids, movie or series, name, year, overview, genres, poster addresses, included or rent/buy, still available or not, first seen |
| Scores | One row per title and source, 0–100, with the time it was fetched |
| Styles | Styles per title, worked out from MDBList keywords |
| My entries | Per title: watched, rating 1–5, on watchlist, on blacklist, time of last change |
| Preferences | Country, genres, styles, selected scores with minimums, AND or OR |
| Sync state | Last refresh, saved position in a download, requests used this month, which versions of the files in Drive this Mac has seen, and what it sent last |

- Every change is saved at once (P-16).
- *Added with slice 3:* entries and preferences also have a second copy, `my-data.json`, next to the database. It is written within a second of a change, and read when the database is damaged. The copy in Drive has the same format.
- A title in "my entries" is never deleted. If it leaves Apple TV, it stays in the lists with the label "No longer on Apple TV" and disappears from Browse (P-3).
- Removing a mark keeps an empty entry with its time, so that an older copy from Drive cannot bring the mark back.

## 5. Movie data

### Sources

- **Catalogue:** Streaming Availability API, limited to `apple.subscription`, `apple.free`, `apple.rent` and `apple.buy`, without season and episode details. Subscription and free titles count as "Included". A title that is included and also for sale counts as "Included".
- **Scores and keywords:** MDBList, up to 200 titles per request.

### First download

1. If a catalogue for the same country was restored from Drive and is at most 31 days old, only a refresh is needed (section 8).
2. Otherwise download the titles that are included, then the titles to rent or buy. This is about 540 requests in the Dutch example.
3. Download the scores and keywords, about 55 requests.

The first time, included titles appear as soon as they and their scores are there, and the rest follows. Progress is saved after every page. After a crash, a lost connection or an exit, the download continues from there. The next refresh starts from the moment the download began, so changes made meanwhile are not missed. A download that was paused for more than 31 days starts again.

When a catalogue already exists, the new one replaces it only when it is complete.

### Refresh

1. Ask for the titles that are new and the titles that were removed since the last successful refresh, with one day of overlap. *Changed after the check in section 12: the source's "updated" list is far too long.*
2. Save changed titles, and mark titles with no Apple option left as no longer available (P-2).
3. Renew all scores.

The user can keep browsing. The new data appears when the refresh is complete, with a message such as "2 new titles" and a button to show them. If the last refresh is more than 31 days old, the app explains that everything must be downloaded again (P-4).

### Changing the country

The app offers to download the catalogue for the new country and warns that this may use more than half of the month's free requests. Until it finishes, the old country's titles stay visible and labelled. My entries are kept (P-19).

### Limits of the free plans

- The app counts its catalogue requests per month. Before a full download that would not fit, it says so. If the limit is reached during the first download, the user can browse what has arrived, sees "Movie list incomplete", and the app continues next month. Included titles come first, so only titles to rent or buy would be missing in most countries.
- MDBList allows [local caching for up to 7 days](https://docs.mdblist.com/docs/api_usage). Older scores and styles are deleted. Titles stay visible, and their scores show "Refresh to renew". Conditions on missing scores or styles are skipped until then, and a notice says so. The start dialog says when this has happened or happens that day.
- MDBList also requires the text "Data via MDBList" with a link wherever ratings appear.

### Styles

The nine styles of the prototype are kept in one file that lists the matching keywords for each style. The real-data check in section 12 shows whether this works. If fewer than half of the titles get at least one style, the owner decides what to do before the filter is built. *Decided 29 December 2026: only 24% did, and the owner keeps the filter, with wider word lists.*

### Posters

The prototype used drawn pictures. The real app shows the source's posters, downloads them when they come into view, and keeps up to 300 MB on disk. A title without a poster, or an offline app, shows a plain card with the title.

## 6. Rules carried over from the prototype

| Topic | Rule |
|---|---|
| Combined score | Average of the selected scores that exist, rounded, 0–100 (P-7). Titles without a score come last in both directions |
| Matching preferences | At least one chosen genre or style, and the score minimums joined by AND or OR. A missing score is skipped (P-6) |
| Starting scores | All five on, as in the prototype. No genre or style is chosen at the start |
| Starting minimums | IMDb 7.0, Tomatometer 75%, Popcornmeter 70%, TMDB 7.0, [Metacritic](https://www.metacritic.com/) 60, as in the prototype |
| Filters | Within genres or within styles, any match counts. Genre and style filters both apply when both are set |
| Year | Both a filter (from–to) and a sort order. The range follows the data |
| Rent or buy | Shown by default and marked. "Hide rent or buy" hides them (P-24) |
| Rating | Rating a title also marks it as watched. Choosing the same star again removes the rating |
| Watched | Marking as watched removes the title from the watchlist |
| Blacklist | Covers movies and series, hidden by default. Adding to it removes the title from the watchlist, and the other way round (P-21 to P-23) |
| Undo | Every change to my entries can be undone from the message that confirms it |

## 7. Screens

The screens, texts and Charcoal theme with Roboto follow the prototype. The theme switcher, "Jump to" bar and "Sample data" labels are left out. Roboto is shipped with the app.

**One change to the first setup step.** The prototype had no place for the access keys. Step 1 becomes "Connect your services" and shows three rows:

| Row | What the user does |
|---|---|
| Google Drive, optional | Enters the Google client ID and secret once, then signs in with the browser |
| Streaming Availability | Pastes the key, or sees "Found in Keychain" |
| MDBList | Pastes the key, or sees "Found in Keychain" |

Each row is tested immediately and shows "Connected" or a clear reason. The same rows appear in Preferences. A short guide explains where to get each key.

The country list comes from the catalogue service and shows only countries where it covers Apple TV.

## 8. Google Drive

The app creates a visible folder `MovieFinder` (P-9) with three files:

| File | Content |
|---|---|
| `my-data.json` | My entries and preferences |
| `catalogue.json.gz` | Titles of the current country, **without scores and styles** |
| `in-use.json` | Which computer is using the app, renewed every minute. A Mac recognizes itself by its hardware ID, because its network name can change every day. The ID itself is not uploaded |

Scores and styles both come from MDBList, which allows only local caching for 7 days, so they are left out. After a restore they are downloaded again, in about 55 requests.

**Restore on a new Mac.** Right after the Google sign-in in setup step 1, the app looks for these files. If it finds them, it restores my entries, preferences and catalogue, and the user continues in the library as soon as both service keys work. Only the scores are downloaded. The user does not enter preferences again, so new default values can never replace the saved ones.

*The next three paragraphs changed on 30 December 2026, after the owner described three journeys.*

**Start (UJ-1).** The window shows the local list at once. In the background, the app asks Drive whether its files changed since the last synchronization, reads only what did, and updates the window. It then uploads what an earlier exit could not. The same happens after a takeover and when the connection returns.

**Merging.** Whether to synchronize is decided by comparing versions. What wins is decided per title: the newest change (P-12). Preferences are one unit, the country is another, and the newest wins. So nothing is lost when two computers both have changes. `my-data.json` is read again directly before it is written, and it is written last. The catalogue is written only when the local one was refreshed more recently or is for the country in the merged preferences. Only a confirmed upload clears "changes not uploaded".

**By hand (UJ-3).** "Synchronize now" does the same at any time. "Replace the copy in Drive" and "Replace the data on this Mac" make one side equal to the other. If that side has something newer, a warning says what, and the user must approve. Data on the Mac is set aside before it is replaced.

**One instance.**

- On one Mac, starting the app again brings the open window to the front (P-10).
- On another computer, a marker renewed in the last five minutes leads to "MovieFinder is open on *name*", with "Use it here" and "Exit" (P-11). After a takeover, the first computer stops editing and says why. Its changes stay on its disk and are merged later.
- Offline, the app opens and synchronizes later (P-13).

**Refresh at start.** A dialog asks whether to refresh the movie data (DATA-7). It appears after the list is visible.

**Exit (UJ-2).** If my data or refreshed movie data is not uploaded yet, the app uploads it without a question and then ends. If that takes longer than 5 seconds, it offers "Exit without uploading" and "Cancel". With nothing to upload, or without Google Drive, it ends at once. Closing the window and Cmd+Q behave the same way.

## 9. When something goes wrong

| Situation | What the user sees |
|---|---|
| No network | Browsing works. Refresh and upload say that there is no connection |
| Key refused | The service's name and a button to its row in Preferences |
| Service busy or failing | Up to three retries with growing pauses, then a message. Local data is unchanged |
| Unexpected data for one title | That title is skipped and counted in the log. If more than 5% fail, the refresh stops and the old data stays |
| Google sign-in expired | "Sign in again". Nothing is lost |
| Upload fails at exit | "Try again", "Exit without uploading" and "Cancel" |
| Database cannot be opened | The file is set aside, not deleted. The app offers to restore from Drive |

The log stays on the Mac and never contains keys.

## 10. Security and speed

**Security**

- Keys are stored in the macOS Keychain as `MovieFinder-StreamingAvailability`, `MovieFinder-MDBList` and `MovieFinder-GoogleDrive` (P-25). The app uses the Mac's `security` tool and passes keys through its input, never on the command line.
- Trade-off: other programs running as the same user can also read these items through that tool. Electron's own storage is stricter, but ties access to the app's signature, which an unsigned app does not keep between versions.
- The window has no access to Node, files or saved keys. Every message from it, and all outside data, is checked.
- The window loads only packaged content. Links open in the normal browser, and only to IMDb, [Rotten Tomatoes](https://www.rottentomatoes.com/), MDBList and the services' key pages.
- Google sign-in uses the system browser with PKCE and a temporary address on the same Mac.
- Release builds switch off Electron's debugging and Node options and leave out the test server.

**Speed targets**, measured automatically with 11,000 invented titles on a GitHub Mac:

| Action | Target |
|---|---|
| Change a filter, sort order or search text | New results drawn within 100 ms |
| Start the app until titles are visible | Within 3 s |
| Browse during a refresh | Filter target still met |

## 11. Tests, quality and releases

| Level | What it proves |
|---|---|
| Unit tests | Rules in `domain`, and each module with replaced neighbours |
| Contract tests | Each service module against a local stand-in server |
| Acceptance tests | Every user-facing requirement, through the real window with Playwright. These decide (DEV-14) |
| Release check | The packaged app starts and shows its first screen |

Automated tests use **invented data in the same format as the services**. The repository is public, so real responses are not committed.

**Checks on every pull request:** tests, types, lint, and these limits (P-31). The owner accepted them with this design as starting values.

- Cyclomatic complexity at most 10 per function, and cognitive complexity at most 15.
- No circular dependencies, and no module that depends on a less stable one, measured between the modules in section 3.
- Afferent and efferent coupling are reported, without a limit (P-32).

**Architecture documentation.** `docs/architecture/` covers ARCH-1 to ARCH-10. Diagrams are drawn with Diagram Design and stored as SVG (P-30). A script writes the metrics page. The check fails if that page is out of date, or if the component catalogue does not list exactly the modules in the code.

**Releases.** A version tag builds, checks and publishes a `.dmg` and a `.zip` for Apple silicon, which is what the owner's Mac uses. The app gets a local "ad hoc" signature, without an Apple account. The release notes explain how to open it the first time (P-36, P-38).

**Security checks.** GitHub code scanning, secret scanning and [Dependabot](https://docs.github.com/en/code-security/tutorials/secure-your-dependencies/dependabot-quickstart) run from the first slice (P-33). Claude's automatic fixes come in the last slice (P-34, P-35) and need a Claude token that the owner stores as a GitHub secret.

## 12. Checks against the real services

This is a small throwaway script on the owner's Mac. It reads the keys from the Keychain, uses at most 30 catalogue and 10 MDBList requests, and reports only counts and field names. Approving this design allows it.

| Question | If the answer is no |
|---|---|
| Does the catalogue return Apple titles for the user's country, with rent and buy? | Return to the source comparison with the owner |
| Does "updated" include removals, and how many changes are there in 31 days? | Ask for new and removed titles separately |
| Does an MDBList batch count as one request and return all five scores? | Recalculate the limits, and renew scores in portions |
| Are the keywords good enough for the styles? | The owner decides (section 5) |
| Do poster addresses keep working for weeks? | Renew them with each refresh |
| Is there a direct Rotten Tomatoes link? | Link to its search page, as in the prototype |

**Results on 29 December 2026,** for the Netherlands, with 25 catalogue and 4 MDBList requests and a sample of 180 popular titles:

| Question | Answer |
|---|---|
| Apple titles, with rent and buy | Yes. All 180 have IMDb and TMDB ids and a poster |
| Changes in 31 days | "Updated": about 44,500 by extrapolation, so it is not usable. "New" and "removed": about 314 and 1,322, or 66 requests |
| MDBList batch | One request for 133 titles. Movies with a score: IMDb 100%, TMDB 98%, Tomatometer 82%, Popcornmeter and Metacritic 80%. Series: 96% or more |
| Keywords | 128 of 133 movies and all 45 series have some, but many describe scenes. See the first download below |
| Poster addresses | They are signed and expire. The one that was checked is valid until June 2028 |
| Rotten Tomatoes link | A link is supplied for 117 of 133 movies and all 45 series |

**First real download on 29 December 2026,** with version 0.2.0 on the owner's Mac:

| Measured | Result |
|---|---|
| Titles | 11,075: 336 included, 10,739 to rent or buy. All have a poster and a TMDB id, and all could be read |
| Time and requests | 3.5 minutes, with 591 catalogue and 60 MDBList requests |
| Titles with a score | IMDb 99%, TMDB 98%, Popcornmeter 76%, Tomatometer 64%, Metacritic 54%. 22 titles have none |
| Titles with a style | 24%. The fewest are "slow-burning", with 29. The word lists were widened afterwards, and the next refresh shows the effect. Below half, but the owner keeps the filter (section 5) |
| Titles read more than once | 700 of the 11,775 titles that were read. Some are in both lists, but at least 364 have an unknown cause. In a check with 5 more requests, all 60 popular titles that were tried were in the list |

**First real refresh on 31 December 2026,** 33 hours after the first download, with version 0.4.0 on the owner's Mac:

| Measured | Result |
|---|---|
| Time and requests | 52 seconds, with 4 catalogue and 56 MDBList requests. The 66 above are for 31 days |
| Titles | 6 new, all with scores. 19 no longer offered, so 11,062 are left |
| Changed scores | 610 titles |
| Titles with a style | 26%, up from 24%, probably because of the wider word lists |
| The owner's lists and ratings | All 91 entries unchanged |

**Google Drive, tried on 30 December 2026** with the owner's own Google project and a copy of the real data (11,075 titles, 11 entries):

| Check | Result |
|---|---|
| First upload after the sign-in | 8 seconds: 6 for the movie list, 2 for my data |
| A new Mac | Lists and titles came from Drive, with 1 catalogue request. The scores followed in 98 seconds, with 57 requests |
| Upload at exit | The change had arrived 2.9 seconds after the exit began, and the app had ended after 4.0 seconds, with six requests. After two unnecessary ones were removed: 1.7 and 2.7 seconds |
| Takeover | The first window noticed it within a minute, and later showed the rating that was given in the second one |

## 13. Slices

| # | Slice | The user can afterwards |
|---|---|---|
| 1 | **Foundation:** empty app in the Charcoal theme, command layer, test server, all checks, architecture documentation, release. Repeats the ADR trial on a Mac | Download and open a release |
| 2 | **Movie data:** checks from section 12, setup steps, keys, first download, refresh | Download the real catalogue and see a plain list |
| 3 | **Browsing and my data:** all screens, filters, lists, ratings, preferences | Use the app daily on one Mac |
| 4 | **Google Drive:** sign-in, upload, restore, start and exit dialogs, second computer | Rely on the copy in Drive |
| 5 | **Automatic security fixes** | Leave routine fixes to Claude |

## 14. Left to the builder

File layout inside modules, database tables, exact library versions, names of commands, and wording that the prototype does not fix.

## 15. Where this design differs from earlier proposals

| Topic | Earlier | Here | Why |
|---|---|---|---|
| Test data (P-27) | Recorded from the services | Invented, in the same format | The repository is public |
| TMDB and Metacritic (P-14) | Off at the start | On at the start | The accepted prototype has all five on |
| Upload of movie data (STORE-3) | All movie data | Without scores and styles | MDBList allows only local caching for 7 days |
| First setup step | Google Drive only | Also the two service keys | The app cannot download anything without them |
| Posters | Drawn pictures in the prototype | Real posters | The source supplies them |

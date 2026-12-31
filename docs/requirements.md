# MovieFinder requirements

Last updated: 30 December 2026

MovieFinder is a desktop application that helps its user find the next movie or series to watch.

The [MVP design](superpowers/specs/2026-12-29-moviefinder-mvp-design.md), approved by the owner on 29 December 2026, describes how these requirements are met in detail.

This document has five parts:

- [Agreed requirements](#1-agreed-requirements) were stated or decided by the project owner.
- [Accepted proposals](#2-accepted-proposals) were suggested to the owner, who accepted them by approving the MVP design.
- [Data source comparison](#3-data-source-comparison) gives the reasons for the chosen data sources.
- [Development notes](#4-development-notes) list points to handle when development is set up.
- [Open questions](#5-open-questions) need an answer from the owner.

Ideas for later are in the [backlog](backlog.md).

## 1. Agreed requirements

### MVP scope

*Decided 29 December 2026.* The MVP is the first usable version. Requirements outside this scope stay agreed, but can come later.

| Area | In the MVP |
|---|---|
| Platform | Mac only (RUN-5) |
| Home country | Chosen by the user, not fixed (PREF-1) |
| Streaming provider | [Apple TV](https://tv.apple.com/) only, including titles to rent or buy in Apple's store (DATA-9) |
| Permanent storage | [Google Drive](https://workspace.google.com/products/drive/) |
| Scores | [IMDb](https://www.imdb.com/), Tomatometer, Popcornmeter, [TMDB](https://www.themoviedb.org/) user score and [Metacritic](https://www.metacritic.com/) Metascore |
| Refresh | On first run, at start after asking, and on request (DATA-6 to DATA-8) |
| Synchronization with Google Drive | At start, at exit without a question, and on request (STORE-4, STORE-5, STORE-7) |

The owner asked for "all the ratings proposed by you and me". This is read as the five scores above. [Trakt](https://app.trakt.tv/) and [Letterboxd](https://letterboxd.com/) were discussed but advised against, and the approved MVP design leaves them out.

### Preferences

| ID | Requirement |
|---|---|
| PREF-1 | The user selects a home country at the first start, and can change it later in the preferences dialog. *Decided 29 December 2026.* |
| PREF-2 | The user can set their current streaming subscriptions, such as Apple TV, Netflix and HBO. |
| PREF-3 | The user can set genres of interest, such as sci-fi, thriller, comedy and drama. |
| PREF-4 | The user can set styles or sub-genres, such as sitcom, slow-burning and dystopian. |
| PREF-5 | The user can set preferred scores for the IMDb rating, the [Rotten Tomatoes](https://www.rottentomatoes.com/) Tomatometer, the Rotten Tomatoes Popcornmeter, the TMDB user score and the Metacritic Metascore. The list of scores can grow. *Last two added 29 December 2026.* |
| PREF-6 | The user can choose whether the score conditions are combined with AND or OR. |

### Movie data

| ID | Requirement |
|---|---|
| DATA-1 | The application downloads all the movie metadata upfront. *Decided 29 December 2026.* |
| DATA-2 | When the user starts "refresh movie data", the application downloads only the changes. *Decided 29 December 2026.* |
| DATA-3 | The data covers the movies and series that the user's streaming providers offer in their country. |
| DATA-4 | The data includes metadata such as links to IMDb and Rotten Tomatoes. |
| DATA-5 | The data includes the list of genres and the list of styles or sub-genres. |
| DATA-6 | On first execution, the application does a full sync and download. *Decided 29 December 2026.* |
| DATA-7 | When the application starts, a dialog asks the user whether to refresh the movie data. *Decided 29 December 2026.* |
| DATA-8 | The user can start "refresh movie data" at any time. *Decided 29 December 2026.* |
| DATA-9 | The data includes titles to rent or buy, not only titles included in a subscription. *Decided 29 December 2026.* |

### Browsing

| ID | Requirement |
|---|---|
| BROWSE-1 | The user can browse the titles interactively, and set or change filters while browsing. |
| BROWSE-2 | The user can filter by movies or series, by genre, and by style or sub-genre. |
| BROWSE-3 | The user can sort by aggregated score, ascending or descending. |
| BROWSE-4 | The user can filter by year of publication, and sort by it. |
| BROWSE-5 | A filter shows or hides titles to rent or buy. *Decided 29 December 2026.* |

### The user's own data

| ID | Requirement |
|---|---|
| USER-1 | The user can mark titles as already watched. |
| USER-2 | The user can give a personal rating from 1 to 5. |
| USER-3 | The user can add titles to a watchlist. |
| USER-4 | The user can put movies on a blacklist, which lists the movies they have chosen not to watch. *Decided 29 December 2026.* |
| USER-5 | The user can choose to hide or show the movies on the blacklist. *Decided 29 December 2026.* |

### Storage and running

| ID | Requirement |
|---|---|
| STORE-1 | Data is kept in durable cloud storage, which is Google Drive. *Decided 29 December 2026.* |
| STORE-2 | The cloud data is synchronized to the local disk, and the application works with that local copy. *Decided 29 December 2026.* |
| STORE-3 | The movie data and the personal preferences are uploaded to the cloud storage. Scores and styles are not uploaded, because [MDBList](https://mdblist.com/) allows only local caching for 7 days. After a restore they are downloaded again. *Decided 29 December 2026.* |
| STORE-4 | When the application exits and the Mac has something newer than Google Drive, it uploads without asking. This replaces the earlier rule to ask first. The owner chose this over also uploading during use, so changes made since the last synchronization are not yet in Google Drive. *Decided 30 December 2026.* |
| STORE-5 | The user can synchronize by hand at any time, and can also replace the data in Google Drive or on the Mac with the other side. If the side to be replaced has something newer, the application warns the user, who must approve. *Decided 30 December 2026.* |
| STORE-6 | The user connects Google Drive by signing in to Google in the application. The application confirms each upload. The owner first creates a free, private Google project once. *Decided 29 December 2026.* |
| STORE-7 | When the application starts, it compares the local data with Google Drive and gets what is newer there. *Decided 30 December 2026.* |
| STORE-8 | Google Drive durably keeps the data that the user produces, such as the watchlist, blacklist, preferences and ratings. The user can switch easily between computers, and loses no personal data even if the laptop is lost. *Decided 30 December 2026.* |
| STORE-9 | Synchronization is fast and efficient. *Decided 30 December 2026.* |
| STORE-10 | The data in Google Drive is not encrypted by the application. The owner considers it not sensitive, and Google's own protection sufficient. *Decided 30 December 2026.* |
| RUN-1 | The application prevents the same user from running it in multiple instances, on one computer or on several. This is a must-have. *Decided 29 December 2026, confirmed 30 December 2026.* |
| RUN-2 | The application runs locally on the user's computer. *Decided 29 December 2026.* |
| RUN-3 | The application is fast and responsive when it works with the locally downloaded data. A refresh of the movie data may be slower. For synchronization, see STORE-9. *Decided 29 December 2026.* |
| RUN-4 | The user interface is user-friendly. *Stated 29 December 2026.* |
| RUN-5 | The MVP supports only Mac. *Decided 29 December 2026.* |
| RUN-6 | The application uses the dark theme "Charcoal", in the style of YouTube's dark mode: neutral near-black, light grey buttons, blue links and the Roboto font. *Decided 29 December 2026.* |

### Development

*All decided 29 December 2026, unless another date is given.*

| ID | Requirement |
|---|---|
| DEV-1 | The owner tests the prototype before specification-driven development starts. *Done: the owner accepted the prototype on 29 December 2026.* |
| DEV-2 | Development is specification-driven and uses [Superpowers](https://github.com/obra/superpowers) by obra. |
| DEV-3 | Claude can test the application automatically. |
| DEV-4 | There are automated end-to-end user acceptance tests. |
| DEV-5 | The UI library is chosen so that it supports this way of testing. |
| DEV-6 | Claude can release a new version automatically. A release is a downloadable file, such as a `.zip` or `.dmg`, offered through the GitHub repository. |
| DEV-7 | GitHub regularly runs security, vulnerability and similar checks automatically. |
| DEV-8 | Claude automatically fixes what these checks find, and can merge the security fixes automatically. |
| DEV-9 | Maintainability and code quality metrics are calculated automatically, including cyclomatic complexity, cognitive complexity, efferent coupling and afferent coupling. |
| DEV-10 | Generated code is rejected automatically if its quality metrics are not good enough. |
| DEV-11 | The architecture documentation in `docs/architecture/`, including the metrics, is updated before each pull request. This replaces the earlier idea of generating it in a pre-commit hook. |
| DEV-12 | Releases stay unsigned by Apple, also when others start to use the application. New users have to get past a macOS warning at the first start. An Apple developer membership is on the [backlog](backlog.md). *Decided 30 December 2026.* |
| DEV-13 | The UI library is selected in an architecture decision record (ADR). It compares the alternatives on how well they support fully automated testing by Claude and on user-friendliness. It includes the latest UI frameworks that agents can call directly. |
| DEV-14 | The end-to-end user acceptance tests click through the screen with Playwright, and their result decides whether a change passes. Agents can also call the application directly, to prepare tests and check the results. |
| DEV-15 | The UI is built with Electron and React. The reasons and the discarded alternatives are in [ADR 0001](adr/0001-ui-library.md). |
| DEV-16 | A new version is released automatically when all tests and all security and vulnerability checks are green on exactly the code being released. No manually created version tag is needed: a new version number on the main branch starts the release. *Decided 30 December 2026.* |

Superpowers is a set of skills for coding agents. It first works out a written design with the owner and waits for approval. It then writes a plan of small tasks, and builds each one test-first with code reviews.

### Architecture documentation

*All decided 29 December 2026.* The documentation in `docs/architecture/` must be easy to understand for an average engineer.

| ID | Requirement |
|---|---|
| ARCH-1 | It explains the high-level architecture of the project. |
| ARCH-2 | It describes the high-level logical components, modules and packages of the application. |
| ARCH-3 | It explains how maintainability and modularity are addressed, meaning high cohesion and low coupling. |
| ARCH-4 | It shows context, component and runtime diagrams. |
| ARCH-5 | Below each diagram, it shows a catalog of the components in that diagram. |
| ARCH-6 | It justifies the chosen programming languages, libraries, frameworks and external services, and names the alternatives that were discarded. |
| ARCH-7 | It explains how the security requirements are addressed. |
| ARCH-8 | It explains how the performance requirements are addressed. |
| ARCH-9 | It shows the calculated maintainability and code quality metrics. |
| ARCH-10 | The diagrams are drawn with [Diagram Design](https://github.com/cathrynlavery/diagram-design/tree/main) by cathrynlavery. |

Diagram Design is also an agent skill. An agent such as Claude draws each diagram as an HTML file with an embedded SVG image, so a script alone cannot draw one.

## 2. Accepted proposals

The owner accepted these on 29 December 2026 by approving the [MVP design](superpowers/specs/2026-12-29-moviefinder-mvp-design.md), which changed P-14 and P-27. P-16 changed on 30 December 2026 with the approved Google Drive plan. They keep their IDs because the design refers to them.

IDs are not reused. P-5 is now part of PREF-5. P-18 was replaced by DATA-9 and BROWSE-5, P-26 by DEV-13, P-28 by DEV-11, P-36 by DEV-16, and P-37 by DEV-12.

### Movie data

| ID | Proposal | Reason |
|---|---|---|
| P-1 | Read "all the movie metadata" in DATA-1 as every title that the user's chosen providers offer in their country, including titles to rent or buy. | The user cannot watch anything outside that set through those providers. |
| P-2 | A refresh also covers titles that left a service and scores that changed, not only new titles. | Otherwise the local list slowly becomes wrong. |
| P-3 | A refresh never changes watched marks, personal ratings, the watchlist or the blacklist, even when a title leaves a service. | This data cannot be downloaded again. |
| P-4 | If the last refresh is too old for the source to list the changes, download everything again. | The recommended source only looks back 31 days. |
| P-24 | Show titles to rent or buy by default, and mark each one so that the extra cost is clear. | The user sees the full choice without mistaking a paid title for an included one. |
| P-19 | When the user changes the home country, download the full catalogue for the new country. Keep watched marks, personal ratings, the watchlist and the blacklist. | Catalogues differ by country, and a list of changes only works within one country. |
| P-20 | At the first start, ask for the country before the first download begins. | The download depends on the country. |

### Blacklist

| ID | Proposal | Reason |
|---|---|---|
| P-21 | The blacklist covers series as well as movies. | The application lists both, and the user may want to skip either. |
| P-22 | Hide blacklisted titles by default. | The user has already decided not to watch them. |
| P-23 | Putting a title on the blacklist takes it off the watchlist. | The two lists contradict each other. |

### Scores

| ID | Proposal | Reason |
|---|---|---|
| P-14 | Switch on all five scores at the start. The user can switch each one off. | The accepted prototype works this way. The earlier proposal had TMDB and Metacritic off. |
| P-6 | Treat a missing score as "unknown", not as a failed condition. | With AND, one missing score would otherwise hide a good title. |
| P-7 | Calculate the aggregated score by converting each selected score to 0–100 and averaging them. | The sources use different scales. |

### Storage and running

| ID | Proposal | Reason |
|---|---|---|
| P-8 | Keep the local copy in a SQLite database. Google Drive itself is now agreed in STORE-1. | It gives fast filtering and sorting without a server. |
| P-15 | Include watched marks, personal ratings, the watchlist and the blacklist in every upload, with the preferences. | STORE-3 names only movie data and preferences, but this data cannot be downloaded again. |
| P-16 | Save every change to the local disk at once. If an upload was skipped or failed, or the application crashed, upload at the next start without asking. | Drive can be behind the local copy until the next synchronization. |
| P-17 | On first execution, restore an existing copy from Drive before downloading movie data. | The user keeps their own data when they move to a new computer. |
| P-9 | Synchronize exported files in a visible Drive folder, not the live database file. | A live database file can be corrupted by syncing, and Google [deletes the hidden app folder](https://developers.google.com/workspace/drive/api/guides/appdata) when the app is disconnected. |
| P-10 | On one computer, use a local lock. Opening the application again brings the running window to the front. | This is reliable without a network. |
| P-11 | Across computers, keep an "in use" marker in Drive that the application renews. A second computer can take over, and the marker expires a few minutes after a crash. | A local lock cannot see another computer. |
| P-12 | If two copies still overlap, the newest change per title wins. | The marker in P-11 cannot catch every case, such as an offline computer. |
| P-13 | When the marker cannot be checked because the computer is offline, open anyway and synchronize later. | The user is not locked out of their own data. |
| P-25 | Store API keys in the macOS Keychain, never in the code, the repository or Google Drive. A later Windows version would use Windows Credential Manager. | The keys belong to the user's own accounts, and the repository is public. |

### Development

| ID | Proposal | Reason |
|---|---|---|
| P-27 | Run the automated tests against invented data in the same format as the data sources, not against the live sources. | Tests stay repeatable and use no requests. The repository is public, so real responses are not stored in it. |
| P-29 | On every pull request, GitHub runs the tests and quality checks and checks that the architecture documentation is up to date. Merging is blocked when any of them fails. Only the acceptance tests on a Mac are skipped when a pull request changes nothing but documentation. A pre-commit hook already runs the type check, the linter and the quality checks before each commit. | This makes DEV-10 and DEV-11 hold without relying on anyone's memory. |
| P-30 | Export the diagrams as SVG with system fonts, and show them in Markdown pages. | GitHub does not display HTML files as pages, and the default style loads fonts from Google. |
| P-31 | Reject code when a function has a cyclomatic complexity above 10 or a cognitive complexity above 15, when modules depend on each other in a circle, or when a stable module depends on a less stable one. | These are common starting limits and can be tuned later. |
| P-32 | Report afferent and efferent coupling per module, without a fixed limit at first. | Good values depend on the role of the module. The rules on circles and stability in P-31 already catch the harmful cases. |
| P-33 | Use GitHub's own checks: code scanning, secret scanning, and [Dependabot](https://docs.github.com/en/code-security/tutorials/secure-your-dependencies/dependabot-quickstart) for vulnerable libraries. A daily scan searches for vulnerable libraries, secrets and open findings of CodeQL, and the owner gets an email only when it finds something. *Decided 31 December 2026.* | They are [available for public repositories](https://docs.github.com/en/code-security/getting-started/github-security-features). |
| P-34 | Claude merges a security fix automatically only when all tests and quality checks pass. Otherwise the pull request waits for the owner. | A wrong fix could otherwise break the application without anyone seeing it. |
| P-35 | Run the automatic fixes with the [Claude Code GitHub Action](https://code.claude.com/docs/en/github-actions.md). | It can run on a schedule. It needs a Claude subscription token or API key stored as a GitHub secret, and each run uses that subscription or is billed. |
| P-38 | Explain in the release notes how to allow the application at its first start. | macOS [blocks an unsigned application](https://flaviocopes.com/macos-open-anyway/) until the user allows it in System Settings. Signing is on the [backlog](backlog.md). |

## 3. Data source comparison

Checked on 29 December 2026 from the sources' public pages. No API was called and no account was created.

### Recommendation

Use two sources together:

1. **[Streaming Availability API](https://developers.movieofthenight.com/) by Movie of the Night** for the catalogue. It is the only affordable source found that documents new, updated and removed titles per country and service, which is what DATA-2 needs.
2. **[MDBList](https://mdblist.com/)** for the scores. It is the only affordable source found that covers IMDb, the Tomatometer and the Popcornmeter together.

Styles and sub-genres (PREF-4) are the open gap. MDBList can [return keywords with each title](https://api.mdblist.com/docs/), so they may not need a third source. Whether the keywords are good enough needs a check.

The low-cost fallback for the catalogue is TMDB. It can list titles by service and country, but the application would have to list everything again and work out the changes itself.

### Catalogue sources

| | Streaming Availability API | TMDB | [Watchmode](https://api.watchmode.com/) |
|---|---|---|---|
| Availability per country | Yes, [70 countries](https://www.movieofthenight.com/about/api) | Yes, [by service and country](https://developer.themoviedb.org/reference/discover-movie.md), using [JustWatch](https://www.justwatch.com/) data | Yes, [54 countries, up to 3 on the free plan](https://api.watchmode.com/) |
| Changes only | Yes: [new, updated, removed, expiring and upcoming](https://docs.movieofthenight.com/resource/changes), up to 31 days back | Not for availability, as far as documented. The [per-movie changes page](https://developer.themoviedb.org/reference/movie-changes.md) does not mention it | Yes, but [only on paid plans](https://api.watchmode.com/) |
| Limits | [1,000 requests a month free](https://www.movieofthenight.com/about/api/pricing), as a hard stop | About [40 requests a second](https://developer.themoviedb.org/docs/rate-limiting), which may change | [2,500 credits a month free](https://api.watchmode.com/) |
| Cost | Free, then [$59, $99 or $299 a month](https://www.movieofthenight.com/about/api/pricing) | [Free for non-commercial use](https://developer.themoviedb.org/docs/faq) | Free, then [$349 or $599 a month](https://api.watchmode.com/) |
| Terms | Local caching [allowed for as long as needed](https://www.movieofthenight.com/about/api/pricing), and commercial use allowed. Credit required if the data is made public | [TMDB notice](https://developer.themoviedb.org/docs/faq) and [JustWatch credit](https://developer.themoviedb.org/reference/tv-season-watch-providers) required. Commercial use needs a licence | Free-plan data must be [refreshed or deleted after 30 days](https://api.watchmode.com/tc) |

The Streaming Availability API also returns genres, release years, and IMDb and TMDB ids ([specification](https://github.com/movieofthenight/streaming-availability-api/blob/main/openapi.yaml)). Its own rating is a blend of several sources, so it cannot replace the separate scores in PREF-5.

### Score sources

| | MDBList | [OMDb](https://omdbapi.com) | IMDb datasets | Rotten Tomatoes |
|---|---|---|---|---|
| IMDb rating | [Yes](https://mdblist.com/) | Yes | [Yes](https://data.imdb.com/non-commercial-datasets) | No |
| Tomatometer | [Yes](https://mdblist.com/) | [Movies only](https://api.market/blog/proapi/rotten-tomatoes/best-rotten-tomatoes-api) | No | Yes |
| Popcornmeter | [Yes](https://api.mdblist.com/docs/), listed there as "popcorn" | [No](https://api.market/blog/proapi/rotten-tomatoes/best-rotten-tomatoes-api) | No | Yes |
| Limits | [1,000 requests a day free](https://docs.mdblist.com/docs/supporter), with up to [200 titles per request](https://api.mdblist.com/docs/) | [1,000 requests a day free](https://api.market/blog/proapi/rotten-tomatoes/best-rotten-tomatoes-api) | Daily files, no request limit found | Not public |
| Cost | Free, then [€1 a month for 10,000 a day or €2 for 25,000](https://docs.mdblist.com/docs/supporter) | Free tier, paid tiers not checked | Free | Not public |
| Terms | Personal use may cache results for [up to 7 days](https://docs.mdblist.com/docs/api_usage) | [Non-commercial (CC BY-NC 4.0)](https://omdbapi.com) | [Personal and non-commercial](https://help.imdb.com/article/imdb/general-information/can-i-use-imdb-data-in-my-software/G5JTRESSHJBBHTGX), with credit to IMDb | [Partners only, on approval](https://api.market/blog/proapi/rotten-tomatoes/best-rotten-tomatoes-api) |

### What the recommendation means for the design

- **Scores are simplest to renew in full.** MDBList's 7-day cache limit means that saved scores have to be renewed weekly or removed. They are not uploaded to Google Drive (STORE-3). A full renewal is small, so it can run with every refresh. MDBList also has a [list of recently updated titles](https://api.mdblist.com/docs/), but does not say whether a changed score counts as an update.
- **The MVP has about 10,800 titles in the Dutch example.** That is about 343 subscription titles plus about 10,500 in Apple's store (see [How much data to expect](#how-much-data-to-expect)).
- **The catalogue source covers titles to rent or buy.** The Streaming Availability API can list them separately from subscription titles, for example as `apple.rent` and `apple.buy` ([specification](https://github.com/movieofthenight/streaming-availability-api/blob/main/openapi.yaml)). How complete its Dutch Apple data is has not been tested.
- **One full catalogue download fits the free plan, but two in a month do not.** At 20 titles per request, it needs about 540 of the 1,000 monthly requests. A second full download in the same month, for example after changing the country, would exceed the limit. Refreshes use the same allowance, at 25 changes per request, and the number of changes per month is not known.
- **Scores fit the free MDBList plan.** One request can [look up as many as 200 titles](https://api.mdblist.com/docs/), so 10,800 titles need about 55 of the 1,000 daily requests. Even the 24,444 subscription titles of all seven services would need about 125. This assumes that a batch counts as one request, which MDBList's limits imply but do not say outright.
- **More services can exceed the free catalogue plan.** In the Dutch example, all seven services need about 1,220 requests for their subscription titles alone.
- **Each user needs their own keys.** MDBList says [not to ship a shared key](https://docs.mdblist.com/docs/api_usage) in a distributed application. A shared key for the catalogue source would also share one monthly limit.

### How much data to expect

An [iPhoned article](https://www.iphoned.nl/nieuws/streamingdienst-meeste-films/) gives these counts for the Netherlands on 10 December 2026. They are an example, because catalogues differ by country, and they do not include titles to rent or buy.

| Service | Movies | Series | Total |
|---|---:|---:|---:|
| Netflix | 6,900 | 3,507 | 10,407 |
| Amazon Prime Video | 4,175 | 1,046 | 5,221 |
| Disney+ | 2,547 | 1,056 | 3,603 |
| Videoland | 1,486 | 644 | 2,130 |
| HBO Max | 619 | 1,133 | 1,752 |
| SkyShowtime | 589 | 399 | 988 |
| Apple TV | 125 | 218 | 343 |
| **All seven, counting shared titles more than once** | **16,441** | **8,003** | **24,444** |

For titles to rent or buy, [JustWatch's Dutch page](https://justwatch.com/nl/provider/apple-itunes) lists 10,499 movies and series in the Apple TV Store. Some of them may also be in the subscription.

At an estimated 5–10 KB of text per title, the MVP with Apple's store is about 55–110 MB. Apple TV subscription titles alone are about 2–4 MB, and the subscription titles of all seven services are about 120–250 MB. The size per title is an estimate, not a measurement, and it excludes poster images.

### Still to verify

The [MVP design](superpowers/specs/2026-12-29-moviefinder-mvp-design.md#12-checks-against-the-real-services) lists the checks to run with real requests, such as coverage in the user's country and whether keywords are good enough for the styles, and what happens if one fails.

## 4. Development notes

Checked on 29 December 2026 from public documentation.

- **The reasons for Electron and React (DEV-15) are in [ADR 0001](adr/0001-ui-library.md)**.
- **Tests on GitHub cost nothing.** GitHub's standard Mac machines are [free for public repositories](https://docs.github.com/en/actions/reference/runners/github-hosted-runners).
- **Diagrams may change more than expected.** Diagram Design's own documentation says that the same request can produce a different layout each time, and suggests Mermaid for documentation that changes often. Redrawing only the diagrams affected by a pull request limits this.
- **Security fixes need the right access.** The Claude GitHub App [can read Dependabot alerts](https://code.claude.com/docs/en/github-actions.md), but its listed permissions do not name code scanning alerts, so this needs a check during setup.

## 5. Open questions

1. Will the application ever be sold or earn money? Several data sources restrict commercial use.

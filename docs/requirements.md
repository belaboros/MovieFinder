# MovieFinder requirements

Last updated: 29 December 2026

MovieFinder is a desktop application that helps its user find the next movie or series to watch.

This document has four parts, and an item moves from one to another only when its status changes:

- [Agreed requirements](#1-agreed-requirements) were stated or decided by the project owner.
- [Proposals](#2-proposals-not-yet-agreed) are suggestions that the owner has not confirmed. Do not treat them as requirements.
- [Data source comparison](#3-data-source-comparison) supports the main open choice.
- [Open questions](#4-open-questions) need an answer from the owner.

## 1. Agreed requirements

### Preferences

| ID | Requirement |
|---|---|
| PREF-1 | The user can set a home country. |
| PREF-2 | The user can set their current streaming subscriptions, such as Apple TV, Netflix and HBO. |
| PREF-3 | The user can set genres of interest, such as sci-fi, thriller, comedy and drama. |
| PREF-4 | The user can set styles or sub-genres, such as sitcom, slow-burning and dystopian. |
| PREF-5 | The user can set preferred scores for the IMDb rating, the Rotten Tomatoes Tomatometer and the Rotten Tomatoes Popcornmeter. The list of scores can grow. |
| PREF-6 | The user can choose whether the score conditions are combined with AND or OR. |

### Movie data

| ID | Requirement |
|---|---|
| DATA-1 | The application downloads all the movie metadata upfront. *Decided 29 December 2026.* |
| DATA-2 | When the user starts "refresh movie data", the application downloads only the changes. *Decided 29 December 2026.* |
| DATA-3 | The data covers the movies and series that the user's subscriptions offer in their country. |
| DATA-4 | The data includes metadata such as links to IMDb and Rotten Tomatoes. |
| DATA-5 | The data includes the list of genres and the list of styles or sub-genres. |

### Browsing

| ID | Requirement |
|---|---|
| BROWSE-1 | The user can browse the titles interactively, and set or change filters while browsing. |
| BROWSE-2 | The user can filter by movies or series, by genre, and by style or sub-genre. |
| BROWSE-3 | The user can sort by aggregated score, ascending or descending. |
| BROWSE-4 | The user can use the year of publication when browsing. |

### The user's own data

| ID | Requirement |
|---|---|
| USER-1 | The user can mark titles as already watched. |
| USER-2 | The user can give a personal rating from 1 to 5. |
| USER-3 | The user can add titles to a watchlist. |

### Storage and running

| ID | Requirement |
|---|---|
| STORE-1 | Data is kept in durable cloud storage. *Decided 29 December 2026.* |
| STORE-2 | The cloud data is synchronized to the local disk, so that the application responds fast while it runs. *Decided 29 December 2026.* |
| RUN-1 | The application prevents the same user from running it in multiple instances. *Decided 29 December 2026.* |

## 2. Proposals, not yet agreed

### Movie data

| ID | Proposal | Reason |
|---|---|---|
| P-1 | Read "all the movie metadata" in DATA-1 as every title on the user's chosen subscriptions in their country. | The user cannot stream anything outside that set. |
| P-2 | A refresh also covers titles that left a service and scores that changed, not only new titles. | Otherwise the local list slowly becomes wrong. |
| P-3 | A refresh never changes watched marks, personal ratings or the watchlist, even when a title leaves a service. | This data cannot be downloaded again. |
| P-4 | If the last refresh is too old for the source to list the changes, download everything again. | The recommended source only looks back 31 days. |

### Scores

| ID | Proposal | Reason |
|---|---|---|
| P-5 | Offer the TMDB user score and the Metacritic Metascore as extra scores, off by default. | TMDB can stand in when Rotten Tomatoes has no score. Metascore shows how good critics found a title, not only the share of positive reviews. |
| P-6 | Treat a missing score as "unknown", not as a failed condition. | With AND, one missing score would otherwise hide a good title. |
| P-7 | Calculate the aggregated score by converting each selected score to 0–100 and averaging them. | The sources use different scales. |

### Storage and running

| ID | Proposal | Reason |
|---|---|---|
| P-8 | Use Google Drive as the cloud storage, with a SQLite database on the local disk. The owner likes that Drive is free but has not confirmed the choice. | Each user signs in with their own account, and there is no server to run. |
| P-9 | Synchronize exported files in a visible Drive folder, not the live database file. | A live database file can be corrupted by syncing, and Google [deletes the hidden app folder](https://developers.google.com/workspace/drive/api/guides/appdata) when the app is disconnected. |
| P-10 | On one computer, use a local lock. Opening the application again brings the running window to the front. | This is reliable without a network. |
| P-11 | Across computers, keep an "in use" marker in Drive that the application renews. A second computer can take over, and the marker expires a few minutes after a crash. | A local lock cannot see another computer. |
| P-12 | If two copies still overlap, the newest change per title wins. | The marker in P-11 cannot catch every case, such as an offline computer. |
| P-13 | When the marker cannot be checked because the computer is offline, open anyway and synchronize later. | The user is not locked out of their own data. |

## 3. Data source comparison

Checked on 29 December 2026 from the sources' public pages. No API was called and no account was created.

### Recommendation

Use two sources together:

1. **[Streaming Availability API](https://www.movieofthenight.com/about/api) by Movie of the Night** for the catalogue. It is the only affordable source found that documents new, updated and removed titles per country and service, which is what DATA-2 needs.
2. **[MDBList](https://mdblist.com/)** for the scores. It is the only affordable source found that covers IMDb, the Tomatometer and the Popcornmeter together.

Neither source is confirmed to supply styles or sub-genres (PREF-4). TMDB keywords are the likely candidate, and need a check.

The low-cost fallback for the catalogue is TMDB. It can list titles by service and country, but the application would have to list everything again and work out the changes itself.

### Catalogue sources

| | Streaming Availability API | TMDB | Watchmode |
|---|---|---|---|
| Availability per country | Yes, [70 countries](https://www.movieofthenight.com/about/api) | Yes, [by service and country](https://developer.themoviedb.org/reference/discover-movie.md), using JustWatch data | Yes, [54 countries, up to 3 on the free plan](https://api.watchmode.com/) |
| Changes only | Yes: [new, updated, removed, expiring and upcoming](https://docs.movieofthenight.com/resource/changes), up to 31 days back | Not for availability, as far as documented. The [per-movie changes page](https://developer.themoviedb.org/reference/movie-changes.md) does not mention it | Yes, but [only on paid plans](https://api.watchmode.com/) |
| Limits | [1,000 requests a month free](https://www.movieofthenight.com/about/api/pricing), as a hard stop | About [40 requests a second](https://developer.themoviedb.org/docs/rate-limiting), which may change | [2,500 credits a month free](https://api.watchmode.com/) |
| Cost | Free, then [$59, $99 or $299 a month](https://www.movieofthenight.com/about/api/pricing) | [Free for non-commercial use](https://developer.themoviedb.org/docs/faq) | Free, then [$349 or $599 a month](https://api.watchmode.com/) |
| Terms | Local caching [allowed for as long as needed](https://www.movieofthenight.com/about/api/pricing), and commercial use allowed. Credit required if the data is made public | [TMDB notice](https://developer.themoviedb.org/docs/faq) and [JustWatch credit](https://developer.themoviedb.org/reference/tv-season-watch-providers) required. Commercial use needs a licence | Free-plan data must be [refreshed or deleted after 30 days](https://api.watchmode.com/tc) |

The Streaming Availability API also returns genres, release years, and IMDb and TMDB ids ([specification](https://github.com/movieofthenight/streaming-availability-api/blob/main/openapi.yaml)). Its own rating is a blend of several sources, so it cannot replace the separate scores in PREF-5.

### Score sources

| | MDBList | OMDb | IMDb datasets | Rotten Tomatoes |
|---|---|---|---|---|
| IMDb rating | [Yes](https://mdblist.com/) | Yes | [Yes](https://data.imdb.com/non-commercial-datasets) | No |
| Tomatometer | [Yes](https://mdblist.com/) | [Movies only](https://api.market/blog/proapi/rotten-tomatoes/best-rotten-tomatoes-api) | No | Yes |
| Popcornmeter | Yes, according to [two](https://github.com/olivertgwalton/jellyfin-plugin-mdblist-ratings) [applications](https://github.com/Kometa-Team/Kometa/blob/master/modules/mdblist.py) that read it. MDBList's own pages were not clear | [No](https://api.market/blog/proapi/rotten-tomatoes/best-rotten-tomatoes-api) | No | Yes |
| Limits | [1,000 requests a day free](https://docs.mdblist.com/docs/supporter) | [1,000 requests a day free](https://api.market/blog/proapi/rotten-tomatoes/best-rotten-tomatoes-api) | Daily files, no request limit found | Not public |
| Cost | Free, then [€1 a month for 10,000 a day or €2 for 25,000](https://docs.mdblist.com/docs/supporter) | Free tier, paid tiers not checked | Free | Not public |
| Terms | Personal use may cache results for [up to 7 days](https://docs.mdblist.com/docs/api_usage) | [Non-commercial (CC BY-NC 4.0)](https://omdbapi.com) | [Personal and non-commercial](https://help.imdb.com/article/imdb/general-information/can-i-use-imdb-data-in-my-software/G5JTRESSHJBBHTGX), with credit to IMDb | [Partners only, on approval](https://api.market/blog/proapi/rotten-tomatoes/best-rotten-tomatoes-api) |

### What the recommendation means for the design

- **Scores need their own refresh.** No "changed scores only" feed was found, and MDBList's 7-day cache limit means that saved scores have to be renewed weekly or removed. This applies to the cloud copy too, and it limits how literally DATA-2 can apply to scores.
- **The first catalogue download can exceed the free plan.** The Streaming Availability API returns [20 titles per request](https://github.com/movieofthenight/streaming-availability-api/blob/main/openapi.yaml). In the Dutch example below, Apple TV, Netflix and HBO Max need about 630 requests and fit. All seven services need about 1,220 and do not fit in one month.
- **Scores for a large catalogue probably need a small MDBList plan.** At one request per title, those three services (12,502 titles) take 13 days on the free tier and about half a day on the €2 tier. Requesting several titles at once would reduce this, but its limits are not confirmed.
- **Each user needs their own keys.** MDBList says [not to ship a shared key](https://docs.mdblist.com/docs/api_usage) in a distributed application. A shared key for the catalogue source would also share one monthly limit.

### How much data to expect

An [iPhoned article](https://www.iphoned.nl/nieuws/streamingdienst-meeste-films/) gives these counts for the Netherlands on 10 December 2026. They are an example, because catalogues differ by country.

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

At an estimated 5–10 KB of text per title, Apple TV is about 2–4 MB and all seven services are about 120–250 MB. The size per title is an estimate, not a measurement, and it excludes poster images.

### Still to verify

- Coverage and accuracy for the user's own country and services, using real requests.
- The full terms of the Streaming Availability API and TMDB, which could not be read automatically.
- MDBList's support for requesting several titles at once, and its Popcornmeter coverage for series.
- Whether TMDB keywords are good enough for styles such as "slow-burning".
- Whether a source supplies direct Rotten Tomatoes links (DATA-4).

## 4. Open questions

1. Is the recommended pair of data sources acceptable, including a possible €1–2 a month for MDBList?
2. Which country and subscriptions should the first test use?
3. Is Google Drive the confirmed cloud storage (P-8)?
4. Does RUN-1 cover different computers as well as one computer? P-11 to P-13 assume that it does.
5. Is the application for personal use only, or will it be shared or sold? Several sources restrict commercial use.
6. Should the year of publication (BROWSE-4) be a filter, a sort order, or both?
7. Which of the other proposals in section 2 are accepted?

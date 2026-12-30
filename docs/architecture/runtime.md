# Runtime

## Opening a view

The diagram shows the same action, opening the watchlist, started in two ways.

![A click and a direct call lead to the same action](diagrams/runtime.svg)

| Component | Role in this flow |
|---|---|
| The user | Clicks "Watchlist" |
| `ui` | Applies the action with `applyViewAction` and draws the view |
| `main` | Passes actions to the window, and remembers which view the window reported |
| `test-server` | Offers `open_view` to Claude, and answers when the window has reported the new view |
| Claude | Calls `open_view` directly |

Both ways end in `applyViewAction`. A direct call still skips the button, so it cannot show that a person is able to click it. That is why only the Playwright tests, which click, decide whether a change passes ([ADR 0001](../adr/0001-ui-library.md)).

The filters, the sort order and the open title work in the same way, through `set_filters`, `clear_filters`, `set_order` and `open_title`. The window filters the titles itself, so no filter waits for the main process.

Actions on data work in a similar way. The window and the test server both call the command registry, which checks the input before it runs the command. The commands are in `src/commands`.

## Marking a title

![A change is saved before the window shows it, and can be undone](diagrams/my-data.svg)

| Component | Role in this flow |
|---|---|
| The user | Clicks "Watchlist" on a card, and perhaps "Undo" |
| `ui` | Calls the command, shows the answer on that one title, and offers "Undo" for 7 seconds |
| `commands` | Applies the rules between the lists. For example, a watched title leaves the watchlist |
| `store` | Saves the change in the database before it answers, so a crash loses nothing |
| `my-data.json` | The second copy. It is written within a second of a change, and when the application ends. At each start, the application takes over what is newer in it |

"Undo" sends the earlier state of that title, so it never touches other titles. A refresh or another country never changes these entries. A title that has left [Apple TV](https://tv.apple.com/) stays in the lists with a note.

## Showing a poster

The window asks for `app://moviefinder/posters/<title id>` and never learns the outside address. `main` hands the request to `posters`, which reads the kept file or downloads it once. The window also says when a poster has left the view, so that it is not downloaded any more. Above 300 MB, the posters that were not used for the longest time are removed. Without a poster, the card shows the name of the title.

## A refresh

![A refresh reads the changes, renews the scores and publishes everything in one step](diagrams/refresh.svg)

| Component | Role in this flow |
|---|---|
| The user | Clicks "Refresh movie data" and keeps browsing |
| `ui` | Calls the command `refresh_movie_data`, shows the progress, and reads the list again when it changed |
| `commands`, `sync` | Start the job and lead it. There is never more than one job |
| `catalogue`, `scores` | Ask the two services, and turn their answers into titles and scores |
| `store` | Keeps the new titles aside until all are there, and then publishes them |

A refresh asks for the titles that are new and those that were removed since the last one, with one day of overlap. The service looks back only 31 days. After a longer pause, everything is downloaded again, and the old list stays visible until that is complete.

## The first download

It has two halves. The included titles and their scores come first and are shown at once. The titles to rent or buy follow, which takes much longer.

`sync` works through a fixed list of phases. After each page, `store` saves the titles and the position together. After an exit or a crash, the download continues from that position.

## When something goes wrong

| Situation | What happens |
|---|---|
| A service is busy, or the connection breaks | Up to three retries, after 1, 3 and 9 seconds. A download then continues every hour by itself |
| A key is refused, or the Keychain does not give it | The job stops and leads the user to the keys. It continues when the user says so |
| The scores cannot be read | The titles are shown with the scores that are there, and a note says that some are missing |
| The saved position is refused | It is tried once more. Then the current phase starts again, once |
| No requests left this month | The job stops. The download continues next month |
| More than 5% of the titles cannot be read | The job stops and publishes nothing, because the service has probably changed |
| The new list is empty, or less than half of the old one for the same country | It is not published |
| The database file is damaged | It is set aside, not deleted. The lists, ratings and preferences come back from the second copy, and the movie data is downloaded again |
| A poster cannot be downloaded | The card shows the name. It is tried again after 10 minutes at the earliest |
| [Google Drive](https://workspace.google.com/products/drive/) cannot be reached | The application works with the local data. It tries again every minute |
| Google Drive is full, or the sign-in has ended | The side bar says so. The changes wait on the Mac |
| A file in Drive is damaged, or made by a newer version | It is not overwritten, and the local data stays. The user can replace a damaged copy |
| A download for another country stops | The old list stays. The user can continue, or keep the old country without a new request |

A download loses its saved position only when it is finished, when it is older than 31 days, or when its result cannot be used. This matters because the free plan allows less than two full downloads a month.

## Start and exit

![The start and the exit with Google Drive](diagrams/google-drive.svg)

| Component | Role in this flow |
|---|---|
| The user | Opens MovieFinder and browses at once. Ends it with Cmd+Q, the menu or by closing the window |
| `ui` | Shows the local list, asks whether to refresh the movie data, and reads the lists again when `backup` has changed them. Shows the upload at the exit |
| `main` | Starts everything. At the exit, its part `leaving` waits for the upload |
| `backup` | Merges what is newer in Drive, uploads what is newer here, and remembers which version it has seen |
| `drive` | Talks to Google, and compares the size and checksum of each upload |

- Whether a file in Drive is new is decided by Google's version number. The clocks of two Macs can differ.
- Merging works per title: the newest change wins. A removed mark is kept as an empty entry, so an old copy cannot bring it back. The preferences and the country each count as one entry.
- Without anything to upload, the application ends at once. After 5 seconds of uploading it offers "Exit without uploading" and "Cancel". What was not uploaded waits for the next start. When another Mac has taken over in the meantime, the lists and preferences are still merged and uploaded, but not the movie list. If the window does not answer, the application ends without it after 10 to 15 seconds. Nothing is uploaded while the Mac shuts down.
- A second start on the same Mac hands over to the first one, whose window comes to the front, and then ends.
- At the start and then every hour, scores older than 7 days are removed, and an interrupted download continues.

## Two Macs

While MovieFinder is open, it renews a marker in Drive every minute. Another Mac that finds a marker younger than 5 minutes shows "MovieFinder is open on" with the name, and changes nothing until the user chooses "Use it here". The first Mac notices this within a minute and stops. Changes that it has not uploaded stay there, and are merged later.

A new Mac gets the lists, the preferences and the movie list from Drive, and downloads only the scores. If the user has chosen another country on another Mac, MovieFinder asks before it downloads that list, because this takes about 600 of the 1,000 free requests.

## Replacing a copy

The user can also make one side equal to the other. `backup` first compares them and says what would be lost. If something more has become newer in the meantime, it asks again. Before the data on the Mac is replaced, the old data is saved next to it in a file `my-data-before-<time>.json`.

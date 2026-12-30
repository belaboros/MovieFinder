# Runtime

## Opening a view

The diagram shows the same action, opening the watchlist, started in two ways.

![A click and a direct call lead to the same action](diagrams/runtime.svg)

| Component | Role in this flow |
|---|---|
| Bela | Clicks "Watchlist" |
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
| Bela | Clicks "Watchlist" on a card, and perhaps "Undo" |
| `ui` | Calls the command, shows the answer on that one title, and offers "Undo" for 7 seconds |
| `commands` | Applies the rules between the lists. For example, a watched title leaves the watchlist |
| `store` | Saves the change in the database before it answers, so a crash loses nothing |
| `my-data.json` | The second copy. It is written within a second of a change, and when the application ends. At each start, the application takes over what is newer in it |

"Undo" sends the earlier state of that title, so it never touches other titles. A refresh or another country never changes these entries. A title that has left Apple TV stays in the lists with a note.

## Showing a poster

The window asks for `app://moviefinder/posters/<title id>` and never learns the outside address. `main` hands the request to `posters`, which reads the kept file or downloads it once. The window also says when a poster has left the view, so that it is not downloaded any more. Above 300 MB, the posters that were not used for the longest time are removed. Without a poster, the card shows the name of the title.

## A refresh

![A refresh reads the changes, renews the scores and publishes everything in one step](diagrams/refresh.svg)

| Component | Role in this flow |
|---|---|
| Bela | Clicks "Refresh movie data" and keeps browsing |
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
| A download for another country stops | The old list stays. The user can continue, or keep the old country without a new request |

A download loses its saved position only when it is finished, when it is older than 31 days, or when its result cannot be used. This matters because the free plan allows less than two full downloads a month.

## Start and exit

- At the start and then every hour, scores older than 7 days are removed, and an interrupted download continues.

- A second start hands over to the first one, whose window comes to the front, and then ends.
- Closing the window ends the application, the same as Cmd+Q.

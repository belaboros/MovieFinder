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

Actions on data work in a similar way. The window and the test server both call the command registry, which checks the input before it runs the command. The commands are in `src/commands`.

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
| The new list is empty, or less than half of the old one | It is not published |
| The database file is damaged | It is set aside, not deleted, and the setup starts again |

A download loses its saved position only when it is finished, when it is older than 31 days, or when its result cannot be used. This matters because the free plan allows less than two full downloads a month.

## Start and exit

- At the start and then every hour, scores older than 7 days are removed, and an interrupted download continues.

- A second start hands over to the first one, whose window comes to the front, and then ends.
- Closing the window ends the application, the same as Cmd+Q.

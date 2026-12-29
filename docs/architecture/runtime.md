# Runtime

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

Actions on data work in a similar way. The window and the test server both call the command registry, which checks the input before it runs the command. The only command so far is `get_app_info`.

## Start and exit

- A second start hands over to the first one, whose window comes to the front, and then ends.
- Closing the window ends the application, the same as Cmd+Q.

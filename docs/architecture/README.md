# Architecture of MovieFinder

MovieFinder is a desktop application for the Mac. It helps the user find the next movie or series to watch.

**Status:** version 0.4.0 downloads the real catalogue, shows it with posters and filters, and keeps the user's lists, ratings and preferences on this Mac and in [Google Drive](https://workspace.google.com/products/drive/). The [MVP design](../superpowers/specs/2026-12-29-moviefinder-mvp-design.md) describes the whole product.

## The main ideas

1. **Work locally.** The application keeps its data on the Mac, so browsing never waits for the network.
2. **One way to do each thing.** A click and a direct call by Claude lead to the same action. A test through either way therefore tests the same code.
3. **Small modules with strict borders.** Each module has one job, and a check on every pull request stops unwanted dependencies.
4. **Trust nothing from outside.** Every message from the window and every answer of a service is checked before it is used.
5. **Never show half of a change.** What a download reads is kept aside, and becomes visible in one step.

## Context

![MovieFinder in its surroundings](diagrams/context.svg)

| Component | What it is | Status |
|---|---|---|
| The user | Looks for the next movie or series to watch | Now |
| Claude | Tests the application by direct calls, in test builds only | Now |
| MovieFinder | The Electron application | Now |
| macOS Keychain | Keeps the keys of the data services and the sign-in to Google | Now |
| [Streaming Availability](https://developers.movieofthenight.com/) | Says which titles [Apple TV](https://tv.apple.com/) offers in the user's country, and supplies the posters | Now |
| [MDBList](https://mdblist.com/) | Supplies the five scores, and the keywords for the styles | Now |
| Google Drive | Keeps a lasting copy of the user's own data and of the movie list, in the user's own account | Now |

## The other pages

| Page | Question it answers |
|---|---|
| [Components](components.md) | Which modules are there, and who may use whom? |
| [Runtime](runtime.md) | What happens at a click, a change to my lists, a download, a refresh, the start and the exit? |
| [Decisions](decisions.md) | Why these languages, libraries and services? |
| [Quality](quality.md) | How does the code stay easy to change? |
| [Metrics](metrics.md) | What are the numbers today? |
| [Security](security.md) | How are the user and their data protected? |
| [Performance](performance.md) | How does the application stay fast? |

## Keeping this up to date

Every pull request updates these pages (DEV-11). `npm run quality` fails when the metrics are old, when a module is missing from the component diagram or catalogue, or when a diagram is missing. It cannot judge the text, so a reviewer still has to read that.

The diagrams are drawn with [Diagram Design](https://github.com/cathrynlavery/diagram-design) in its "graphite" style. The `.html` files are the sources, and the `.svg` files are exported from them. A stick man stands for a human user, and a rectangle for software.

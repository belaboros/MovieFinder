# Components

Electron runs an application as two kinds of process. The **window** shows the screens and has no access to the computer. The **main process** has that access. They only exchange messages.

![Modules of MovieFinder](diagrams/components.svg)

An arrow points from a module to the module that it uses. Some arrows are left out to keep the diagram readable: `ui`, `test-server`, `commands` and `sync` also use `domain`, and `test-server` also uses `bridge`.

## Component catalogue

Each module is a folder in `src/`. [`quality/modules.json`](../../quality/modules.json) lists what each one may use, and a check enforces it.

| Module | Runs in | Responsibility |
|---|---|---|
| `domain` | Both | Types, pure rules, and the interfaces of the services below. It reads and writes nothing itself |
| `catalogue` | Main process | Reads the Apple TV titles from Streaming Availability |
| `scores` | Main process | Reads scores and keywords from MDBList |
| `posters` | Main process | Downloads the posters when they come into view, and keeps up to 300 MB of them |
| `store` | Main process | Keeps the movie data, the user's lists and ratings, and the preferences in a local SQLite database, with a second copy of what cannot be downloaded again |
| `secrets` | Main process | Keeps the service keys in the macOS Keychain |
| `sync` | Main process | Runs the first download and the refreshes, and continues them after a stop |
| `commands` | Main process | One function per action on data. The registry checks the name and the input of every call |
| `bridge` | Both | The names and types of the messages, and the script that offers them to the window |
| `ui` | Window | The React screens, and the actions that change what is shown. It searches, filters and sorts by itself, with rules from `domain` |
| `test-server` | Main process | Lets Claude call the application directly through MCP. Left out of release builds |
| `main` | Main process | Creates the other modules and connects them. Also the window, the single instance, start and exit |

`sync` does not know `catalogue`, `scores` or `store`. It receives them from `main` and sees only the interfaces in `domain`. A data source can therefore be replaced without a change in `sync`.

## Planned module

| Module | Responsibility | Slice |
|---|---|---|
| `drive` | Google Drive | 4 |

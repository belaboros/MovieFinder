# Components

Electron runs an application as two kinds of process. The **window** shows the screens and has no access to the computer. The **main process** has that access. They only exchange messages.

![Modules of MovieFinder](diagrams/components.svg)

An arrow points from a module to the module that it uses. `ui` and `test-server` also use `domain` directly. Those arrows are left out to keep the diagram readable.

## Component catalogue

Each module is a folder in `src/`. [`quality/modules.json`](../../quality/modules.json) lists what each one may use, and a check enforces it.

| Module | Runs in | Responsibility |
|---|---|---|
| `domain` | Both | Types and pure rules, such as the list of views. It reads and writes nothing |
| `commands` | Main process | One function per action on data. The registry checks the name and the input of every call |
| `bridge` | Both | The names and types of the messages, and the script that offers them to the window |
| `ui` | Window | The React screens, and the actions that change what is shown |
| `test-server` | Main process | Lets Claude call the application directly through MCP. Left out of release builds |
| `main` | Main process | Creates the other modules and connects them. Also the window, the single instance, start and exit |

## Planned modules

| Module | Responsibility | Slice |
|---|---|---|
| `sync` | First download and refresh | 2 |
| `catalogue` | Talks to Streaming Availability | 2 |
| `scores` | Talks to MDBList | 2 |
| `store` | Local SQLite database | 2 |
| `secrets` | macOS Keychain | 2 |
| `drive` | Google Drive | 4 |

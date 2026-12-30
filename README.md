# MovieFinder

A Mac application that helps you find the next movie or series to watch.

**Status:** version 0.4.0 shows the [Apple TV](https://tv.apple.com/) titles of your country with posters and scores. You can filter and sort them, and keep a watchlist, a blacklist, watched titles and ratings. A copy in your own [Google Drive](https://workspace.google.com/products/drive/) protects them and brings them to another Mac.

- [Download the latest release](https://github.com/belaboros/MovieFinder/releases/latest) and see [how to install it](docs/first-start.md)
- [Connect Google Drive](docs/google-drive.md)
- [Requirements](docs/requirements.md)
- [Architecture](docs/architecture/README.md)

## Development

You need Node.js 24 or later.

| Command | What it does |
|---|---|
| `npm ci` | Installs the libraries |
| `npm run dev` | Starts the application and reloads it after changes |
| `npm test` | Runs the unit tests |
| `npm run build:test && npm run test:acceptance` | Runs the acceptance tests in the real window |
| `npm run typecheck && npm run lint` | Checks types and style |
| `npm run quality` | Checks the quality limits and the architecture documentation |
| `npm run metrics:write` | Updates the metrics page |
| `npm run package:mac` | Builds the `.dmg` and `.zip`, on a Mac |

[Releasing a version](docs/releasing.md) is automatic after a merge with a new version number, when all checks and security scans are green.

### Let Claude use the application directly

```
npm run build:test
MOVIEFINDER_TEST_TOKEN=choose-one MOVIEFINDER_TEST_PORT=8765 npm start -- --skipBuild
```

The test build then offers an MCP server at `http://127.0.0.1:8765/mcp`, with the token as bearer token. It never reaches the real data services or your Keychain. The variables in `tests/acceptance/launch.ts` connect it to the stand-in services.

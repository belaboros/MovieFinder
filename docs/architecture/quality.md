# Maintainability and modularity

## High cohesion

Each module has one responsibility that fits in one sentence. The [component catalogue](components.md#component-catalogue) lists them. Code is grouped by what it is about, not by its technical kind.

## Low coupling

- `domain` depends on nothing, so its rules can be tested and reused anywhere.
- The window and the main process share only `bridge` and `domain`.
- `main` creates the parts and hands them to each other. The other modules do not create their neighbours, so tests can replace them.

## What is checked on every pull request

| Check | Limit |
|---|---|
| Cyclomatic complexity per function | At most 10 |
| Cognitive complexity per function | At most 15 |
| Circular dependencies, between modules and between files | None |
| A module that depends on a less stable one | None |
| Use of a module that `quality/modules.json` does not allow | None |
| Afferent and efferent coupling | Reported, without a limit |

The limits are in [`quality/limits.json`](../../quality/limits.json). A comment in the code cannot switch them off. The current numbers are on the [metrics page](metrics.md).

The check also refuses what it cannot see: files outside a module folder, other file types, imports from outside `src/`, and `import.meta.glob`. One gap remains: it does not measure code that stands outside a function.

## Mistakes that are caught early

These checks run before each commit and on every pull request. Most were added because a review, a failed test or the owner had to correct the same mistake before.

| Check | Where | Prevents |
|---|---|---|
| Data from a file or a service is checked before it is used | `eslint.config.js`, for `src/` | Damaged or foreign data that passes for good data |
| Work that nobody waits for, and a `switch` that misses a case | `eslint.config.js`, for `src/` | Problems that nobody sees |
| An address from a request is read with `URL.parse` | `eslint.config.js`, for `src/` | An unreadable address that stops the application |
| A test presses a scrolling key only when the page rests | `eslint.config.js`, for `tests/acceptance/` | Tests that fail by chance on a slow Mac |
| The documentation does not name its author | `quality/documentation.ts` | Text that fits only one user |
| The first mention of a service in a document is a link | `quality/services.json` | Names that readers cannot place |
| Diagrams show the user as a stick man | `quality/documentation.ts` | People who look like software |

## When the checks run

| Moment | Checks |
|---|---|
| Before each commit | Type check, linter and quality checks, by the hook in `.githooks/`. `npm install` switches it on |
| On every pull request | The same, the unit tests, a search for vulnerable libraries, CodeQL, and the acceptance tests |
| Every day | A search for vulnerable libraries, for secrets in all commits, and for open findings of CodeQL |
| Before every release | All of these again, and a search for secrets |

The hook can be skipped, and it reads the files on the disk instead of the commit. So the checks on the pull request decide.

## Tests

| Level | Tool | Proves |
|---|---|---|
| Unit | Vitest | The rules and each module. The service modules run against a stand-in server with invented data |
| Acceptance | Playwright, on a Mac | Each requirement, through the real window. These decide |
| Release check | A script | The packaged application starts, and its protections are on |

A pull request that changes only documentation (`docs/` and the `.md` files in the main folder) skips the acceptance tests. Every other pull request runs them, and so does every release.

The name of each acceptance test starts with the requirement that it proves.

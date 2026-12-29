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

## Tests

| Level | Tool | Proves |
|---|---|---|
| Unit | Vitest | The rules and each module. The service modules run against a stand-in server with invented data |
| Acceptance | Playwright, on a Mac | Each requirement, through the real window. These decide |
| Release check | A script | The packaged application starts, and its protections are on |

The name of each acceptance test starts with the requirement that it proves.

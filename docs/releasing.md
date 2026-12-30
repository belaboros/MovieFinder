# Releasing a version

Change `version` in `package.json` in a pull request, and merge it. Nothing else is needed.

The [release workflow](../.github/workflows/release.yml) runs after every merge. When the version has no tag yet, it publishes a release, but only if all of this is green on exactly that commit:

| Check | What stops the release |
|---|---|
| All tests | A failing unit test, acceptance test, type check, style check or quality limit |
| Code scan ([CodeQL](https://codeql.github.com/)) | Any open finding, also a small one |
| Libraries (`npm audit`) | Any known vulnerability, also in the tools that only build the application |
| Secrets (gitleaks) | A key or password in any commit |
| Packaged application | An incomplete signature, no first screen, debugging switched on, or a test server inside |

A check that is cancelled or does not run stops the release as well. After a temporary problem, start the failed jobs of that run again on GitHub. After a real problem, the next merge tries again.

The workflow then creates the tag and a GitHub release with the `.dmg`, the `.zip` and their SHA-256 values. To try everything without publishing, start the workflow by hand on GitHub. The files are then attached to that run for seven days.

The release notes begin with [how to install the application](first-start.md). The application has an "ad hoc" signature, which needs no Apple account.

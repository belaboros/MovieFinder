# Releasing a version

1. Change `version` in `package.json` in a pull request, and merge it.
2. Create the tag on `main`, for example `git tag v0.1.0 && git push origin v0.1.0`.

The [release workflow](../.github/workflows/release.yml) does the rest:

1. It stops if the tag differs from `package.json`, or if the tagged commit is not on `main`.
2. It runs all checks again.
3. It builds the application for Apple silicon and checks the result: complete signature, first screen appears, debugging switched off, no test server inside.
4. It publishes a GitHub release with the `.dmg`, the `.zip` and their SHA-256 values.

To try the build without publishing, start the workflow by hand on GitHub. The files are then attached to that run for seven days.

The release notes begin with [how to install the application](first-start.md). The application has an "ad hoc" signature, which needs no Apple account.

# Performance

| Requirement | How it is addressed | Status |
|---|---|---|
| Fast browsing with local data (RUN-3) | The window keeps a list of all titles in memory, without their long texts, and draws only the visible rows. An acceptance test checks this with 11,000 titles. Filters come in slice 3. A [trial](../adr/0001-ui-library.md#what-we-tried) took about 1 ms per filter | Now, except filters |
| Browsing during a refresh (RUN-3) | Downloads run in the main process, outside the window. New titles are published in one step | Now |
| Quick start | Pages, styles and fonts are packaged with the application, so nothing is downloaded at the start | Now |

## Targets

Slice 3 adds automatic measurements with 11,000 invented titles on a GitHub Mac.

| Action | Target |
|---|---|
| Change a filter, sort order or search text | New results within 100 ms |
| Start until titles are visible | Within 3 s |

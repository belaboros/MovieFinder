# Performance

| Requirement | How it is addressed | Status |
|---|---|---|
| Fast browsing with local data (RUN-3) | The window will keep a compact list of all titles in memory, and will draw only the visible rows. A [trial with 11,000 titles](../adr/0001-ui-library.md#what-we-tried) took about 1 ms per filter | Planned, slice 3 |
| Browsing during a refresh (RUN-3) | Downloads will run in the main process, outside the window | Planned, slice 2 |
| Quick start | Pages, styles and fonts are packaged with the application, so nothing is downloaded at the start | Now |

## Targets

Slice 3 adds automatic measurements with 11,000 invented titles on a GitHub Mac.

| Action | Target |
|---|---|
| Change a filter, sort order or search text | New results within 100 ms |
| Start until titles are visible | Within 3 s |

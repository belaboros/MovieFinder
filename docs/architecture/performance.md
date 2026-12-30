# Performance

| Requirement | How it is addressed | Status |
|---|---|---|
| Fast browsing with local data (RUN-3) | The window keeps a list of all titles in memory, without their long texts, and draws only the visible rows. Texts are prepared once for the search, and the alphabetical place once for the sorting. The filter controls react at once, and the posters follow | Now |
| Fluent scrolling (RUN-3) | A poster is asked for only when it has been in view for a tenth of a second. At most 6 are downloaded at a time, the newest first, and kept on the Mac. A poster that has left the view is skipped | Now |
| Browsing during a refresh (RUN-3) | Downloads run in the main process, outside the window. New titles are published in one step | Now |
| Fast synchronization | The start never waits for it. Without changes it needs one request for the files and a few for the in-use marker, and the exit uploads nothing. The movie list, the largest file, is only read or sent when it is newer | Now |
| Quick start | Pages, styles and fonts are packaged with the application, so nothing is downloaded at the start | Now |

## Targets

The acceptance test "RUN-3: fast with 11,000 titles" measures these on a Mac, the first one also during a refresh. A slower result fails the test.

| Action | Target |
|---|---|
| Change a filter, sort order or search text | New results within 100 ms |
| Start until titles are visible | Within 3 s |

# Slice 4: Google Drive Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The user's lists, ratings, preferences and catalogue have a lasting copy in [Google Drive](https://workspace.google.com/products/drive/). A new Mac continues from that copy, and two Macs do not overwrite each other.

**The owner's goals (30 December 2026):** reliable storage for the data that the user makes, easy switching between computers, and nothing lost when the laptop is lost. Fast synchronization. Protection against use at the same time is a must. No encryption by MovieFinder: Google protects the files well enough, and the data is not sensitive.

**Architecture:** A new module `drive` talks to Google: sign-in, files and the in-use marker. A new module `backup` decides what to upload, merge and restore, and knows `drive` and `store` only through interfaces from `domain`. The rules for merging are pure and live in `domain`. The window shows what is going on, and asks before something newer is replaced.

**Tech Stack:** As in slice 3. No new library: sign-in and file access use `fetch` and Node's own `http` and `crypto`.

**Spec:** [MVP design](../specs/2026-12-29-moviefinder-mvp-design.md), slice 4 of section 13. Section 8 gives the rules, and sections 7, 9 and 10 the screens, problems and security.

## What the user can do afterwards

| Included | Comes in slice 5 |
|---|---|
| Connect Google Drive by signing in to Google in the browser | Automatic security fixes by Claude |
| UJ-1: at start, get what is newer in Drive, without a question | |
| UJ-2: at exit, upload what is newer on the Mac, without a question | |
| UJ-3: upload or download by hand at any time, with a warning before something newer is replaced | |
| Answer the question at start whether to refresh the movie data (DATA-7) | |
| Set up a new Mac from the copy in Drive, without a new catalogue download | |
| Be warned when MovieFinder is open on another Mac, and take over | |

The data of 0.3.0 stays. Nothing is downloaded again.

## The three journeys

| Journey | What MovieFinder does |
|---|---|
| **UJ-1: start** | Shows the local list at once. In the background it asks Drive when its files changed last, which is one small request. Only when they are newer than the last synchronization does it read them, and it updates the lists on the screen. What an earlier exit could not upload is uploaded now |
| **UJ-2: exit** | Nothing to upload: it ends at once. Otherwise it shows "Uploading to Google Drive" and ends when Google has confirmed. After 5 seconds it offers "Exit without uploading" and "Cancel". If the upload fails, "Try again" is offered too |
| **UJ-3: by hand** | "Synchronize now" does the same as start and exit together, and loses nothing. "Replace the copy in Drive" and "Replace the data on this Mac" make one side equal to the other. If that side has something newer, a warning lists it, such as "3 newer changes in Google Drive", and the user must approve |

**Why not only compare the two times?** Suppose the user rates a movie on one Mac, and earlier added another to the watchlist on a second Mac that was offline. Each side then has something that the other lacks, and "the newest file wins" would lose one of them. So the times of the files only decide *whether* to synchronize. *What* wins is decided per title: the newest change of each title (P-12). Preferences are one unit.

## What the user has to do once

About ten minutes, with a guide in `docs/google-drive.md`: create a Google project in **Personal** mode with the type "Desktop app", switch on the Drive API, and paste its ID and secret into MovieFinder. Then sign in to Google. The builder asks for this only when Task 7 needs it.

## Choices made in this plan

Approving the plan accepts these additions to the design and the prototype.

| Choice | Reason |
|---|---|
| **A Google project in Personal mode** | Only the account that created it can sign in. Google then needs no review, shows no warning, and does [not end the sign-in after 7 days](https://support.google.com/cloud/answer/15549945) as it does for a project in testing |
| **Access only to files that MovieFinder made** (`drive.file`) | MovieFinder cannot see anything else in the user's Drive. Google counts this access as [not sensitive](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) |
| **Google Drive can be skipped in setup.** The row stays in Preferences | The app also works without it. The side bar then says that the data is only on this Mac |
| **The country gets its own time of change** when two copies are merged | Otherwise an old copy could bring the old country back, or a new Mac could replace the preferences just by choosing a country. A merge never starts a full download by itself: that costs about 600 of 1,000 requests, so MovieFinder asks first |
| **Upload at exit without a question,** instead of asking each time (STORE-4) | The owner's journey UJ-2. The question at exit disappears, also when there is nothing to upload |
| **Replacing keeps a way back.** Before the data on the Mac is replaced, it is set aside there. Google keeps earlier versions of its files for a time | A wrong click must not cost the lists |
| **The catalogue is uploaded too,** without scores and styles (STORE-3) | The owner's goals name only personal data. But with the catalogue, a new Mac is ready without about 600 of the 1,000 monthly requests |
| **Offline, the app opens and can be used** (P-13) | Two Macs could then be used at the same time. Merging per title keeps the changes of both |
| **No upload while the Mac shuts down** | It would hold up the shutdown. The data is safe on the disk, and the next start uploads it |
| **The tests run once per merge instead of twice** | The release check already runs all tests on `main`. GitHub often has no free Mac |

## Global Constraints

- The constraints of [slice 1](2026-12-29-slice-1-foundation.md#global-constraints), [slice 2](2026-12-29-slice-2-movie-data.md#global-constraints) and [slice 3](2026-12-29-slice-3-browsing.md#global-constraints) stay valid.
- `drive` and `backup` depend only on `domain`. `commands` may also use `backup`. The quality check and section 3 of the design get both modules.
- The client ID, client secret and refresh token are one Keychain item, `MovieFinder-GoogleDrive`. The access token stays in memory. None of them, nor a sign-in code, ever appears in a log, an error message, an address shown to the user, or an answer to the window or the test server.
- Scores, styles, keywords and [Rotten Tomatoes](https://www.rottentomatoes.com/) links are never uploaded (STORE-3).
- A synchronization never replaces something newer. Only the two "Replace" actions can, and only after the user approves the warning.
- Times are compared so that a wrong clock on one Mac does no harm: whether Drive changed is decided by Google's version of the file, never by a Mac's clock.
- Without changes, start costs one small request and exit none. The catalogue is read or sent only when it differs. The usual exit with changes to my data takes at most 3 seconds on the owner's connection, measured in the trial.
- Nothing in Drive is deleted, except the marker's content at exit. An upload replaces the content of MovieFinder's own files, and Google keeps earlier versions of them for a time.
- "Uploaded" is shown only after Google has confirmed every file.
- No click waits for the network. All of Drive's work runs next to browsing.
- Automated tests use an invented Google on the same machine. They never open a real browser page.

## Review Focus

1. **A change is made while an upload runs.** That change still counts as "not uploaded" afterwards. Test in Task 4.
2. **An old Mac comes back after weeks.** Its old marks do not replace newer ones, a removed mark stays removed, and its own newer changes are kept. Tests in Tasks 1 and 4.
3. **A new Mac with default preferences** is connected. The defaults never replace the preferences in Drive. Tests in Tasks 1 and 4.
4. **"Replace" is really a replacement.** What was replaced does not come back from a third copy or an old Mac later. Test in Task 4.
5. **The upload breaks between two files,** or Drive is full. Drive still holds a usable copy, and MovieFinder says that the upload is not complete. Test in Task 4.
6. **The app cannot be left.** Whatever fails (Google, the network, the window), "Exit without uploading" always works, and a frozen window can still be closed. Tests in Task 6.
7. **A file in Drive is damaged, or made by a newer version.** It is not overwritten without a question, and local data is unchanged. Tests in Tasks 1 and 4.

## Files

```
src/domain/my-data.ts          reading a copy (moved from the second copy) and merging two copies
src/domain/cloud.ts            interfaces of Drive, status of the copy, contents of the files
src/drive/sign-in.ts           browser sign-in, tokens
src/drive/files.ts             folder, reading and writing files
src/drive/marker.ts            which computer uses the app
src/backup/engine.ts           upload, merge at start, restore, what is not uploaded yet
src/store/database.ts          export and import of the catalogue, merged entries, state of the copy
src/secrets/keychain.ts        the item for Google Drive
src/commands/cloud.ts          connect_drive, disconnect_drive, get_cloud_status, synchronize, compare_copies, replace_copy, restore, take_over
src/main/leaving.ts            holds the exit until the upload has ended or the user has decided
src/ui/cloud/*                 SyncPanel, ReplaceDialog, StartDialog, ExitDialog, InUse
src/ui/ServiceRows.tsx, setup/ConnectStep.tsx   the Google Drive row becomes real
tests/stand-in/google.ts       invented Google: sign-in, tokens and Drive files
tests/acceptance/drive.spec.ts, start-exit.spec.ts, two-macs.spec.ts
docs/google-drive.md           the guide for the user
```

---

### Differences found while building

- There is no separate `restore`. Synchronizing on a new Mac does the same.
- What still waits is found by comparing the data with what was sent last, not with a counter. A change made during an upload then waits by itself.
- The warning before "Replace" covers titles and preferences. For the movie data the newest list always wins, because nothing in it is made by hand.
- The start asks for the marker as well as the file versions, so it costs a few small requests instead of one.
- A refresh that was interrupted by the exit does not go on by itself. The question at the next start offers it again.
- After a busy or unreachable Google, the start is tried again every minute, so that the marker is not forgotten.

### Task 1: Rules for merging, in `domain`

**Files:** Modify `src/domain/my-data.ts`, `src/store/second-copy.ts`. Create `src/domain/cloud.ts`, with tests

**Interfaces, produced:**

```ts
readMyData(text: string): { data: MyData; isDamaged: boolean }     // throws for another format or a newer version
mergeMyData(mine: MyData, other: MyData): { merged: MyData; changesMine: boolean; changesOther: boolean }

interface CatalogueCopy { version: 1; country: string; refreshed: string; incomplete: boolean; titles: Title[] }
readCatalogueCopy(text: string): CatalogueCopy

interface Marker { computer: string; name: string; renewed: string }
replaceMyData(old: MyData, by: MyData, now: Date): MyData           // equal to `by`, with times that also win against older copies
newerThan(one: MyData, other: MyData): { titles: number; preferences: boolean }   // for the warning

isInUse(marker: Marker | null, me: string, now: Date): boolean      // renewed by another computer in the last 5 minutes

interface CloudStatus {
  connection: 'none' | 'connected' | 'expired' | 'offline';
  account: string | null;
  running: 'reading' | 'uploading' | 'restoring' | null;
  lastSynchronized: string | null;
  waiting: { myData: number; movieData: boolean };                  // not uploaded yet
  usedBy: string | null;                                            // the other computer after a takeover
  error: string | null;
}
```

- [ ] **Step 1: Write the failing tests**

| Test | Assertion |
|---|---|
| Newest change per title wins | In both directions, and the result is the same whichever copy comes first. With equal times and different marks, too |
| A removed mark | An older copy cannot bring it back |
| Preferences are one unit | The newest win completely. Never changed ones lose against changed ones |
| The country has its own time | An older copy does not change it, and choosing a country does not make the preferences newer |
| A time in the future | From a Mac with a wrong clock: more than a day ahead counts as now, so that it does not win for ever |
| Damaged copy | Sound entries are read, and `isDamaged` is true. A newer version is refused with "made by a newer version of MovieFinder" |
| Catalogue copy | Contains no scores, styles or Rotten Tomatoes links. A title that cannot be read is skipped and counted, with the 5% limit of the design |
| Replacing | The result has the marks of the other copy. An entry that exists only in the old one becomes empty. Merged later with either old copy, the result stays the same |
| Newer than | Counts titles with a newer and different change, and says whether the preferences are newer |
| In use | Another computer 4 minutes ago: yes. 6 minutes ago, or this computer: no |

- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement. `second-copy.ts` uses `readMyData`, and `restore()` in the store uses `mergeMyData`, so that there is one rule for both copies.
- [ ] **Step 4:** Run `npm test && npm run typecheck && npm run lint`. Expected: PASS.
- [ ] **Step 5:** Commit "Add the rules for merging two copies of my data".

### Task 2: Signing in to Google

**Files:** Create `src/drive/sign-in.ts`, `tests/stand-in/google.ts`, with tests. Modify `src/secrets/keychain.ts`, `src/domain/request.ts`

**Interfaces, produced:**

```ts
interface GoogleClient { id: string; secret: string }
interface SignIn {
  connect(client: GoogleClient): Promise<{ account: string }>       // opens the browser and waits for the answer
  cancel(): void
  accessToken(): Promise<string>                                    // renews it when it is about to end
  disconnect(): Promise<void>                                       // also tells Google
}
```

- `connect` listens on `127.0.0.1` with a port that the system chooses, only for this one sign-in and for at most 5 minutes. It uses PKCE with S256 and a random `state`, as [Google describes for desktop apps](https://developers.google.com/identity/protocols/oauth2/native-app).
- The account name comes from Drive's own "about" answer. No access to the user's profile is requested.

- [ ] **Step 1: Write the failing tests** against the stand-in

| Test | Assertion |
|---|---|
| Sign-in | The page in the browser says "You can go back to MovieFinder". The Keychain holds one item. The listener is closed |
| Wrong `state`, another path or a second answer | Refused, and the sign-in goes on waiting |
| Google answers "access denied", or the user cancels, or 5 minutes pass | A clear text for each, and an earlier connection still works |
| Drive access was not ticked on Google's page | "MovieFinder needs access to its own files in Drive" |
| Wrong client ID or secret | Named as such, and nothing is saved |
| Access token ends | Renewed once, even with several requests at the same time |
| Google refuses the renewal | Status "expired". Nothing local is lost |
| No secrets in texts | No log line, error or command answer contains an ID, secret, code or token |

- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement. Section 10 of the design allows the browser to open only certain pages: add Google's sign-in page.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit "Add signing in to Google".

### Task 3: Files and marker in Drive

**Files:** Create `src/drive/files.ts`, `src/drive/marker.ts`, with tests against the stand-in

**Interfaces, produced:**

```ts
type FileName = 'my-data.json' | 'catalogue.json.gz' | 'in-use.json'
interface DriveFiles {
  account(): Promise<string>
  versions(): Promise<Partial<Record<FileName, { version: string; changed: string }>>>   // one request for all files
  read(name: FileName): Promise<{ content: Buffer; version: string } | null>
  write(name: FileName, content: Buffer): Promise<{ version: string }>   // resolves when Google has confirmed size and checksum
}
interface InUseMarker { claim(): Promise<Marker | null>; takeOver(): Promise<void>; release(): Promise<void>; onLost(listener: (by: string) => void): void }
```

- The folder and files are found by a hidden property that MovieFinder sets, not by name. The user can rename or move the folder.
- The marker's values are saved in the properties of `in-use.json`. Renewing them each minute then creates no file versions. Its age is measured with Google's clock, not with that of the two Macs.
- Google documents no way to write "only if unchanged". So `my-data.json` is read again directly before it is written, and a remaining overlap is repaired by the next merge (P-12).

- [ ] **Step 1: Write the failing tests**

| Test | Assertion |
|---|---|
| First write | Creates the folder `MovieFinder` and the file. The second write replaces the content, without a second file |
| Folder renamed or moved | Still used. In the bin: a new folder is made |
| Two folders, made by two Macs at the same time | Both Macs choose the older one |
| Large catalogue | 11,000 titles are packed and sent. A break in the middle leaves the old file |
| Drive is full, too many requests, no network, server error | A clear reason for each. Retries only where they help, at most three |
| Checksum differs | The write fails |
| Marker | Renewed each minute, removed at exit, free again 5 minutes after a crash |
| Taking over | The first computer notices at its next renewal |

- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit "Add files and the in-use marker in Google Drive".

### Task 4: Synchronize, replace and restore

**Files:** Create `src/backup/engine.ts`, `src/commands/cloud.ts`, with tests. Modify `src/store/database.ts`, `src/domain/services.ts`, `src/sync/engine.ts`, `src/main/connect.ts`, the quality settings

**Interfaces, produced:**

```ts
interface Backup {
  status(): CloudStatus
  synchronize(): Promise<void>    // reads and merges what is newer in Drive, then uploads what is newer here
  compare(): Promise<{ newerHere: Newer; newerInDrive: Newer }>
  replace(side: 'drive' | 'mac', approved: Newer): Promise<void>    // fails when more has become newer than was approved
  restore(): Promise<{ found: boolean; country: string | null; titles: number }>
  takeOver(): Promise<void>
  stop(): Promise<void>
}
// Store, added:
mergeMine(other: MyData): { changed: boolean }
replaceMine(other: MyData): void               // first writes my-data-before-<time>.json next to the database
exportCatalogue(): CatalogueCopy | null
importCatalogue(copy: CatalogueCopy): void     // all at once. Afterwards only the scores are missing
```

- "Not uploaded yet" is kept as a counter of changes in the saved state. An upload clears only what it has sent. The tables do not change, so 0.3.0 can still open the database.
- `Newer` is `{ titles: number; preferences: boolean; movieData: boolean }`.
- Order of a synchronization: read and merge `my-data.json`, then the catalogue when the local one is newer or for the merged country, and `my-data.json` last.

- [ ] **Step 1: Write the failing tests**

| Test | Assertion |
|---|---|
| Nothing changed | One request at start, none at exit |
| Only Drive is newer (UJ-1) | It is read, and nothing is sent back. A newer catalogue for the same country is taken over as well, and only the scores are downloaded |
| Only the Mac is newer (UJ-2) | Both files arrive. Nothing waits afterwards. An unchanged catalogue is not sent |
| Replace the copy in Drive, or the data on the Mac (UJ-3) | Both sides are equal afterwards. Without newer changes, no approval is needed. A change that arrives after the warning leads to a new warning |
| After "Replace", an old Mac comes back | What was replaced stays replaced |
| Change during an upload | It still waits afterwards |
| Upload breaks after the catalogue | `my-data.json` in Drive is unchanged, everything still waits, and the next upload succeeds |
| Two Macs, each with changes to different titles | After both have synchronized, both have all changes, also when both changed since the last time |
| Damaged or newer file in Drive | Upload stops with a clear text. Local data and the file are unchanged |
| Restore on an empty Mac | Entries, preferences and titles are there. The [Streaming Availability](https://developers.movieofthenight.com/) count stays at 0, and the scores are downloaded |
| Restore with a catalogue older than 31 days | The titles are visible, and the next refresh says that it needs a full download |
| Restore breaks, or the app ends in the middle | Setup starts again at the same step, without half a catalogue |
| Merge brings another country | The local list stays until the user confirms. A catalogue for that country in Drive is used instead of a download |
| Offline | The synchronization is tried again when the connection is back. Nothing waits for it |

- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test && npm run quality`. Expected: PASS.
- [ ] **Step 5:** Commit "Add synchronizing, replacing and restoring".

### Task 5: Google Drive in the window

**Files:** Create `src/ui/cloud/SyncPanel.tsx`, `ReplaceDialog.tsx`, `tests/acceptance/drive.spec.ts`. Modify `ServiceRows.tsx`, `setup/*`, `Preferences.tsx`, `Sidebar.tsx`

- [ ] **Step 1: Write the failing acceptance tests**

| Test | Assertion |
|---|---|
| `STORE-6: connect Google Drive` | In setup and in Preferences: ID and secret, then "Sign in with Google", then "Connected as" with the account. "Cancel" works while the browser is open |
| `STORE-5: synchronize at any time` | Progress, then "Synchronized" with the time. Browsing goes on meanwhile |
| `UJ-1: newer data from Drive appears after the start` | The list is visible first. The marks and preferences change on the screen without a restart, and the place in the list stays |
| `UJ-3: replace the copy in Drive` | The warning says what is newer there. "Cancel" changes nothing |
| `UJ-3: replace the data on this Mac` | The same warning for this Mac, and the lists on the screen change |
| `STORE-3: scores and styles stay on the Mac` | The files at the stand-in contain neither |
| `P-15: my data is part of every upload` | Marks, ratings, lists and preferences are in the file |
| `P-17: a new Mac continues from Drive` | Setup goes from the first step to the download of scores. My lists, preferences and the catalogue are there |
| `Setup without Google Drive` | "Later" goes on, and the row stays in Preferences |
| `The sign-in has expired` | "Sign in again" leads back to a working upload, and nothing is lost |
| `Disconnect` | The files stay in Drive, and the text says so |
| `RUN-4: Google Drive works with the keyboard` | Including the return of the focus after the sign-in |

- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement. In test builds, the page for the browser is opened by the stand-in.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit "Add Google Drive to setup and Preferences".

### Task 6: Start, exit and a second Mac

**Files:** Create `src/main/leaving.ts`, `src/ui/cloud/StartDialog.tsx`, `ExitDialog.tsx`, `InUse.tsx`, `tests/acceptance/start-exit.spec.ts`, `two-macs.spec.ts`. Modify `src/main/index.ts`, `src/bridge/*`

- [ ] **Step 1: Write the failing acceptance tests**

| Test | Assertion |
|---|---|
| `DATA-7: asks at start whether to refresh` | After the list is visible. It says how old the data is. Not asked when a download already runs or no list exists |
| `P-16: uploads at the next start what is still waiting` | After a crash and after "Exit without uploading" |
| `UJ-2: uploads at exit` | The same for closing the window, Cmd+Q and the menu. The app ends after Google has confirmed, without a question |
| `Nothing to upload` | The app ends at once |
| `A slow upload at exit` | After 5 seconds, "Exit without uploading" and "Cancel". "Cancel" returns to the same place |
| `Without Google Drive` | The app ends at once. The side bar says that the data is only on this Mac |
| `The upload fails at exit` | "Try again", "Exit without uploading" and "Cancel" |
| `The window does not answer` | The app still ends |
| `RUN-1: MovieFinder is open on another Mac` | "MovieFinder is open on" with the name, "Use it here" and "Exit". Titles cannot be changed before the answer |
| `After a takeover` | The first Mac stops editing within a minute and a bit, says why, and offers "Use it here". Its own changes are merged, not lost |
| `RUN-1: only once on one Mac` | Opening the app again shows the window that is open |
| `P-13: offline` | The app opens at once and says that Drive could not be checked |
| `Exit during a refresh` | My data is uploaded. The next start offers the refresh again |

- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement. The two Macs in the tests are two data folders with one invented Google. Existing tests run without Google Drive, so the app still ends at once.
- [ ] **Step 4:** Run all acceptance tests and the speed tests. Expected: PASS, with the start within 3 s although Drive is slow.
- [ ] **Step 5:** Commit "Synchronize at start and exit, and protect against two computers".

### Task 7: Documentation, trial and version 0.4.0

**Files:** Create `docs/google-drive.md`. Modify `docs/architecture/*` with its diagrams, `README.md`, `docs/first-start.md`, `package.json`, `.github/workflows/ci.yml`, sections 3, 4, 7 and 12 of the design

- [ ] **Step 1:** Write the guide with the exact names on Google's pages. Update every architecture page, and redraw the context, component and runtime diagrams with Diagram Design.
- [ ] **Step 2:** Tests run on pull requests and in the release check, no longer a second time on `main`.
- [ ] **Step 3:** All acceptance tests on the owner's Mac, in a temporary clone.
- [ ] **Step 4: Trial on the owner's Mac with the real Google Drive.** Copy the data folder to a safe place first. The owner creates the Google project with the guide and signs in. Synchronize, and check the files in Drive. Measure start and exit, with and without changes.
- [ ] **Step 5: Trial of a "new Mac".** A second, empty data folder on the same Mac restores from Drive. Expected: 11,075 titles or the number after the latest refresh, the same lists, no catalogue request, and about 62 [MDBList](https://mdblist.com/) requests. Then both run at once, to see the takeover. Record sizes and times in section 12 of the design.
- [ ] **Step 6:** Fresh review of the whole branch, one pass of fixes, and all checks on GitHub.
- [ ] **Step 7:** Set version 0.4.0. Ask the owner about merging. The merge publishes the release when all checks are green.

## Done when

- All acceptance tests pass on Linux, on the owner's Mac and on a GitHub Mac, and the speed limits are met on the Macs.
- The user sees the three files in Drive, and a second data folder continues from them with the same lists.
- No failure of Google or the network can lose a change, or keep the user from browsing or leaving the app.

# Security

| Risk | Protection | Checked by |
|---|---|---|
| Code in the window reaches the computer | The window is sandboxed, isolated and has no Node access | Acceptance tests |
| The window loads something from outside | Only packaged pages load. A content policy blocks all other sources and connections. Links and new windows are refused | Acceptance test |
| A harmful message to the main process | The registry refuses unknown names and wrong input | Unit and acceptance tests |
| Someone uses the test server | It exists only in test builds, listens only on the same Mac, and needs a token | Acceptance tests |
| The released application is started as a plain Node program, debugged or changed | Electron's settings for this are switched off, and it loads only its original packaged code | Release check |
| Developer tools open by accident | The menu does not offer them | Acceptance test |
| A library or our own code has a known weakness | A release is published only when `npm audit` and [CodeQL](https://codeql.github.com/) have no open finding on that commit. A daily scan repeats these checks, because a weakness can become known later. [Dependabot](https://docs.github.com/en/code-security/tutorials/secure-your-dependencies/dependabot-quickstart) proposes updates | [Release workflow](../releasing.md) and [daily scan](../../.github/workflows/security-scan.yml) |
| A key ends up in the public repository | Keys stay in the macOS Keychain. Tests use invented keys and stand-in services | GitHub refuses a push with a known kind of key, and gitleaks checks all commits every day and before a release |
| A key is shown or logged | Errors never contain an address or a key. No answer to the window contains a key | Unit and acceptance tests |
| Someone catches the sign-in to Google | The browser returns to an address on this Mac that is open only during the sign-in. A random value and a proof key (PKCE) make a stolen or foreign answer useless | Unit tests |
| MovieFinder could read other files in Drive | The sign-in gives access only to files that MovieFinder made | Unit test |
| The sign-in to Google is shown or logged | The client secret and the lasting token are one Keychain item. The short token stays in memory. No message, log line or answer to the window contains them | Unit and acceptance tests |
| A damaged or foreign file in Drive | Each file is checked before use. A damaged one is not overwritten without the user's approval | Unit tests |
| Two Macs change the data at the same time | A marker in Drive says which Mac uses MovieFinder, and the other one asks first. If both still changed something, the newest change of each title wins | Unit and acceptance tests |
| Another program reads a key from the list of running programs | Keys go to the `security` tool through its input, not on its command line | Unit test |
| A test uses the real services or keys | Test builds and the start check use an address that leads nowhere, unless a test gives another one. Release builds ignore such settings | Acceptance test |
| A service sends harmful or odd data | Every title is checked. Links are kept only when they lead to the expected site | Unit tests |
| A poster address leads somewhere else | Posters come only from the service's own picture server, over an encrypted connection, with at most 2 MB each and only as pictures. A redirect to another server is refused | Unit tests |
| The window opens a harmful page | It can only name one of a few known pages, or a title. The main process holds or builds the addresses, which lead only to the known sites | Unit test |

## Known limits

- The files in Drive are not encrypted by MovieFinder. The owner decided that Google's protection is enough for lists of titles.
- Google offers no way to write a file only if nobody else changed it. If two Macs upload within the same second, one change may be missing in Drive until the other Mac synchronizes again. It is never lost on that Mac.
- Other programs of the same user can also read the keys through the `security` tool. The design accepts this, because Electron's stricter storage needs a signed application.
- [MDBList](https://mdblist.com/) takes its key only as part of the address. The connection is encrypted, and the address is never logged.
- The application is not signed by Apple, so macOS warns at the first start. The owner decided to keep it this way, also for other users (DEV-12).
- There are no automatic updates. A new version has to be downloaded.

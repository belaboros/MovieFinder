# Security

| Risk | Protection | Checked by |
|---|---|---|
| Code in the window reaches the computer | The window is sandboxed, isolated and has no Node access | Acceptance tests |
| The window loads something from outside | Only packaged pages load. A content policy blocks all other sources and connections. Links and new windows are refused | Acceptance test |
| A harmful message to the main process | The registry refuses unknown names and wrong input | Unit and acceptance tests |
| Someone uses the test server | It exists only in test builds, listens only on the same Mac, and needs a token | Acceptance tests |
| The released application is started as a plain Node program, debugged or changed | Electron's settings for this are switched off, and it loads only its original packaged code | Release check |
| Developer tools open by accident | The menu does not offer them | Acceptance test |
| A library has a known weakness | `npm audit`, Dependabot and CodeQL | GitHub |
| A key ends up in the public repository | No key is needed yet. Later, keys stay in the macOS Keychain | Review |

## Known limits

- The application is not signed by Apple, so macOS warns at the first start. The owner accepted this because there is only one user (DEV-12).
- There are no automatic updates. A new version has to be downloaded.

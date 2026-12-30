# ADR 0001: UI library for the MovieFinder desktop app

- **Status:** Accepted. The owner chose Electron and React on 29 December 2026.
- **Date:** 29 December 2026
- **Scope:** the desktop shell, the UI library inside it, and how Claude tests the result

## Decision

1. Build the UI with **Electron, React and TypeScript**.
2. Use **Playwright** for the user acceptance tests that decide whether a change may be merged. These tests click and type like a user.
3. Give the app a small **MCP server, in test builds only**, so that Claude can call its actions and read its state directly. Use it to prepare tests, check state and explore, not as the only proof that a feature works.
4. Do not depend on **WebMCP** yet. Look at it again when it ships in stable Chrome.

The main reasons are the strongest tools for automated testing, and that the prototype can be reused. In a small trial, both ways of testing described below worked in Electron. The other candidates were compared from documentation only. The main price is a large download, and an app that looks less native than a SwiftUI one.

## Context

- The MVP runs only on Mac and must be fast on about 11,000 local titles.
- Claude must be able to test the application automatically, including end-to-end user acceptance tests (UATs).
- The UI must be user-friendly.
- The clickable prototype is a web page.
- The owner asked to include frameworks that agents can call directly, instead of simulating mouse clicks.

## Two ways for Claude to test the app

| | Simulated user | Direct call |
|---|---|---|
| How it works | A tool finds a button on the screen, then clicks it | The app offers named actions, such as `filter_titles`, and Claude calls them |
| Examples | Playwright, WebdriverIO, XCUITest | MCP server in the app, WebMCP, App Intents |
| Strength | Proves that a person can do it | Fast, and does not break when the layout changes |
| Weakness | Slower, and needs care when the screen changes | Skips the screen |

Many products called "MCP server for framework X" belong in the **first** column. The agent calls the server directly, but the server then simulates taps inside the app. The tables below keep the two apart.

### What direct calls do not verify

We tried this in Electron with a small test page that offered the same action, "Add to watchlist", as a button and as a direct call:

| Fault put in the page | Direct call | Playwright click |
|---|---|---|
| An invisible layer covers the button | Reports success | Fails, as it should |
| The button is hidden | Reports success | Fails, as it should |
| The button is no longer connected to its action | Reports success | The click works but the watchlist does not change, so a check on the watchlist fails |

Direct calls also miss keyboard use, focus, scrolling, unreadable or cut-off text, and dialogs that block the user. A UAT suite made only of direct calls could pass while the app is unusable.

## Interfaces that agents can call directly

| Interface | What it is | Maturity on 29 December 2026 | Fit for MovieFinder |
|---|---|---|---|
| **MCP server inside the app** | The app offers its own actions through the [Model Context Protocol](https://modelcontextprotocol.io/), which Claude already speaks | The protocol and its SDK are in wide use. The server in the app is our own code | **Recommended.** Works with any framework that can run a local server |
| **WebMCP** | A web page registers tools that a browser agent can call | Experimental. A [Community Group draft](https://webmcpchangelog.com/navigator-vs-document-modelcontext/), in a Chrome origin trial (a public test phase) [until May 2027](https://webmcpinspector.com/webmcp-browser-support/). Its main entry point changed in May and [again in December](https://github.com/webmachinelearning/webmcp/pull/416). Mozilla is positive, and WebKit [opposes it](https://webmcpinspector.com/webmcp-browser-support/) | Promising but too early, see the trial below |
| **App Intents** | Apple's way for apps to offer actions to Siri and Shortcuts | Established for Siri and Shortcuts. We found no official route for Claude. A [community bridge](https://github.com/VladUZH/intents-mcp) exists, but it is early and cannot run actions on existing items | Not suitable for testing now |
| **MCP Apps** | An [MCP extension](https://blog.modelcontextprotocol.io/posts/2026-01-26-mcp-apps/) that shows small UIs inside a chat client | Official extension | Solves a different problem. It is not a desktop UI framework |

Playwright itself [supports WebMCP since version 1.64](https://playwright.dev/docs/release-notes). If WebMCP matures, one test tool can therefore cover both ways of testing.

## Alternatives compared

"User-friendly" is our judgement of what each option makes possible. No usability test was done.

| | Electron + React | Tauri + React | SwiftUI | Flutter |
|---|---|---|---|---|
| What it is | Web UI with its own Chromium browser | Web UI in the Mac's own web view, with a Rust core | Apple's native toolkit | Google's toolkit, which draws its own controls |
| **Simulated-user tests on Mac** | **Strong.** Playwright, although its Electron support is [labelled experimental](https://playwright.dev/docs/api/class-electron) | **Good.** [WebdriverIO](https://v2.tauri.app/develop/tests/webdriver/) through a small server inside the app | **Fair.** XCUITest is Apple's own tool, but a build machine must first be [set up to avoid a password prompt](https://developer.apple.com/forums/thread/793307) | **Fair.** Flutter's own tools drive its widgets. Patrol's [Mac support is alpha](https://www.mintlify.com/leancodepl/patrol/platforms/macos) and cannot handle system dialogs |
| **Ready-made agent servers** (these simulate the user) | [Playwright MCP](https://github.com/microsoft/playwright-mcp) for web pages, plus community servers for Electron | [Community server](https://github.com/hypothesi/mcp-server-tauri), which warns that it may contain bugs | Xcode has an MCP server for building and testing. We found no documented tool in it that [clicks in a Mac app](https://macbox.ai/guides/xcode-mcp-servers/) | [Official server](https://docs.flutter.dev/ai/mcp-server) that can tap, type and take screenshots, labelled experimental |
| **Direct calls into the app** | Own MCP server: **tried, works**. WebMCP: **tried, works with limits** | Own MCP server: possible. WebMCP: no, because WebKit does not implement it | Own MCP server: possible | Own MCP server: possible. [Marionette](https://github.com/leancodepl/marionette_mcp) can also expose the app's own actions |
| **User-friendly** | Good. Full design freedom and accessible component libraries, but not native by default | Good, the same as Electron. Closer to a normal Mac app in size | Best Mac feel | Good, but Mac-style controls come from [a separate package](https://docs.flutter.dev/platform-integration/macos/building) |
| Speed on 11,000 titles | Tried: about 1 ms per filter, see below | Expected to be good, not tried | Expected to be good, not tried | Expected to be good, not tried |
| Reuse of the prototype | Yes | Yes | No | No |
| Languages | TypeScript | TypeScript and Rust | Swift | Dart |
| Example app size | [323 MB](https://betterstack.com/community/guides/scaling-nodejs/tauri-vs-electron-vs-deno-vs-electrobun/) | [57 MB](https://betterstack.com/community/guides/scaling-nodejs/tauri-vs-electron-vs-deno-vs-electrobun/) | Not checked | Not checked |

### Also considered

- **Electrobun** can use the Mac's own web view or a built-in browser. Its Mac test support runs [one instance at a time and retries tests to work around a known fault](https://github.com/webdriverio/desktop-mobile/issues/320).
- **Avalonia** (.NET) has an official MCP server that can [send input to a running app](https://docs.avaloniaui.net/tools/ai-tools/). It was announced as a [beta for customers of its paid tools](https://avaloniaui.net/blog/avalonia-devtools-mcp-server), and the prototype could not be reused.

### Why not the others

- **Tauri** is the closest alternative. Testing on Mac now works through WebdriverIO, but it depends on a server added to the app. That server is newer than Playwright, and Rust would be a second language to maintain. Choose Tauri if download size matters more to you.
- **SwiftUI** gives the best Mac experience. The cost is a rebuilt prototype and tests that need a Mac with Xcode, so Claude could not run them in its Linux cloud environment.
- **Flutter** has the best official agent server. It is still experimental, Mac testing is weaker than on phones, and the prototype would be rebuilt.

### React inside the window

React was chosen because it has mature accessible components, such as [React Aria](https://react-aria.adobe.com), and libraries that draw only the visible rows of a long list. Accessible components have clear roles and labels, which help people who use assistive technology and also let Playwright find controls reliably. Svelte and Vue would work with the same tests. This part is a judgement, not a trial result.

## What we tried

A throwaway page with 11,000 made-up titles ran in Electron 45.8.2 (Chromium 156) with Playwright 1.66.1. It ran on **Linux, not on a Mac**. The code is not part of this repository.

| Check | Result |
|---|---|
| Playwright starts the app, types in the search box and clicks | Works |
| An ordinary MCP client calls an MCP server inside the app, and the screen updates | Works, with no experimental browser setting |
| Playwright calls WebMCP tools in the app | Works only with an experimental browser setting, and with the page served from a local web address with an extra security header |
| WebMCP with the page loaded from a file or from the app's own `app://` address | Refused by the browser. Adding the header to `app://` made Electron crash at start |
| Filter and sort 11,000 titles, then draw the first 40 | About 0.5 ms typical and 1.2 ms at worst, over 50 runs |

A desktop app normally loads its pages from a file or an `app://` address. Using WebMCP today would therefore mean testing the app in a form that differs from the one released. This is the main reason to prefer an MCP server.

The speed result covers simple data in memory. It does not include posters, a database or a real design.

## How testing would work

1. **One command layer.** Every user action, such as filter, rate or add to watchlist, is one function. The buttons and the MCP server both call it, so they cannot drift apart.
2. **Every user-facing requirement has at least one Playwright test** that goes through the screen. Only these tests count as UATs.
3. **Direct calls support them.** They set up a starting state, read the state afterwards, and try many filter combinations quickly.
4. **The MCP server is left out of release builds.** In test builds it accepts connections only from the same computer.
5. **A short start-up check runs on the real release file,** because Playwright needs [an Electron setting](https://playwright.dev/docs/api/class-electron) that a secure release would normally switch off.

## Consequences

**Good**

- Claude can write and run the tests in its cloud environment, and GitHub can run them on a Mac.
- The prototype's screens can be carried over.
- WebMCP can be added later as a second way into the same command layer.

**Bad**

- The app is large, and uses more memory than a native one.
- Electron includes a browser, so it needs regular security updates.
- Mac look and behaviour, such as menus and shortcuts, need deliberate work.
- Playwright's Electron support is labelled experimental. WebdriverIO's Electron service is the fallback.
- System dialogs must be replaced by stand-ins in Playwright tests, so they need a separate manual check.

## Confirmed on a Mac

On 29 December 2026 the first version of the real app repeated the trial:

- **The owner's Mac** (macOS 27.3.1, M3 Max): all 15 acceptance tests of that day passed, and so did the check of the packaged app.
- **GitHub's Mac** (`macos-26-arm64`): all 19 acceptance tests passed.

## When to look at this again

- WebMCP ships in stable Chrome and works from an `app://` address in Electron.
- Playwright drops its Electron support.
- Download size or a native Mac feel becomes more important than ease of testing.

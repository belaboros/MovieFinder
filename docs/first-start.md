## Install MovieFinder

MovieFinder needs a Mac with Apple silicon (M1 or later).

1. Download the `.dmg` file, open it and drag MovieFinder to Applications.
2. Open MovieFinder. macOS says that it could not check the app, because it is not signed by Apple. Close that message.
3. Open **System Settings > Privacy & Security** and scroll down to **Security**.
4. Click **Open Anyway** next to MovieFinder, and confirm with your password. The button is there for about an hour after step 2.

You do this once for each version that you download. [Apple's page](https://support.apple.com/guide/mac-help/open-a-mac-app-from-an-unknown-developer-mh40616/mac) describes the same steps.

## Get your two keys

MovieFinder asks for two free keys at the first start. If they are already in your Keychain as `MovieFinder-StreamingAvailability` and `MovieFinder-MDBList`, it finds them. macOS may ask once whether to allow this. Choose **Always Allow**.

| Service | Where to get the key |
|---|---|
| [Streaming Availability](https://developers.movieofthenight.com/) | Create a free account at [movieofthenight.com](https://www.movieofthenight.com/about/api) |
| [MDBList](https://mdblist.com/) | Sign in at [mdblist.com](https://mdblist.com/), open **Preferences** and look for the API key |

The first download uses about 600 of the 1,000 free requests that Streaming Availability gives you each month. It continues by itself if you close MovieFinder in between.

## Keep a copy in Google Drive

This is optional, but without it your lists exist only on this Mac. [Connect Google Drive](https://github.com/belaboros/MovieFinder/blob/main/docs/google-drive.md) explains the steps. If you used MovieFinder on another Mac before, connect [Google Drive](https://workspace.google.com/products/drive/) first: your lists and the movie list then come from there.

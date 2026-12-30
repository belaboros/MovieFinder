# Connect MovieFinder to Google Drive

MovieFinder can keep a copy of your watchlist, blacklist, watched titles, ratings, preferences and movie list in your own Google Drive. You need this copy when you change to another Mac, or when yours is lost.

Google asks every program to identify itself, so you create a free project that only your own Google account can use. This takes about ten minutes, once.

## Create your Google project

Use the Google account whose Drive should hold the copy.

1. [Create a project](https://console.cloud.google.com/projectcreate) with the name `MovieFinder`. Make sure that this project is selected at the top of the page during all next steps.
2. [Open the Google Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com) and click **Enable**.
3. [Set up the project for personal use](https://console.cloud.google.com/auth/overview/personal). In this "Personal" mode, only your account can sign in. Google then asks for no review, and does not end your sign-in after 7 days. This choice cannot be changed later.
4. [Create a client](https://console.cloud.google.com/auth/clients/create) with the application type **Desktop app** and the name `MovieFinder`.
5. Keep the page open. It shows a **client ID** and a **client secret**, and Google does not show the secret again later. If you use a password manager, save both there. You need them to connect another Mac.

## Sign in

1. In MovieFinder, open **Preferences** and go to **Google Drive**. On a new Mac, the first page of the setup shows the same form.
2. Paste the client ID and the client secret, and click **Sign in with Google**.
3. Your browser opens. Choose your account and allow access. MovieFinder can only see files that it made itself.
4. Go back to MovieFinder. It shows "Connected as" with your account.

The client ID, the secret and the sign-in stay in the Keychain of this Mac, as `MovieFinder-GoogleDrive`. Do not send them to anyone, and do not put them in a file in this repository. For a second Mac you can use the same client ID and secret.

## On another Mac, or when yours is lost

1. Install MovieFinder there. On the first page of the setup, enter the same client ID and client secret, and sign in with the same Google account.
2. If you no longer have the secret, open [your clients](https://console.cloud.google.com/auth/clients), choose `MovieFinder` and add a new secret. The client ID is on the same page.
3. If your old Mac was lost or stolen, end its access before you sign in on the new one: add a new secret as in step 2, delete the old one, and remove MovieFinder in [your Google account's connections](https://myaccount.google.com/connections).

Your lists, preferences and movie list then come from Google Drive.

## What happens then

| When | What MovieFinder does |
|---|---|
| You open it | It shows your list at once. In the background it gets what is newer in Google Drive |
| You close it | It uploads what is newer on your Mac, and then ends |
| You click **Synchronize now** | It does both. The newest change of each title wins |
| You click **Replace the copy in Google Drive** or **Replace the data on this Mac** | It makes one side equal to the other. It warns you first if something newer would be lost |
| It is open on another Mac | It asks whether to use it here. The other Mac then stops |

The files are in the folder `MovieFinder` in your Drive. You may rename or move the folder, but do not change the files. Scores and styles are not uploaded, so a new Mac downloads them again.

## If something does not work

| Message | What to do |
|---|---|
| "Google Drive needs you to sign in again" | Click **Sign in again**. Your lists on this Mac are safe |
| Google shows `client_user_mismatch` | You chose another account than the one that made the project |
| "The Google Drive API is not switched on in your Google project" | Do step 2 again, in the right project |
| "MovieFinder needs access to its own files in Google Drive" | Sign in again, and allow the access to Google Drive on Google's page |

# Connect MovieFinder to Google Drive

MovieFinder can keep a copy of your watchlist, blacklist, watched titles, ratings, preferences and movie list in your own [Google Drive](https://workspace.google.com/products/drive/). You need this copy when you change to another Mac, or when yours is lost.

Google asks every program to identify itself, so you create a free project that only your own Google account can use. This takes about ten minutes, once.

## Create your Google project

Use the Google account whose Drive should hold the copy.

1. Open [Google's page for personal use](https://console.cloud.google.com/auth/overview/personal). It makes the project and the access in one go, so you need no other project first. It does not list ordinary projects, because these cannot be changed to personal use.
2. Under **Personal mode project**, choose **Create a new project** if Google asks. Without that question, Google creates one by itself, with the name `personal-mode-app` unless you can enter another one.
3. Choose the application type **Desktop app**. Leave **Use this client for an AI-powered agent** empty.
4. Accept the terms, and click **Continue**.
5. Google shows a **client ID** and a **client secret**. Save both before you close that window, for example in your password manager, because Google does not show the secret again. You need them to connect another Mac.
6. Open the [Google Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com), select the new project at the top of the page, and click **Enable**. If the page shows **Manage** instead, it is already on.

Only your account can use this project. Google asks for no review, and does not end your sign-in after 7 days.

## Sign in

1. In MovieFinder, open **Preferences** and go to **Google Drive**. On a new Mac, the first page of the setup shows the same form.
2. Paste the client ID and the client secret, and click **Sign in with Google**.
3. Your browser opens. Choose your account and allow access. MovieFinder can only see files that it made itself.
4. Go back to MovieFinder. It shows "Connected as" with your account.

The client ID, the secret and the sign-in stay in the Keychain of this Mac, as `MovieFinder-GoogleDrive`. Do not send them to anyone, and do not put them in a file in this repository. For a second Mac you can use the same client ID and secret.

## On another Mac, or when yours is lost

1. Install MovieFinder there. On the first page of the setup, enter the same client ID and client secret, and sign in with the same Google account.
2. If you no longer have the secret, open [your clients](https://console.cloud.google.com/auth/clients), select the same project at the top, choose the client and add a new secret. The client ID is on the same page.
3. If your old Mac was lost or stolen, end its access before you sign in on the new one: add a new secret as in step 2, delete the old one, and remove the project's access in [your Google account's connections](https://myaccount.google.com/connections).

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

Google deletes access that nobody has used for six months, and sends you an email 30 days before. Opening MovieFinder once in that time is enough to keep it. Your files in Drive stay in any case.

## If something does not work

| Message | What to do |
|---|---|
| "Google Drive needs you to sign in again" | Click **Sign in again**. Your lists on this Mac are safe |
| Google shows `client_user_mismatch` | You chose another account than the one that made the project |
| "The Google Drive API is not switched on in your Google project" | Do step 6 of the first part again, and check that the right project is selected |
| "MovieFinder needs access to its own files in Google Drive" | Sign in again, and allow the access to Google Drive on Google's page |

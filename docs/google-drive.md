# Google Drive

The "Drive" button saves a sandbox to the Google Drive of the person who uses it. Google wants every site that does this to be registered once. Without that, the panel says that Google Drive is not set up, and a person can still enter a client of their own.

## Register the site

This is for the owner of the site. It costs nothing and takes about ten minutes, on <https://console.cloud.google.com>.

1. Create a project, for example "thebird".
2. APIs & Services, Library: enable **Google Drive API** and **Google Picker API**.
3. Google Auth Platform, Branding: enter the name people will see, a support address, and the address of the site as the home page.
4. Google Auth Platform, Audience: choose **External**, then **Publish app**, so that the status is **In production**. While the status is "Testing", Google signs every person out after 7 days.
5. Google Auth Platform, Data access: add the scope `https://www.googleapis.com/auth/drive.file`. Add no other: this one needs no security review by Google.
6. Google Auth Platform, Clients: create a client of the type **TVs and Limited Input devices**. Note its ID and its secret.
7. In the same place, create a second client of the type **Web application**. Under "Authorized redirect URIs" enter `https://anentrypoint.github.io/thebird-almostnode/web/drive/picked.html`. Note its ID. Its secret is not needed. This client is only for "Add files from Google Drive".
8. In the GitHub repository, Settings, Secrets and variables, Actions, add:

   | Kind | Name | Value |
   | --- | --- | --- |
   | Variable | `THEBIRD_GOOGLE_CLIENT_ID` | the ID of step 6 |
   | Secret | `THEBIRD_GOOGLE_CLIENT_SECRET` | the secret of step 6 |
   | Variable | `THEBIRD_GOOGLE_PICKER_CLIENT_ID` | the ID of step 7 |

9. Run the "pages" workflow again. For a build on your own computer, set the same three names in the environment of `node scripts/build-pages.mjs`. The build writes them to `web/drive/client.json` of the site.

A site served from the sources has no such file. Put `{"id": "...", "secret": "...", "picker": "..."}` in `web/drive/client.json` there; git ignores it.

The secret of step 6 is not in the repository, but everybody who uses the site can read it in `web/drive/client.json`. Google expects that for this type of client: it identifies the app, and gives no access to anybody's files.

## Use a client of your own

On a site without a client, or to keep Google's limits for yourself: do steps 1, 2 and 6, and for step 4 choose the personal use of the Google Auth Platform (<https://console.cloud.google.com/auth/overview/personal>): the client then works for your own account only, without review and without the end after 7 days. Enter the ID and the secret in the Drive panel, under "Your own Google client". This browser keeps them.

## What the site may see

The scope `drive.file` gives access to the files that thebird made and to the files that a person chose with "Add files from Google Drive", and to nothing else. A file that someone puts into the folder of a sandbox on Google Drive with another program must be chosen this way once. Choosing a folder does not give access to the files inside it.

Requests go from the browser to Google directly. The sign-in stays in this browser's storage for the site, outside the file system that programs in the shell see; code that runs on the site's pages can read it. A person can end the access at <https://myaccount.google.com/connections>.

## How it works

- Each sandbox (`?sandbox=`) signs in and syncs on its own, to `thebird/<sandbox name>` in Drive. One tab of a sandbox does the saving; when it is closed another open tab takes over.
- Saving runs while thebird is open in a tab. A change made on Google Drive arrives here within seconds.
- Every file in `/workspace` (the home folder) is saved a moment after it changes. Git repositories are saved whole, with their history.
- Not saved: what git ignores, folders that a program makes again such as `node_modules` or a Python environment, files outside `/workspace`, folders connected from your computer (`folder open`), and Freddie's sessions. A file that was saved before it was ignored stays on Google Drive.
- Nothing from Google Drive is put into a connected folder, also while the folder waits for permission after a reload. What Google Drive has under that name arrives after `folder close`. A saved file that you move into a connected folder here goes to the trash of Google Drive; one moved there on Google Drive stays at its place here too.

## What happens to the files

- **Two places change the same file.** Both versions stay. The one of this sandbox gets a name like `notes (from this sandbox, 2026-12-22 20.30).txt`. A version of Google Drive that was replaced before anybody saw it comes back as `notes (from Google Drive, …).txt`; thebird marks that version "Keep forever" on Google Drive, because Google gives out no other old versions. Two files with one name in a folder get different names with `(other)`.
- **The files of a sandbox are erased in this browser** by something other than its own programs, while the sign-in stays (another page of the same site deletes the sandbox, say). They come back from Google Drive, and nothing is deleted there.
- **A sandbox export is restored** (`sandbox import`, "Import sandbox"). Restoring deletes nothing on Google Drive: what is only there comes back, what is only in the export is saved again, and a file that differs is kept twice, with the restored one under the `(from this sandbox, …)` name. Delete what you do not want afterwards. Exports do not hold the sync's own folder, `/workspace/.thebird-drive`.
- **A file is deleted on Google Drive.** The copy here moves to `/workspace/.thebird-drive/trash` and stays there for 7 days, or until the browser storage is nearly full. What was never saved is not removed for full storage.
- **A file or folder is deleted here.** It goes to the trash of Google Drive, where Google keeps it for 30 days. When another browser put a file into the folder, or changed one in it, at the same moment, the folder comes back.
- **Names.** A name longer than 255 bytes, or `..`, is changed here only.
- **Older files on Google Drive only.** When the browser storage is nearly full, or with "Free up space", or after the number of days set in the panel (0, the default, means never by age), files of 1 MB and more that are saved and unused are replaced here by a link to `/.thebird-drive-only/…`. Programs cannot read such a file until "Bring back" in the panel fetches it. Renaming or deleting the link renames or deletes the file on Google Drive.

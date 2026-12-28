# Google Drive

The window "Drive & status" saves a sandbox to the Google Drive of the person who uses it. Google wants every site that does this to be registered once. Without that, the window says that Google Drive is not set up for this site, and a person can still enter a client of their own.

## Register the site

This is for the owner of the site. It costs nothing and takes about ten minutes, on <https://console.cloud.google.com>.

1. Create a project, for example "thebird".
2. APIs & Services, Library: enable **Google Drive API** and **Google Picker API**.
3. Google Auth Platform, Branding: enter the name people will see, a support address, and the address of the site as the home page.
4. Google Auth Platform, Audience: choose **External**, then **Publish app**, so that the status is **In production**. While the status is "Testing", Google signs every person out after 7 days.
5. Google Auth Platform, Data access: add the scope `https://www.googleapis.com/auth/drive.file`. Add no other: this one needs no security review by Google.
6. Google Auth Platform, Clients: create a client of the type **TVs and Limited Input devices**. Note its ID and its secret.
7. In the same place, create a second client of the type **Web application**. Under "Authorized redirect URIs" enter `https://anentrypoint.github.io/thebird-almostnode/opt/drive/picked.html`. Note its ID. Its secret is not needed.
8. In the GitHub repository, Settings, Secrets and variables, Actions, add:

   | Kind | Name | Value |
   | --- | --- | --- |
   | Variable | `THEBIRD_GOOGLE_CLIENT_ID` | the ID of step 6 |
   | Secret | `THEBIRD_GOOGLE_CLIENT_SECRET` | the secret of step 6 |
   | Variable | `THEBIRD_GOOGLE_PICKER_CLIENT_ID` | the ID of step 7 |

9. Run the "pages" workflow again. For a build on your own computer, set the same three names in the environment of `npm start` or `npm run build`.

The secret of step 6 is not in the repository, but everybody who uses the site can read it in the built page. Google expects that for this type of client: it identifies the app, and gives no access to anybody's files.

## Use a client of your own

On a site without a client, or to keep Google's limits for yourself: do steps 1, 2 and 6. In step 4 choose the personal use of the Google Auth Platform (<https://console.cloud.google.com/auth/overview/personal>): the client then works for your own account only, without review and without the end after 7 days. Enter the ID and the secret in "Drive & status", under "Your own Google client".

## What the site may see

The scope `drive.file` gives access to the files that thebird made and to the files that a person chose with "Add files from Google Drive", and to nothing else. A file that someone puts into the folder of a sandbox on Google Drive with another program must be chosen this way once. Choosing a folder does not give access to the files inside it.

The sign-in stays in the sandbox, in `~/.local/state/thebird`, and requests go from the browser to Google directly. A person can end the access at <https://myaccount.google.com/connections>.

## What happens to the files

- **Two places change the same file.** Both versions stay. The one of this sandbox gets a name like `notes (from this sandbox, 2026-12-22 20.30).txt`. A version of Google Drive that was replaced before anybody saw it comes back as `notes (from Google Drive, …).txt`; thebird marks that version "Keep forever" on Google Drive, because Google gives out no other old versions. Two files with one name in a folder get different names with `(other)`.
- **A file is deleted on Google Drive.** The copy here moves to `/workspace/.thebird-drive/trash` and stays there for 7 days, or until the disk is nearly full. What was never saved is not removed for a full disk.
- **A file or folder is deleted here.** It goes to the trash of Google Drive, where Google keeps it for 30 days. When another machine put a file into the folder, or changed one in it, at the same moment, the folder comes back.
- **Files that are not saved.** What git ignores, and folders that a program makes again, like `node_modules` or a Python environment. A file that was saved before it was ignored stays on Google Drive.
- **Names.** A name that no Linux disk takes, for example one longer than 255 bytes, is changed here only.

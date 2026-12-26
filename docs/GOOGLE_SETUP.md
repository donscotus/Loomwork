# Connect Google Workspace

You do this once for the whole app. Use a Google account that can create projects in Google Cloud. An admin of your Workspace domain is best.

## 1. Create the project

1. Open https://console.cloud.google.com and create a project.
2. Copy the **project number** into `GOOGLE_PROJECT_NUMBER`.
3. Under APIs & Services, enable **Google Calendar API**, **Google Drive API** and **Google Picker API**.

## 2. Set up the consent screen

1. Open Google Auth Platform and fill in the app name and support email.
2. Choose **Internal** if only people in your Workspace domain use the app. Choose **External** for anyone else. External apps can need Google's verification before launch, and unverified ones have a user limit.
3. Add these scopes:

| scope | why |
| --- | --- |
| `openid`, `email`, `profile` | sign-in |
| `https://www.googleapis.com/auth/calendar.app.created` | the app's own calendar only, never a person's other calendars |
| `https://www.googleapis.com/auth/drive.file` | only files a person picks or the app creates |

## 3. Create the keys

1. Create an **OAuth client ID** of type Web application.
2. Authorised redirect URI: `https://YOUR-APP/api/google/callback`. Add `http://localhost:3000/api/google/callback` for local work.
3. Copy the ID and secret into `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
4. Create an **API key**. Restrict it to the Google Picker API and to your app's address. Copy it into `GOOGLE_PICKER_API_KEY`. Browsers see this key, so the restriction matters.

Restart the app. Each person then opens Settings and selects **Connect Google**.

## 4. Google Chat alerts

1. In a Chat space, open Apps & integrations, then Webhooks. Create one and copy its link.
2. In the app, open the project, then Setup, then paste the link under Google Chat alerts.

## 5. Gmail add-on

1. Open https://script.google.com and create a project.
2. Turn on "Show appsscript.json" in Project Settings.
3. Copy in `Code.gs` and `appsscript.json` from `integrations/gmail-addon/`. Replace `https://YOUR-APP-ADDRESS` in both. Keep the slash at the end in `appsscript.json`.
4. Choose Deploy, then Test deployments, then Install. This installs it for you alone.
5. In Gmail, open the add-on and paste an API token from the app's Settings page.
6. To give it to everyone, an admin publishes it privately to your domain through the Google Workspace Marketplace.

## Check it

- [ ] Sign in with Google
- [ ] Connect Google, turn on Calendar, give yourself a task with a due date, find it in Google Calendar
- [ ] Attach a Drive file to a task
- [ ] Export a project to Sheets
- [ ] Add a task in a project with Chat alerts on
- [ ] Create a task from an email

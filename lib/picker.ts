"use client";
// Google's own file picker. With the drive.file scope, the app sees only the files a person picks here.
declare global { interface Window { gapi: any; google: any } }

let ready: Promise<void> | undefined;
const load = () => (ready ??= new Promise<void>((ok, no) => {
  const s = document.createElement("script");
  s.src = "https://apis.google.com/js/api.js";
  s.onload = () => window.gapi.load("picker", { callback: ok, onerror: () => no(new Error("Google's file picker did not load.")) });
  s.onerror = () => { ready = undefined; no(new Error("Google's file picker did not load.")); };
  document.head.append(s);
}));

export async function pickDriveFiles({ token, key, app }: { token: string; key: string; app: string }) {
  await load();
  return new Promise<{ name: string; url: string }[]>((done) => {
    const P = window.google.picker;
    new P.PickerBuilder().setOAuthToken(token).setDeveloperKey(key).setAppId(app).setOrigin(location.origin)
      .addView(new P.DocsView().setIncludeFolders(true)).addView(new P.DocsUploadView()).enableFeature(P.Feature.MULTISELECT_ENABLED)
      .setCallback((d: any) => {
        if (d.action === P.Action.PICKED) done(d.docs.map((x: any) => ({ name: x.name, url: x.url })));
        if (d.action === P.Action.CANCEL) done([]);
      }).build().setVisible(true);
  });
}

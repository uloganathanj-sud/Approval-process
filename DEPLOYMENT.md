# Deploying the Approval Process portal

The portal runs on **Google Cloud Run**. It uses **Firestore** to store its data, **Cloud Storage** for techpack files, **Firebase Authentication** for Google sign-in, and **Gmail** to send emails. Everything runs in one Google Cloud project.

You only need a web browser. All commands run in **Google Cloud Shell**, a terminal inside the Google Cloud website. It takes about 30–45 minutes the first time.

> AI Studio's own "Deploy" button won't pick up these changes, which live in GitHub. Deploy with the steps below instead.

---

## 0. Before you start

You need:

- **A Google Cloud project with billing turned on.** The project AI Studio created, `gen-lang-client-0154775235`, is already set up for Firebase in `firebase-applet-config.json`, so the steps below use it.
  - For ~50–100 users this should stay inside the free tiers, so expect about ₹0–200 a month.
  - Set a budget alert anyway: **Billing → Budgets & alerts**.
- **A shared company Google account to send emails from,** for example `techpack@technosport.in`. Using a shared account means emails keep working if someone leaves.
- **Your own email**, which becomes the first admin.

---

## 1. Turn on Firebase services (Firebase console)

Open https://console.firebase.google.com and select the project.

1. **Authentication**
   1. Go to **Build → Authentication → Get started → Sign-in method → Google**.
   2. Click **Enable**, pick the support email, and click **Save**.
2. **Firestore**
   1. Go to **Build → Firestore Database → Create database**.
   2. Choose **Production mode** and location **asia-south1 (Mumbai)**.

   Production mode blocks direct browser access, which is what we want. The app talks to the database only through its own server. The rules are also in `firestore.rules`.
3. **Storage**
   1. Go to **Build → Storage → Get started**.
   2. Choose **Production mode** and the same location.

   This creates the bucket `gen-lang-client-0154775235.firebasestorage.app`. Storage asks you to switch to the **Blaze** (pay-as-you-go) plan if you haven't already.

## 2. Create the Gmail App Password (for sending emails)

1. Sign in as the sending account (e.g. `techpack@technosport.in`).
2. Turn on **2-Step Verification**: https://myaccount.google.com/security
3. Create an App Password named "Approval portal": https://myaccount.google.com/apppasswords
4. Copy the 16-character password.

If App Passwords isn't offered, your Google Workspace admin has restricted it. Ask them to allow it for this account.

## 3. Open Cloud Shell and get the code

1. Go to https://console.cloud.google.com and select the project.
2. Click the **>_** (Activate Cloud Shell) icon at the top right.
3. Run these commands one at a time. Replace the values in CAPITALS.

```bash
git clone -b claude/production-ready https://github.com/uloganathanj-sud/Approval-process.git
```

```bash
cd Approval-process
```

```bash
export PROJECT=gen-lang-client-0154775235 REGION=asia-south1
```

```bash
gcloud config set project $PROJECT
```

```bash
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com cloudscheduler.googleapis.com firestore.googleapis.com
```

If the repository is private, `git clone` asks you to sign in to GitHub. Use a personal access token as the password.

## 4. Store the secrets

```bash
printf 'PASTE-THE-16-CHAR-APP-PASSWORD' | gcloud secrets create smtp-pass --data-file=-
```

```bash
openssl rand -hex 24 | tr -d '\n' | gcloud secrets create cron-secret --data-file=-
```

## 5. Give the portal permission to use these services

```bash
export SA=$(gcloud projects describe $PROJECT --format='value(projectNumber)')-compute@developer.gserviceaccount.com
```

```bash
for ROLE in roles/datastore.user roles/storage.objectAdmin roles/firebaseauth.admin roles/secretmanager.secretAccessor; do gcloud projects add-iam-policy-binding $PROJECT --member=serviceAccount:$SA --role=$ROLE --condition=None; done
```

## 6. Deploy

Replace the admin email and the sending address. To add more admins, separate them with `;`.

```bash
gcloud run deploy approval-process --source . --region $REGION --allow-unauthenticated --set-env-vars "ALLOWED_DOMAINS=technosport.in,ADMIN_EMAILS=YOUR.EMAIL@technosport.in,SMTP_USER=techpack@technosport.in,MAIL_FROM=Techpack Portal <techpack@technosport.in>" --set-secrets "SMTP_PASS=smtp-pass:latest,CRON_SECRET=cron-secret:latest"
```

The first deploy takes 3–5 minutes. When it finishes, save the portal address and tell the app its own URL, so links in emails work:

```bash
export URL=$(gcloud run services describe approval-process --region $REGION --format='value(status.url)')
```

```bash
gcloud run services update approval-process --region $REGION --update-env-vars APP_URL=$URL
```

```bash
echo $URL
```

`--allow-unauthenticated` only means the page can be reached. Every page and API call still requires a company Google sign-in.

If your organization blocks public Cloud Run services, ask your Google Cloud admin to allow it for this service.

## 7. Allow sign-in from the portal address

In the Firebase console, go to **Authentication → Settings → Authorized domains → Add domain**. Paste the address from step 6 without `https://`, e.g. `approval-process-abc123-el.a.run.app`.

## 8. Daily SLA / overdue email (optional, recommended)

This sends the reminder emails at 9:30 AM IST, Monday to Saturday:

```bash
gcloud scheduler jobs create http sla-digest --location $REGION --schedule "30 9 * * 1-6" --time-zone Asia/Kolkata --uri "$URL/api/cron/sla-digest" --http-method POST --headers "Content-Type=application/json,x-cron-secret=$(gcloud secrets versions access latest --secret cron-secret)" --message-body '{}'
```

## 9. First sign-in and setup

1. Open the portal URL and click **Sign in with Google** with your admin account.
2. Open **Users** in the left menu and add everyone:
   - **Planner:** creates style intakes.
   - **Designer:** submits techpacks for the styles assigned to them.
   - **Department Head:** approves for their department. Pick the department.
   - **Team Member:** view only; can comment and be @mentioned.
3. Open **Dept Routing** and set, for each of the 8 departments:
   - the head approver's email,
   - the team members' emails, who get notified,
   - the SLA days.
4. Test with one dummy style from start to finish before telling the team.

People with an `@technosport.in` account who are not in Users can still sign in, but only to view and comment. To block that, add `ALLOW_UNLISTED_USERS=false` to the env vars.

---

## Updating after code changes

```bash
cd ~/Approval-process && git pull
```

```bash
gcloud run deploy approval-process --source . --region asia-south1
```

The env vars and secrets are kept between deploys.

## Running it on your own computer (for testing)

```bash
npm install
```

```bash
npm run dev:demo
```

Then open http://localhost:3000. This mode uses sample data (`@example.com` people) and an in-memory database, and the sign-in screen offers a **Developer login** to act as any sample user. Developer login is switched off automatically in production.

## Troubleshooting

| Problem | Fix |
|---|---|
| Sign-in popup closes with an "unauthorized domain" error | Step 7: add the portal domain in Firebase → Authentication → Authorized domains |
| "Only @technosport.in accounts can use this portal" | Sign in with your company account, or check `ALLOWED_DOMAINS` |
| Page shows "Something went wrong" | Check **Cloud Run → approval-process → Logs**. Missing permissions mean step 5 was skipped; "database not found" means step 1 (Firestore) was skipped |
| No emails arrive | The logs show `Email to … failed`. Check the App Password (step 2) and `SMTP_USER` |
| Uploads fail | Storage isn't enabled (step 1), or the bucket name differs. Set `STORAGE_BUCKET=<your bucket>` with `gcloud run services update … --update-env-vars` |

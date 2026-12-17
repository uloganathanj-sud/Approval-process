# Apps Script version: setup guide

This is the same portal (the Gemini design) running entirely on Google Workspace:

| Part | Where it lives |
|---|---|
| The website | A Google Apps Script web app |
| Data (styles, approvals, users, audit log…) | Tabs in one Google Sheet |
| Techpack PDFs and comment images | The folder "Approval Process Uploads" in Google Drive |
| Emails | Gmail, sent from the account that sets it up |
| Login | Automatic: whoever opens the link with their @technosport.in Google account |

There is no server to run, no Firebase and no billing. It takes about 15 minutes.

> **Which account should set it up?** It's best to use a shared company account (for example `techpack@technosport.in`). That account owns the Sheet and the files, sends all the emails, and is automatically the portal admin. If you use your own account, everything belongs to you instead.

---

## 1. Create the Sheet and the script

1. Sign in to Google as the setup account. Go to https://sheets.new to create a new Google Sheet, and name it **Approval Process Data**.
2. In the Sheet, click **Extensions → Apps Script**. A new tab opens.
3. **Code.gs:** delete everything in the editor and paste the whole contents of [`Code.gs`](Code.gs). In GitHub, open the file, click **Raw**, then select all (Ctrl+A) and copy (Ctrl+C).
4. **Index:** click **+** next to *Files* → **HTML** and name it `Index` (no `.html`; Apps Script adds it). Delete what's in it and paste the whole contents of [`Index.html`](Index.html). It's one big file (about 440 KB); that's normal, because it's the whole app.
5. **Manifest:**
   1. Click ⚙️ **Project Settings** and tick **Show "appsscript.json" manifest file in editor**.
   2. Go back to the editor, open `appsscript.json`, replace its contents with [`appsscript.json`](appsscript.json), and save.

   This sets the India time zone and the web app settings.
6. Click 💾 **Save**.

## 2. Run the one-time setup

1. In the toolbar's function dropdown, choose **setup**, then click **▶ Run**.
2. Google asks for permission. Click **Review permissions**, choose the account, then **Allow**.
   - If you see "Google hasn't verified this app", click **Advanced → Go to (project name)**. It's your own script.
3. The Sheet now has the tabs **Users, DepartmentRoles, Styles, AuditLog, Comments, Notifications**. Your Drive has a folder **Approval Process Uploads**.

## 3. Publish the web app

1. Click **Deploy → New deployment**.
2. Next to *Select type*, click ⚙️ and choose **Web app**.
3. Fill in the form:
   - **Description:** Approval Process
   - **Execute as:** **Me** (the setup account)
   - **Who has access:** **Anyone within technosport.in**
4. Click **Deploy**, then copy the **Web app URL** (it ends in `/exec`). This is the portal link for everyone.

## 4. First use

1. Open the link. You are the admin, because you set it up.
2. Open **Users** and add each person with their role:
   - **Planner:** adds styles (admins can add styles too).
   - Designers can also add styles; a style a designer adds is always assigned to them.
   - **Designer:** uploads techpacks for the styles assigned to them. Use the same name as in the Excel DESIGNER column (for example Santhosh, Amal, Eswar): imported styles are linked to the designer by that name.
   - **Department Head:** approves for one department. Pick the department.
   - **Team Member:** view only; can comment and be @mentioned.
3. Also add yourself with a role, for example Planner, if you will create styles.
4. Open **Dept Routing** and set, for each of the 8 approval steps (Design Dep, Quality, Pattern, Merch, BOM-Fabric, BOM-Trims, BOM-Packing, Approval - Anirudh):
   - the head's email,
   - the team members who should get alerts,
   - the SLA days.
5. Open **Color List** and paste the company colors, one per line (`NAVY BLUE, #1F2A44`, or just the name). When anyone types a color while adding a style or submitting a techpack, these come up in a dropdown. The list is kept in the **Colors** tab of the Sheet.
6. Test one dummy style from start to finish, then share the link with the team.

## 5. Bring in this year's styles from the Excel

1. Upload `PRE-PRODUCTION_TECHPACK_APPROVAL.xlsx` to Google Drive and open it with Google Sheets.
2. Right-click the **APPROVAL** tab, then **Copy to → Existing spreadsheet**, and pick the portal Sheet. Do the same for the **RE APPROVAL** tab.
3. In the Apps Script editor, choose **importFromExcelTabs** and click **▶ Run**. The log shows how many styles were added.

What the import does:
- It takes every year in the sheet (set the `IMPORT_YEAR` property to a year like `2026` to take only that year).
- One style per Style No. The latest row decides the status: Yes = Approved, No = Correction Needed, blank = still waiting. When all 8 steps (Design Dep to Approval - Anirudh) are Yes, or FINAL APPROVAL is Yes, the style is Ready for Production. The Final Approval (Sumit Sir) step is no longer used.
- The BAR letter becomes the version (A = V1, B = V2, …). Every Excel row is kept in the style's history.
- Running it again only adds Style Nos that are not in the portal yet. After the import you can delete the two copied tabs.

## 6. Daily reminder email (optional, recommended)

In the Apps Script editor, choose **installDailyDigest** and click **▶ Run** once. Every morning around 9 AM (except Sunday), it emails:
- each department whose styles are waiting longer than the SLA,
- each designer whose styles are past the deadline.

---

## Updating to a new version later

1. Paste the new `Code.gs` and/or `Index.html` over the old ones, and save.
2. Click **Deploy → Manage deployments**, then ✏️ (edit), then **Version: New version**, then **Deploy**.

The link stays the same.

## Optional settings

In **Project Settings → Script properties**, you can add:

| Property | Example | What it does |
|---|---|---|
| `ALLOWED_DOMAINS` | `technosport.in` | Which email domains may open the portal (the default is technosport.in) |
| `ADMIN_EMAILS` | `a@technosport.in, b@technosport.in` | Extra admins besides the setup account |
| `ALLOW_UNLISTED_USERS` | `false` | Block company accounts that aren't on the Users page (by default they can view and comment) |
| `SEND_EMAILS` | `false` | Turn off emails; in-app alerts still work |
| `IMPORT_YEAR` | `ALL` | Which year `importFromExcelTabs` brings in (`ALL` for every year) |

## Good to know

- **Don't edit the Sheet by hand** while people are using the portal; use the portal pages. You can read it, filter it, or download it any time; it's your backup.
- Gmail limit: about **1,500 emails a day** for a Workspace account, which is plenty for this.
- Uploaded techpacks are shared as "anyone at technosport.in with the link can view", so colleagues can open them. If your admin blocks link sharing, the files stay private to the setup account, and image previews still work inside the portal.
- Changing the design or the app: the page is built from the React code in this repository with `npm run build:gas`, which writes `apps-script/Index.html`. Ask Claude to make changes, rather than editing `Index.html` by hand.

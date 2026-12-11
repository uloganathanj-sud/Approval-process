# Approval Process: Techpack & Multi-Department Approval Portal

The portal tracks each garment style from style intake, through the techpack and the approvals of 8 departments in order (Design → Fabric → CAD → Pattern → Accessories → Production → Quality → Management), to Ready for Production. Along the way it keeps an audit log, supports comments with @mentions, sends email alerts and reports on SLAs.

- **Deploy:** see [DEPLOYMENT.md](DEPLOYMENT.md). It runs on Google Cloud Run with Firestore, Cloud Storage, Firebase Authentication and Gmail.
- **Try it locally:** run `npm install && npm run dev:demo`, then open http://localhost:3000. This uses sample data and the developer login.

## How it works

| Part | Where |
|---|---|
| React front end | `src/` |
| API server (Express): workflow rules and permission checks | `server.ts` |
| Google sign-in → verified session cookie | `server/auth.ts` |
| Database layer (Firestore in production, in-memory locally) | `server/store.ts` |
| File storage (Cloud Storage in production, `data/uploads` locally) | `server/files.ts` |
| Email (Gmail SMTP) | `server/mailer.ts` |
| Settings (environment variables) | `server/config.ts`, `.env.example` |

### Security model

- Who a user is comes only from a Google sign-in that the server verifies with Firebase. Only allowed company domains (`ALLOWED_DOMAINS`) can sign in.
- The server sets an httpOnly, SameSite=Strict session cookie. Cross-site and non-JSON write requests are rejected.
- Every permission is checked on the server:
  - only Planners create styles;
  - only the assigned Designer submits techpacks;
  - only the current department's Head can approve or request a correction, in pipeline order;
  - only admins manage users;
  - users see and change only their own notifications.
- Uploaded files are private and served only to signed-in users.
- Firestore and Storage rules deny all direct browser access. The server uses the Admin SDK.
- The developer login (`DEV_LOGIN`) cannot be turned on when `NODE_ENV=production`.

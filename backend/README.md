# Foundly backend

The deployable application uses Node.js and Express backed by MySQL and serves the front end from the same web service. This workspace also includes a PHP adapter in `php-api/` for local XAMPP development. Signed-in report and claim workflows use the API and database.

Each report receives a unique `itemCode` (`FD-YYYY-######` for found items and `LS-YYYY-######` for lost items). Existing SQLite reports are assigned a code the first time the adapter starts after this update.

## Requirements

- Node.js 20 or newer and npm, plus MySQL 8 or compatible, for the primary Express backend
- PHP with PDO SQLite for the local adapter (`C:\xampp\php\php.exe` on this computer)

## Local setup

### Connect the running prototype to XAMPP MariaDB and migrate SQLite data

The local PHP API defaults to SQLite at `backend/data/foundly.sqlite`. Use these steps to switch local development to XAMPP MariaDB and copy existing account, report, claim, and audit rows. The migration leaves SQLite unchanged and refuses to copy if any destination table already contains rows. Do not copy local accounts or real personal information into a public staging deployment.

1. Make a backup copy of `backend/data/foundly.sqlite` if it exists.
2. Open the XAMPP Control Panel and click **Start** beside **MySQL** (XAMPP's bundled database server is MariaDB).
3. Open `http://localhost/phpmyadmin` and import `backend/schema.sql`. This creates the `foundly` database and its tables.
4. In PowerShell at the project folder, copy the MariaDB config template:

   ```powershell
   Copy-Item backend/php-api/config.example.php backend/php-api/config.local.php
   ```

   Edit `config.local.php` and enter the MariaDB password for `root` if you have set one. Keep this local config private.
5. Run the migration from the project folder:

   ```powershell
   C:\xampp\php\php.exe backend\scripts\migrate-sqlite-to-mariadb.php
   ```

   It prints the row count copied from each table. If the SQLite database is empty, it completes with zero counts.
6. Check `http://127.0.0.1:3000/api/health`. It should report `"database":"connected"`. The website at `http://127.0.0.1:4173/` can then register and sign in against MariaDB.

If import says a table already exists, that is expected. If migration says a destination table is not empty, stop and inspect it—the script intentionally avoids duplicates. Keep the SQLite file as a backup until you confirm the MariaDB data is correct.

### Quick start on this computer

In PowerShell, run `./backend/start-local.ps1` from the workspace. It starts the PHP API on port 3000, serves the front end on port 4173, and checks the API health route. Then open `http://127.0.0.1:4173/`. The SQLite database and tables are created automatically on the first API request. This is a local development setup only.

### Node.js setup

From this directory, copy `.env.example` to `.env`, set a long random `JWT_SECRET`, and set the MySQL connection values. Create the database tables and install dependencies:

```powershell
npm install
npm run db:init
npm run dev
```

Create staff accounts from a local terminal with `npm run staff:create`. Public registration always creates a `member`; role changes are not available through the public API. Staff setup is an interactive local command.

The API listens on `http://127.0.0.1:3000`. Health check: `GET /api/health`.

## API

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | Public | Create a member (`name`, `email`, `password`, `privacyConsent: true`, optional `imageConsent`) |
| POST | `/api/auth/login` | Public | Sign in; returns bearer token and user |
| GET | `/api/auth/me` | Signed in | Read current account |
| GET | `/api/reports?type=found&q=&category=` | Public | Search public listings |
| GET | `/api/reports/mine` | Signed in | List own reports |
| POST | `/api/reports` | Signed in | Create lost/found report (`type`, `category`, `title`, `location`, `date`, optional `description`) |
| PATCH | `/api/reports/:id/status` | Staff/admin | Update report status |
| DELETE | `/api/reports/:id` | Owner | Remove own open or under-review report |
| GET | `/api/claims/mine` | Signed in | List own claims and staff notes |
| GET | `/api/claims/queue` | Staff/admin | Review queue (includes claimant contact details) |
| POST | `/api/claims` | Signed in | Claim a found report (`reportId`, `ownershipDetails`) |
| PATCH | `/api/claims/:id/review` | Staff/admin | Review claim (`status`, optional `note`) |

For protected routes, send `Authorization: Bearer <token>`. Claims and reports are kept private to their owner, except staff review access. Public search never returns claimant or reporter account details. The schema records consent time, optional photo-analysis consent, and audit events. Images and AI matching are intentionally not implemented yet; there is no private upload storage or matching service in this first backend slice. Image matching must remain advisory and must not decide ownership or item release.

## Before using real campus data

## Staging deployment on Railway

The Express service serves both the front end and `/api` routes from one origin. The root `package.json` builds the backend dependencies, and `railway.toml` starts the service, initializes the MySQL schema, and uses `/api/health` as its health check. Railway configuration supports build/deploy commands and health checks in a service config file ([Railway config-as-code documentation](https://docs.railway.com/config-as-code)).

1. Push the project to a GitHub repository that your Railway account can access. Deploy only a clean staging database; do not deploy `config.local.php`, `.env`, SQLite files, real user accounts, or real claim information.
2. In Railway, create a project from that repository and add a MySQL service.
3. Keep the application service root directory at the repository root and use `/railway.toml` as its configuration file.
4. Add service variables: `NODE_ENV=production`, `JWT_SECRET` set to a new random secret of at least 32 characters, `DB_NAME=foundly`, and references from the MySQL service for `DB_HOST`, `DB_PORT`, `DB_USER`, and `DB_PASSWORD`. `DB_NAME` must match the database created by `schema.sql`. Railway’s MySQL service supplies connection variables and remains private to the project by default ([Railway MySQL documentation](https://docs.railway.com/databases/mysql)). Railway injects `PORT` for the web service.
5. Deploy and open the generated service URL. Confirm `/api/health` reports a connected database, then use fictional accounts to check the public pages and workflows. Create staff accounts using the local interactive script only after connecting an authorized environment; never expose an admin credential in this repository.

The Railway Free plan has a monthly usage allowance and services can sleep when idle; the Hobby plan currently starts at $5/month with included usage, with additional usage charges possible ([Railway plan details](https://docs.railway.com/pricing/plans)). Review the live plan and usage settings in the account before deploying. This configuration is for a class staging demonstration, not approval to collect real campus data.

Before institutional production use, obtain approval for the privacy notice, campus responsibilities, retention schedule, staff workflow, hosting, and security controls. Image upload, AI matching, notifications, email recovery, and full rubric testing remain outstanding.

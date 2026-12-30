# Outflow backend

A small API for a personal expense tracker. Built with Express, TypeScript, PostgreSQL and Prisma. Users sign in with Google. All amounts are whole rupiah (IDR).

The commands below are for Windows PowerShell. Run them in the project folder.

## 1. Install the programs

1. **Node.js**: install the LTS version (24.11 or newer) from <https://nodejs.org>. Check it with `node -v`.
2. **PostgreSQL** (18 or 19): install it from <https://www.postgresql.org/download/>.
   - Choose a password with only letters and numbers, and remember it.
   - Keep the port `5432`.
   - You can skip Stack Builder at the end.

PostgreSQL then runs in the background and starts with your computer. You do not need to create a database; step 4 does that.

## 2. Get a Google client ID

1. Open <https://console.cloud.google.com> and create a project.
2. Search for **Google Auth Platform** and complete the setup: an app name, your email, and **External** as the audience.
3. While the app is in testing mode, open **Audience** and add your own Google account under **Test users**.
4. Open **Clients**, choose **Create client**, and select **Web application**.
5. Under **Authorized JavaScript origins**, add these three addresses:
   - `http://localhost`
   - `http://localhost:3000` (the test page)
   - `http://localhost:5173` (your React app later)
6. Create it and copy the **Client ID**. It ends in `.apps.googleusercontent.com`. You do not need the client secret.

Changes in Google's settings can take a few minutes to work.

## 3. Create your .env file

```powershell
npm install
Copy-Item .env.example .env
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Open `.env` and fill in:

| Name | Value |
|---|---|
| `DATABASE_URL` | Replace `YOUR_PASSWORD` with your PostgreSQL password |
| `JWT_SECRET` | The long text printed by the last command |
| `GOOGLE_CLIENT_ID` | Your client ID from step 2 |
| `FRONTEND_URL` | The only website that may call this API from a browser |

Never share or commit `.env`.

## 4. Create the database and start

```powershell
npm run db:migrate
npm run dev
```

You should see `Database connected. Server running at http://localhost:3000`.

## 5. Sign in and call the API

1. Open <http://localhost:3000/test-login.html> and sign in with Google.
2. Click **Copy JWT**.
3. In a second PowerShell window, paste your JWT between the quotes:

```powershell
$headers = @{ Authorization = "Bearer PASTE_YOUR_JWT_HERE" }
$api = "http://localhost:3000/api"

# My profile
(Invoke-RestMethod "$api/auth/me" -Headers $headers).data

# Create
$body = '{ "merchant": "Kopi Kenangan", "amount": 25000, "date": "2026-12-30", "category": "FOOD_BEVERAGE" }'
$new = (Invoke-RestMethod "$api/transactions" -Method Post -Headers $headers -ContentType "application/json" -Body $body).data
$new

# Get one, list, and filter
(Invoke-RestMethod "$api/transactions/$($new.id)" -Headers $headers).data
(Invoke-RestMethod "$api/transactions" -Headers $headers).data
(Invoke-RestMethod "$api/transactions?category=FOOD_BEVERAGE&search=kopi" -Headers $headers).data

# Update
(Invoke-RestMethod "$api/transactions/$($new.id)" -Method Patch -Headers $headers -ContentType "application/json" -Body '{ "amount": 30000 }').data

# Dashboard numbers
(Invoke-RestMethod "$api/summary" -Headers $headers).data | ConvertTo-Json -Depth 5

# Delete (prints nothing when it works)
Invoke-RestMethod "$api/transactions/$($new.id)" -Method Delete -Headers $headers
```

## Endpoints

Every endpoint except sign-in needs the header `Authorization: Bearer <token>`.

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/auth/google` | Sign in with `{ "idToken": "..." }` |
| GET | `/api/auth/me` | Get my profile |
| GET | `/api/transactions` | List my transactions |
| GET | `/api/transactions/:id` | Get one |
| POST | `/api/transactions` | Create |
| PATCH | `/api/transactions/:id` | Update; send only the fields to change |
| DELETE | `/api/transactions/:id` | Delete |
| GET | `/api/summary` | Get all dashboard numbers |

**Transaction fields**

- `merchant`: required text
- `description`: optional text
- `amount`: whole number from 1 to 2147483647
- `date`: `YYYY-MM-DD`
- `category`: `FOOD_BEVERAGE`, `TRANSPORTATION`, `SHOPPING`, `ENTERTAINMENT`, `BILLS_UTILITIES`, `HEALTHCARE`, `EDUCATION`, `TRAVEL` or `OTHER`

Any other field, including `source`, returns 400.

**List options**: `category`, `from`, `to`, `search`, `sortBy` (`date` or `amount`), `order` (`asc` or `desc`). Leave an option out instead of sending it empty.

**Summary**: `thisMonth` and `lastMonth` are numbers. `byCategory` is a list of `{ category, total }` with all 9 categories. `monthly` is a list of `{ month, total }`, oldest first. `recent` holds the 5 newest transactions by date.

**Responses**: success is `{ "data": ... }`. An error is `{ "error": { "message": "...", "details": [] } }`. For bad input, `details` lists each `field` and `message`.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Start the server and restart it when code changes |
| `npm test` | Run all tests |
| `npm run build` | Build into `dist/` |
| `npm start` | Run the built version |
| `npm run db:migrate` | Update the database after you change `prisma/schema.prisma` |
| `npm run db:studio` | See and edit your data in the browser |

Tests use a separate database named `outflow_test` on the same PostgreSQL server. It is created automatically and emptied on every run. Your real `outflow` database is never touched.

## Problems

| Message | What to do |
|---|---|
| `problem with environment variables` | Fill in the names it lists in `.env` |
| `could not connect to the database` | Check that PostgreSQL is running (Windows **Services** app), check the password, and run `npm run db:migrate` |
| `Cannot start on port 3000` | Stop the other program, or change `PORT` in `.env` and add the new address in Google's settings |
| Google button missing, or `origin is not allowed` | Check the JavaScript origins in step 2, then wait a few minutes |
| `Vitest failed to find the runner` | Your terminal opened the folder with a small drive letter. Run `cd` with the full path and a capital letter, such as `cd "D:\..."` |
| `npm audit` warns about `mysql2` | It is only part of Prisma's command-line tool and this app does not use MySQL. Do not run `npm audit fix --force`; it installs a different major version of Prisma |

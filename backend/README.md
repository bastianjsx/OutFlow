# Outflow backend

A small API for a personal expense tracker. Built with Express, TypeScript, PostgreSQL and Prisma. Users sign in with Google and can import receipts from Gmail. The website is in [frontend](../frontend/README.md). Transactions are always in whole rupiah (IDR).

The commands below are for Windows PowerShell. Run them in the `backend` folder.

## 1. Install the programs

1. **Node.js**: install the LTS version (24.11 or newer) from <https://nodejs.org>. Check it with `node -v`.
2. **PostgreSQL** (18 or 19): install it from <https://www.postgresql.org/download/>.
   - Choose a password with only letters and numbers, and remember it.
   - Keep the port `5432`.
   - You can skip Stack Builder at the end.

PostgreSQL then runs in the background and starts with your computer. You do not need to create a database; step 5 does that.

## 2. Get a Google client ID

1. Open <https://console.cloud.google.com> and create a project.
2. Search for **Google Auth Platform** and complete the setup: an app name, your email, and **External** as the audience.
3. While the app is in testing mode, open **Audience** and add your own Google account under **Test users**.
4. Open **Clients**, choose **Create client**, and select **Web application**.
5. Under **Authorized JavaScript origins**, add these two addresses:
   - `http://localhost`
   - `http://localhost:5173` (the website)
6. Create it and copy the **Client ID**. It ends in `.apps.googleusercontent.com`. You do not need the client secret.

Changes in Google's settings can take a few minutes to work.

## 3. Create a second Google project for Gmail

Use a **separate** project. Disconnecting Gmail removes every permission of its project, so sharing one with sign-in would also remove the sign-in permission.

These steps use Google's **Personal mode**: only for yourself, without verification, and without the 7-day limit of test apps.

1. Sign in to Google with **the Gmail account that receives your receipts**. In Personal mode, only the account that creates the project can connect.
2. Open <https://console.cloud.google.com/auth/overview/personal> and create a new project there. Personal mode is permanent for that project.
3. Choose **Web application** and add this **Authorized redirect URI**, exactly:
   `http://localhost:3000/api/gmail/callback`
4. Copy the **Client ID** and **Client secret** immediately. Google does not show the full secret again.
5. With this project selected, open <https://console.cloud.google.com/apis/library/gmail.googleapis.com> and click **Enable**.

**If other people must test it:** use a normal project with audience **External** in **Testing** mode, and add them as test users (at most 100). Their Gmail connection then expires after 7 days.

**Before a public launch:** `gmail.readonly` is a restricted scope. Google requires verification and a security assessment at least every 12 months. Read [Google's requirements](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification) and its [approved uses of Gmail data](https://developers.google.com/workspace/workspace-api-user-data-developer-policy) first.

## 4. Create your .env file

```powershell
npm install
Copy-Item .env.example .env
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Open `.env` and fill in:

| Name | Value |
|---|---|
| `DATABASE_URL` | Replace `YOUR_PASSWORD` with your PostgreSQL password |
| `JWT_SECRET` | The long text printed by the first `node` command |
| `GOOGLE_CLIENT_ID` | Your client ID from step 2 |
| `FRONTEND_URL` | The only website that may call this API from a browser |
| `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET` | From step 3 |
| `GMAIL_REDIRECT_URI` | The same address as in step 3 |
| `GMAIL_RESULT_URL` | Where the browser goes after connecting Gmail. For the website: `http://localhost:5173/settings?tab=email` |
| `GMAIL_TOKEN_KEY` | The text printed by the second `node` command |
| `GMAIL_SYNC_DAYS`, `GMAIL_SYNC_MAX_MESSAGES` | Optional: how far back the first sync looks (90), and the most new emails in one sync (200) |

Never share or commit `.env`.

## 5. Create the database and start

```powershell
npm run db:migrate
npm run dev
```

You should see `Database connected. Server running at http://localhost:3000`.

## 6. Sign in and call the API

Normally you use the [website](../frontend/README.md). To call the API yourself:

1. Sign in on the website, press F12 and open **Console**. If the browser asks, type `allow pasting`.
2. Run `copy(localStorage.getItem("outflow-token"))`. This copies your JWT. Keep it secret: it gives access to your account for 7 days.
3. In a second PowerShell window, paste it between the quotes:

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
(Invoke-RestMethod "$api/transactions" -Headers $headers).data.items
(Invoke-RestMethod "$api/transactions?category=FOOD_BEVERAGE&search=kopi" -Headers $headers).data.items

# Update
(Invoke-RestMethod "$api/transactions/$($new.id)" -Method Patch -Headers $headers -ContentType "application/json" -Body '{ "amount": 30000 }').data

# Dashboard numbers
(Invoke-RestMethod "$api/summary" -Headers $headers).data | ConvertTo-Json -Depth 5

# Delete (prints nothing when it works)
Invoke-RestMethod "$api/transactions/$($new.id)" -Method Delete -Headers $headers
```

## 7. Import receipts from Gmail

On the website, open **Settings**, then **Email Integration**. Click **Connect Gmail**, approve access, and click **Sync now**. Then check what it found under **Receipts**.

A sync reads fewer than 100 emails per minute because of Google's limit, so 200 emails take a little more than 2 minutes.

**Automatic sync:** on Vercel, a cron job (`vercel.json`) starts a sync for every connected user once a day, between 05:00 and 06:00 in Jakarta. It only works when `CRON_SECRET` is set. The same job confirms receipts that waited 7 days for your review, counted from the import. Possible duplicates and receipts with missing details keep waiting. Without the cron job, such as on your own computer, nothing is confirmed automatically.

## Endpoints

Every endpoint except the two sign-ins and the Gmail callback needs the header `Authorization: Bearer <token>`.

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/auth/google` | Sign in with `{ "idToken": "..." }` |
| POST | `/api/auth/demo` | Sign in as a new demo user with made-up data. It is deleted after a day; at most 100 exist at the same time |
| GET | `/api/auth/me` | Get my profile |
| GET | `/api/transactions` | List my transactions |
| GET | `/api/transactions/export` | Every matching transaction at once, for a file. The list options without `page` and `pageSize` |
| GET | `/api/transactions/payment-methods` | The payment sources I use, for the filter |
| GET | `/api/transactions/:id` | Get one |
| POST | `/api/transactions` | Create |
| PATCH | `/api/transactions/:id` | Update; send only the fields to change |
| DELETE | `/api/transactions/:id` | Delete |
| POST | `/api/transactions/:id/restore` | Undo deleting, also the link to its receipt. Possible for a day; after that the data is really gone |
| GET | `/api/summary` | Get all dashboard numbers. Optional: `month`, such as `2026-11` |
| GET | `/api/gmail/connect` | Get the Google page address as `{ "url": "..." }` |
| GET | `/api/gmail/callback` | Google sends the browser here. Do not call it yourself |
| GET | `/api/gmail/status` | `NOT_CONNECTED`, `CONNECTED` or `NEEDS_RECONNECT`, with email and last sync |
| DELETE | `/api/gmail/disconnect` | Remove Gmail access |
| POST | `/api/gmail/sync` | Start a sync. Returns 202 |
| GET | `/api/gmail/sync-status` | The latest sync, or `null` |
| GET | `/api/cron/sync` | Daily automatic sync. Needs `Authorization: Bearer <CRON_SECRET>` instead of a user token |
| GET | `/api/gmail/receipts` | List receipts: `status`, `order` by date (`asc` or `desc`), `page`, `pageSize` (at most 100) |
| GET | `/api/gmail/receipts/:id` | Get one receipt |
| PATCH | `/api/gmail/receipts/:id` | Correct a receipt before confirming |
| POST | `/api/gmail/receipts/read-again` | Read emails again, for example after the reading rules changed. Corrects waiting receipts, and the category of transactions from confirmed ones. What you changed yourself stays the same. Returns 202 |
| POST | `/api/gmail/receipts/confirm` | Confirm many: `{ "ids": [...] }` (at most 500) or `{ "all": true }`. Returns `{ confirmed, left }`; `left` still need your review |
| POST | `/api/gmail/receipts/:id/confirm` | Create the transaction. Returns `{ receipt, transaction }` |
| POST | `/api/gmail/receipts/:id/reject` | Reject it |
| POST | `/api/gmail/receipts/:id/undo-reject` | Let it wait for review again |

**Transaction fields**

- `merchant`: required text
- `description`: optional text
- `amount`: whole number from 1 to 2147483647
- `date`: `YYYY-MM-DD`
- `isExcluded`: optional, `true` keeps it out of every total
- `paymentMethod`: optional text, where the money came from, such as `OVO` or `BCA`. Filled in from the receipt when the email says it. The names are in `src/services/gmail/paymentSource.ts`
- `category`: `FOOD_BEVERAGE`, `GROCERIES`, `TRANSPORTATION`, `SHOPPING`, `ENTERTAINMENT`, `LIFESTYLE`, `BILLS_UTILITIES`, `HEALTHCARE`, `EDUCATION`, `TRAVEL`, `OTHER`, or one that is not spending: `INCOME`, `TOP_UP` (to an e-wallet), `TRANSFER` (bank transfers), `STEAM` (left out on purpose)

Any other field, including `source`, returns 400.

**List options**: `category`, `paymentMethod` (capitals do not matter), `withoutPaymentMethod=true` (only where it is empty), `from`, `to`, `search`, `sortBy` (`date` or `amount`), `order` (`asc` or `desc`), `page`, `pageSize` (at most 100). Leave an option out instead of sending it empty.

**List response**: `{ items, days, page, pageSize, total, totals }`. `days` is the spending for each day on this page, as `{ date, spending }`; it is empty when sorted by amount. `totals` has `spending`, `income` and `largestSpending` for all matching transactions, not only this page.

**Summary**: with `month`, that month takes the place of this month in every number except `recent`, and the month before it takes the place of last month. `firstMonth` is the month of your oldest transaction, or `null`. `thisMonth` and `lastMonth` are your spending. `lastMonthSoFar` is last month up to the same day as today. `INCOME`, `TOP_UP`, `TRANSFER`, `STEAM` and transactions with `isExcluded` are not included; `incomeThisMonth` is your income. `byCategory` is a list of `{ category, total }` with the 11 spending categories for this month, and `byCategoryLastMonth` is the same for last month. `byPaymentMethod` is a list of `{ paymentMethod, total }` for this month, largest first; `null` means not filled in. `monthly` is a list of `{ month, total }`, oldest first. `recent` holds the 5 newest transactions by date.

**Responses**: success is `{ "data": ... }`. An error is `{ "error": { "message": "...", "details": [] } }`. For bad input, `details` lists each `field` and `message`.

## How Gmail import works

**Connecting from your frontend:** call `/api/gmail/connect` with the JWT and `credentials: "include"`, then open the returned `url` in the same browser. This needs the frontend and API on the same site. The website does this by passing `/api` on to the backend. Afterwards the browser goes to `GMAIL_RESULT_URL` with `?gmail=` and one of these: `connected`, `cancelled`, `invalid_state` (started more than 10 minutes ago, already used, or another browser), `missing_permission`, `missing_refresh_token`, `gmail_api_disabled`, `failed`.

**Receipt status**

- `PENDING_REVIEW`: waiting for you. It is not in your totals yet.
- `CONFIRMED`: a transaction was created. Change it with the normal transaction endpoints.
- `REJECTED`: you refused it.
- `SKIPPED`: not a completed purchase. `skipReason` says why. Only shown with `?status=SKIPPED`.
- `FAILED`: the email could not be read.

No email is imported twice, whatever its status.

**Fields you can correct:** `merchant`, `description`, `amount`, `currency`, `amountIdr`, `date`, `category`.

**Foreign currency:** `amount` and `currency` keep the original. Before confirming, set `amountIdr` to the rupiah you paid. The transaction uses that number.

**Flags** tell you what to check:

| Flag | Meaning |
|---|---|
| `MISSING_AMOUNT`, `MISSING_CURRENCY` | Not found. Fill it in before confirming |
| `AMBIGUOUS_TOTAL` | Several possible totals |
| `AMBIGUOUS_CURRENCY` | For example `$`, which can be USD, SGD or AUD |
| `AMBIGUOUS_DATE` | Several possible dates, or a date in the future |
| `DATE_FROM_EMAIL` | No date found, so this is the day the email arrived |
| `MERCHANT_FROM_SENDER` | No merchant found, so this is the sender |
| `UNCERTAIN_CATEGORY` | Saved as `OTHER` |
| `DETAILS_IN_ATTACHMENT` | The amount is probably in a PDF or image, which is not read. Only the GoPay e-statement is |
| `POSSIBLE_DUPLICATE` | See `duplicateReceiptId` and `duplicateTransactionId`. You decide |

**Sync `errorCode`**

| Code | Meaning |
|---|---|
| `LIMIT_REACHED` | More emails are waiting. Sync again |
| `READ_AGAIN_LIMIT_REACHED` | More receipts are waiting to be read again. Read again once more |
| `SOME_MESSAGES_NOT_READ` | Temporary problem. The next sync tries them again |
| `NEEDS_RECONNECT` | Access expired or was removed. Connect Gmail again |
| `GOOGLE_UNAVAILABLE`, `TEMPORARY` | Google did not answer. Try again later |
| `GMAIL_API_DISABLED` | Enable the Gmail API, step 3 |
| `DISCONNECTED`, `SERVER_RESTARTED` | The sync was interrupted. Start a new one |
| `GOOGLE_ERROR`, `UNEXPECTED` | Look at the server log |

In a sync, `foundCount` counts new emails only and `skippedCount` counts emails that are not purchases.

**Privacy:** the backend saves the sender, subject and extracted fields, but never the email body. The Gmail token is encrypted. Links and remote images are never opened. The only attachments it opens are PDFs with "GoPay" in their name, and it does not save the file.

**Bank emails:** BCA's "Internet Transaction Journal" is included. When the bank calls it a transfer, the category is `TRANSFER`, also to another person. A virtual account of an e-wallet is `TOP_UP`. QRIS payments, and virtual accounts of a shop that the rules know, are normal purchases. Add other banks to `BANK_EMAILS` in `src/config/gmail.ts`.

**GoPay e-statement:** a PDF with "GoPay" in its name, such as `GoPay Transaction History.pdf`, gives one receipt for each expense (`statementLine`). The text before the first comma is the merchant and the rest is the description. Top-ups, cashbacks and other money in are ignored; a statement with nothing else is `SKIPPED` with `NO_EXPENSES`. A transaction that was in an earlier statement is left out, by its GoPay ID; when nothing is left, the email is `SKIPPED` with `ALREADY_IMPORTED`. **Read again** does not change these receipts. The code is in `src/services/gmail/gopayStatement.ts`.

**Remembered categories:** when you correct the category of a receipt, or of a transaction that came from one, later emails from the same shop get your category (`CategoryChoice`). The shop name must be the same, except for capitals and punctuation. A choice only replaces the category that the rules found that time, so correcting a Grab ride does not change Grab food. Choosing the found category again removes the choice.

**Where to change things:** the search words are in `src/config/gmail.ts`. After changing them, disconnect and connect Gmail again. Otherwise the next sync only looks at new emails, not at the last 90 days. The reading rules are in `src/services/gmail/extractReceipt.ts`. After changing them, click **Read again** under **Email Integration** to correct the receipts that still wait, and the category of confirmed ones that were `OTHER` or that belong in a newer category (`NEWER_CATEGORIES` in `syncService.ts`). To use another extractor, implement `ReceiptExtractor` and change one line in `syncService.ts`.

**Online database:** Vercel runs several copies of the backend at the same time, and each one needs database connections. With Supabase, set `DATABASE_URL` to the **Transaction pooler** address (port 6543) and `DIRECT_URL` to the **Session pooler** address (port 5432). With only port 5432, requests can fail with "Something went wrong" when the connections run out.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Start the server and restart it when code changes |
| `npm test` | Run all tests |
| `npm run build` | Build into `dist/` |
| `npm start` | Run the built version |
| `npm run db:migrate` | Update the database after you change `prisma/schema.prisma` |
| `npm run db:deploy` | Create or update the tables on a real server. It never deletes data by itself |
| `npm run db:studio` | See and edit your data in the browser |

Tests use a separate database named `outflow_test` on the same PostgreSQL server. It is created automatically and emptied on every run. Your real `outflow` database is never touched.

## Problems

| Message | What to do |
|---|---|
| `problem with environment variables` | Fill in the names it lists in `.env` |
| `could not connect to the database` | Check that PostgreSQL is running (Windows **Services** app), check the password, and run `npm run db:migrate` |
| `Cannot start on port 3000` | Stop the other program, or change `PORT` in `.env` and add the new address in Google's settings |
| Google button missing, or `origin is not allowed` | Check the JavaScript origins in step 2, then wait a few minutes |
| Google shows `redirect_uri_mismatch` | The redirect address in Google and `GMAIL_REDIRECT_URI` must be exactly the same |
| Google shows `client_user_mismatch` | Choose the Google account that created the Personal mode project |
| `Vitest failed to find the runner` | Your terminal opened the folder with a small drive letter. Run `cd` with the full path and a capital letter, such as `cd "D:\..."` |
| `npm audit` warns about `mysql2`, `effect` or `domutils` | The first two are only used by Prisma's command-line tool. `domutils` comes with the email reader, which does not use the parts with the problem. Do not run `npm audit fix --force`; it installs other major versions that do not work with this code |

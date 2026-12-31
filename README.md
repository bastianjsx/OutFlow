# Outflow - Personal Expense Tracker

A full-stack web application that shows where your money goes each month. You can add transactions yourself, or let Outflow find receipts in your Gmail, read them and turn them into expenses after you check them.

**Live site: [outflow-bas.vercel.app](https://outflow-bas.vercel.app)**. Click **Try the demo** to look around with made-up data. You do not need an account.

![The Outflow dashboard with monthly totals, a spending chart, receipts to review and recent transactions](assets/dashboard.png)

## Table of Contents

- [Architecture](#architecture)
- [Tech Stack](#tech-stack)
- [Features](#features)
- [How a receipt becomes an expense](#how-a-receipt-becomes-an-expense)
- [Project Structure](#project-structure)
- [Prerequisites](#prerequisites)
- [Environment Variables](#environment-variables)
- [Getting Started](#getting-started)
- [Deployment](#deployment)
- [Security](#security)
- [API Documentation](#api-documentation)
- [Database Schema](#database-schema)
- [Limits](#limits)
- [License](#license)

## Architecture

Outflow has two parts, a website and an API, which are deployed separately on Vercel. The data is in a PostgreSQL database on Supabase.

```mermaid
flowchart TD
    U[Browser] --> F["Frontend (Next.js)<br/>Port 5173"]
    F -->|"/api requests"| B["Backend (Express)<br/>Port 3000"]
    B --> D[("PostgreSQL<br/>(Supabase)")]
    B --> G[Google Sign-In and Gmail API]
    C[Vercel Cron, once a day] --> B
```

The ports are for running it on your own computer. The browser only talks to the website, which passes every request for `/api` on to the backend.

## Tech Stack

### Frontend

| Technology | Purpose |
|---|---|
| Next.js 16 | React framework with App Router |
| React 19 | User interface |
| TypeScript | Type-safe code |
| Tailwind CSS 4 | Styling |
| shadcn/ui and Base UI | Interface components |
| Recharts | Charts |
| next-themes | Light and dark mode |
| Sonner | Short messages, such as the one with **Undo** |
| write-excel-file | Export to Excel |

### Backend

| Technology | Purpose |
|---|---|
| Node.js 24 and TypeScript | Runtime and language |
| Express 5 | API server |
| Prisma 7 | Database access and migrations |
| PostgreSQL | Database |
| Zod 4 | Checks all input and environment variables |
| jsonwebtoken | Sign-in tokens (JWT) |
| Vitest and Supertest | Automated tests |

### Email Integration

| Technology | Purpose |
|---|---|
| Google Sign-In | Sign in without a password |
| Gmail API | Find and read receipt emails, read-only |
| html-to-text | Turn an email into plain text that the rules can read |

### Hosting

| Technology | Purpose |
|---|---|
| Vercel | Hosts the website and the API |
| Vercel Cron | Starts the daily sync |
| Supabase | Hosts the PostgreSQL database |

## Features

### Core Finance

- **Dashboard** - Spending this month compared with last month, income, the top category, and a chart of the last 6 months
- **Transactions** - Add, edit, delete, search, filter and sort, grouped by day. Amounts are in rupiah
- **Payment sources** - See and filter by how you paid, such as BCA, OVO or GoPay
- **Analytics** - Spending per category, compared with last month, and per payment source
- **Export** - Save your transactions as an Excel or CSV file

### Smart Features

- **Receipts from Gmail** - Finds receipt emails and reads the shop, amount, date, category and payment source
- **Review** - Check receipts one by one or confirm many at once. What you do not review within 7 days is confirmed automatically, except possible duplicates and receipts with missing details
- **Remembered corrections** - Correct the category of a shop once, and later receipts from that shop get the same one
- **Duplicate warning** - Shows both purchases side by side, so you can decide
- **Daily sync** - Collects new receipts every morning
- **Honest totals** - Income, e-wallet top-ups and bank transfers do not count as spending. Neither do Steam purchases and transactions you mark as "Don't count"

### System

- **Demo mode** - Try everything except connecting Gmail, with made-up data that is deleted after a day
- **Undo** - Bring back a transaction you just deleted or a receipt you just rejected
- **Quick search** - Press Ctrl+K to open a page, a recent transaction, or change the theme
- **Light and dark mode** - Choose one, or follow your device

## How a receipt becomes an expense

```mermaid
flowchart LR
    A[Receipt email in Gmail] --> B[Outflow reads shop, amount and date]
    B --> C[You check and correct it]
    C -->|Confirm| D[Saved as a transaction]
    C -->|Reject| E[Not counted]
    B -->|Not reviewed for 7 days| D
```

Emails are read with fixed rules, not with AI. When something is missing or unclear, such as two different totals or a possible duplicate, Outflow shows a warning instead of guessing silently.

## Project Structure

```
Outflow/
  assets/                     # Pictures for this page
  backend/                    # Express API
    prisma/
      schema.prisma           # Database schema (8 models)
      migrations/             # Database changes, in order
    src/
      app.ts                  # Express app and routes
      server.ts               # Starts the API on your own computer
      config/                 # Environment variables, database, Gmail search words
      middleware/             # Sign-in check and error handling
      routes/                 # Endpoints and input checks
        auth.ts               # Google sign-in, demo and profile
        transactions.ts       # Transactions, filters and export
        summary.ts            # Dashboard and analytics numbers
        gmail.ts              # Gmail connection, sync and receipts
        cron.ts               # Daily sync
      services/               # The work behind each endpoint
        gmail/                # Reading emails, categories, payment sources, duplicates
    tests/                    # Automated tests
    vercel.json               # Hosting settings and daily schedule
  frontend/                   # Next.js website
    public/logos/             # Logos of known shops
    src/
      app/
        (auth)/sign-in/       # Sign-in page
        (dashboard)/
          dashboard/          # Monthly overview
          transactions/       # Transaction list
          receipts/           # Receipt list and review page
          analytics/          # Spending charts
          settings/           # Settings, with the Gmail connection
      components/             # Parts of the pages
      hooks/                  # Shared React hooks
      lib/                    # API calls, types, filters, formatting and export
```

## Prerequisites

- Node.js 24 (24.11 or newer)
- pnpm 10, for the frontend
- PostgreSQL 18 or 19
- A Google Cloud project for signing in
- A second Google Cloud project with the Gmail API enabled, for reading receipts

The [backend guide](backend/README.md) explains how to create both Google projects.

## Environment Variables

Never share or commit these files. The `.env.example` file in each folder explains every value.

### Backend (`backend/.env`)

```bash
PORT=3000

# Database
DATABASE_URL="postgresql://postgres:YOUR_PASSWORD@localhost:5432/outflow"
DIRECT_URL=                   # Only online with Supabase, see Deployment

# Sign-in
JWT_SECRET=your-random-secret # At least 32 characters
GOOGLE_CLIENT_ID=your-sign-in-client-id

# Website
FRONTEND_URL=http://localhost:5173

# Gmail
GMAIL_CLIENT_ID=your-gmail-client-id
GMAIL_CLIENT_SECRET=your-gmail-client-secret
GMAIL_REDIRECT_URI=http://localhost:3000/api/gmail/callback
GMAIL_RESULT_URL=http://localhost:5173/settings?tab=email
GMAIL_TOKEN_KEY=your-encryption-key # 64 hexadecimal characters
GMAIL_SYNC_DAYS=90            # How far back the first sync looks
GMAIL_SYNC_MAX_MESSAGES=200   # Most new emails in one sync

# Daily sync, only online
CRON_SECRET=
```

### Frontend (`frontend/.env.local`)

```bash
BACKEND_URL=http://localhost:3000
NEXT_PUBLIC_GOOGLE_CLIENT_ID=your-sign-in-client-id # Same as GOOGLE_CLIENT_ID
```

## Getting Started

The commands are for Windows PowerShell. Start each part in its own terminal, from the main folder.

### 1. Backend

```powershell
cd backend
npm install
Copy-Item .env.example .env
```

Fill in `.env`, then create the database and start the API:

```powershell
npm run db:migrate
npm run dev
```

### 2. Frontend

```powershell
cd frontend
pnpm install
Copy-Item .env.example .env.local
```

Fill in `.env.local`, then start the website:

```powershell
pnpm dev
```

Open <http://localhost:5173>.

### 3. Tests

```powershell
cd backend
npm test
```

The tests use their own database, so your data is never touched.

For more detail and solutions to common problems, see the [backend guide](backend/README.md) and the [frontend guide](frontend/README.md).

## Deployment

The website and the API are two Vercel projects made from this repository, with `frontend` and `backend` as their root folders. Each push to `main` deploys both. The backend also updates the database tables while it builds.

With Supabase, the backend needs two database addresses:

| Variable | Supabase address | Used for |
|---|---|---|
| `DATABASE_URL` | Transaction pooler, port 6543 | The running API |
| `DIRECT_URL` | Session pooler, port 5432 | Updating the tables |

The daily sync only works when `CRON_SECRET` is set.

## Security

| Layer | Implementation | Protects against |
|---|---|---|
| Sign-in | Google Sign-In, then a JWT that works for 7 days | Stolen passwords, because none are stored |
| Private data | Every request for user data is limited to the signed-in user | Seeing the data of someone else |
| Gmail access | Read-only permission. Outflow searches for receipt emails and opens only those | Changed, deleted or sent emails |
| Gmail token | Encrypted with AES-256-GCM and never sent to the browser | Access to Gmail through a leaked database |
| Connecting Gmail | A one-time code that expires after 10 minutes and only works in the same browser | Connecting Gmail to the wrong account |
| Email privacy | The text of an email is never saved, only details such as the sender, subject, shop and amount | Leaked emails |
| Input checks | Zod refuses wrong values and unknown fields | Invalid or manipulated data |
| CORS | Only the address in `FRONTEND_URL` is allowed | Other websites reading the API from a browser |
| HTTP headers | `frame-ancestors 'none'` and `nosniff` on the website, `no-store` on the API | Clickjacking, wrong file types, saved copies of private data |
| Daily sync | Needs a secret, compared in constant time | Strangers starting the sync |

## API Documentation

All addresses start with `/api`. Except for signing in, the Gmail callback and the daily sync, every request needs the header `Authorization: Bearer <token>`.

| Path | Purpose |
|---|---|
| `/api/auth` | Sign in with Google, start a demo, get your profile |
| `/api/transactions` | List, add, change, delete, restore and export transactions |
| `/api/summary` | All numbers for the dashboard and analytics |
| `/api/gmail` | Connect or disconnect Gmail, and start a sync |
| `/api/gmail/receipts` | List, correct, confirm and reject receipts |
| `/api/cron/sync` | Daily sync, needs `CRON_SECRET` |

The [backend guide](backend/README.md#endpoints) lists every endpoint with its fields, filters and answers.

## Database Schema

The database has 8 models, managed with Prisma:

| Model | Description |
|---|---|
| `User` | Accounts from Google Sign-In and temporary demo users |
| `Transaction` | Spending, income, top-ups and transfers, added by hand or from an email |
| `DeletedTransaction` | Deleted transactions, kept for about a day for **Undo** |
| `ImportedReceipt` | What was read from each email, its warnings and its review status |
| `CategoryChoice` | Remembered category corrections per shop |
| `GmailConnection` | The connected Gmail account with its encrypted token |
| `GmailOAuthState` | One-time codes for connecting Gmail |
| `GmailSync` | The status and result of each sync |

## Limits

- On the live site, only the project owner can connect Gmail, and only invited test users can sign in with Google. Everyone else can use the demo.
- Outflow does not connect to banks or e-wallets. Purchases without a receipt email have to be added by hand.
- Details inside PDF or image attachments are not read.

## License

[MIT](LICENSE). The design of the website is based on [shadcn-fintech](https://github.com/abderrahimghazali/shadcn-fintech), also MIT (see [its license](frontend/LICENSE)).

# Outflow

Outflow is a personal expense tracker. It shows where your money goes each month, and it can scan through receipts in your Gmail so you do not have to type everything yourself.

**Live site: [outflow-bas.vercel.app](https://outflow-bas.vercel.app)**. Click **Try the demo** to look around with made-up data. You do not need an account.

![The Outflow dashboard with monthly totals, a spending chart, receipts to review and recent transactions](assets/dashboard.png)

## What it does

- **Dashboard:** spending this month and last month, income, the top category, and a chart of the last 6 months.
- **Transactions:** add, edit, delete, search, filter and sort, also by how you paid (BCA, OVO, GoPay). Export them to Excel or CSV. Amounts are in rupiah.
- **Receipts from Gmail:** Outflow finds receipt emails and reads the shop, amount, date and category. You check them one by one or confirm many at once. What you do not review within 7 days is confirmed automatically, except possible duplicates and receipts with missing details.
- **Analytics:** spending per category, compared with last month, and spending per payment source.
- **Daily sync:** new receipts are collected every morning.

Money that is not spending, such as income, e-wallet top-ups and bank transfers, is kept out of the spending totals. So are Steam purchases and every transaction you mark as "Don't count".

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

## Privacy and security

- Gmail access is read-only. Outflow searches for receipt emails and opens only those.
- The text of an email is never saved, only details such as the sender, subject, shop and amount.
- The Gmail token is encrypted in the database and never sent to the browser.
- Every request checks who is signed in, so users only see their own data.

## Built with

| Part | Tools |
|---|---|
| Website | Next.js, React, TypeScript, Tailwind CSS, shadcn/ui, Recharts |
| API | Node.js, Express, TypeScript, Zod |
| Database | PostgreSQL with Prisma |
| Sign-in and email | Google Sign-In, Gmail API |
| Tests | Vitest, Supertest |
| Hosting | Vercel (website and API), Supabase (database) |

The browser only talks to the website. The website passes every request for `/api` on to the API.

## Folders

| Folder | What is in it |
|---|---|
| [backend](backend/README.md) | The API, database and tests, with setup steps and all endpoints |
| [frontend](frontend/README.md) | The website |
| `assets` | Pictures for this page |

## Run it on your computer

You need Node.js 24, pnpm 10 and PostgreSQL. Set up each folder once: first the [backend](backend/README.md), then the [frontend](frontend/README.md). After that, start both in two terminals:

```powershell
cd backend
npm run dev
```

```powershell
cd frontend
pnpm dev
```

Then open <http://localhost:5173>. To run the tests, use `npm test` in the `backend` folder.

## Limits

- On the live site, only the project owner can connect Gmail, and only invited test users can sign in with Google. Everyone else can use the demo.
- Outflow does not connect to banks or e-wallets. Purchases without a receipt email have to be added by hand.
- Details inside PDF or image attachments are not read.

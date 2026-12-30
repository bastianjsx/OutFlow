# Outflow

A personal expense tracker. Sign in with Google, add what you spend, and import receipts from Gmail.

| Folder | What is in it |
|---|---|
| [backend](backend/README.md) | The API and the database (Express, Prisma, PostgreSQL) |
| [frontend](frontend/README.md) | The website (Next.js) |

Set up each folder once, the backend first. After that, start both in two PowerShell windows:

```powershell
cd backend
npm run dev
```

```powershell
cd frontend
pnpm dev
```

Then open <http://localhost:5173>.

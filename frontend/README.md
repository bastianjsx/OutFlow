# Outflow frontend

The website for the Outflow expense tracker. Built with Next.js, TypeScript, Tailwind CSS and shadcn/ui. It shows only what the [backend](../backend/README.md) sends.

The commands below are for Windows PowerShell. Run them in the `frontend` folder.

## Start

1. Install Node.js 24 and pnpm: `npm install -g pnpm@10`
2. Install the packages and create your settings file:

```powershell
pnpm install
Copy-Item .env.example .env.local
```

3. Open `.env.local` and fill in:

| Name | Value |
|---|---|
| `BACKEND_URL` | Address of the backend, normally `http://localhost:3000`. The website passes every request for `/api` on to it |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | The same value as `GOOGLE_CLIENT_ID` in the backend `.env` |

Values that start with `NEXT_PUBLIC_` are sent to the browser, so never put a secret in them.

4. In the backend `.env`, check these two lines, then restart the backend:

```
FRONTEND_URL=http://localhost:5173
GMAIL_RESULT_URL=http://localhost:5173/settings?tab=email
```

5. In Google Cloud, open the client ID for **sign-in** and check that **Authorized JavaScript origins** has `http://localhost` and `http://localhost:5173`.
6. Start the backend (`npm run dev` in the `backend` folder) and the website (`pnpm dev` here). Open <http://localhost:5173>.

After you change `.env.local`, start the website again.

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | Start for development |
| `pnpm typecheck` | Check the types |
| `pnpm lint` | Check the code style |
| `pnpm build`, then `pnpm start` | Build and run the finished version |

## Where things are

| Folder or file | What is in it |
|---|---|
| `src/app` | One folder per page |
| `src/components` | Parts of the pages. `ui` has the shadcn/ui parts |
| `src/lib/api.ts` | The only file that calls the backend |
| `src/lib/types.ts` | The shapes of the backend data |
| `src/lib/format.ts` | How money and dates look |
| `src/lib/receipts.ts` | The texts for receipt warnings |
| `public/logos` | Logos of a few known shops. Other shops show their first letter |

## Good to know

- The sign-in token is saved in the browser's `localStorage` and works for 7 days. **Log out** removes it from this browser only.
- Text from emails is always shown as plain text.

The design is based on [shadcn-fintech](https://github.com/abderrahimghazali/shadcn-fintech) (MIT, see [LICENSE](LICENSE)). Do not use the copy `Weebapp003/shadcn-fintech-template`: it adds packages linked to malware.

# Project rules for Claude

These rules apply to this repository and are the owner's standard for every new web project
(copy this file into new projects). The owner writes in Bangla; answer in Bangla unless asked otherwise.

## 1. Runs on two hosts with one codebase
- Every project must run unchanged on **Hostinger (Node.js app, "Express" preset)** and **Vercel**.
- Frontend: Vite + React (or Next.js). Server code: plain handlers in `api/*.ts` with the signature
  `(req, res)` (Vercel style). `server.js` + `server/index.mjs` run the same handlers on Node for Hostinger.
- `vercel.json` is the single source of routing: rewrites, redirects, headers, `has` conditions.
  The Node server reads it too, so add routes there, never in two places.
- Build: `npm run build` builds both the site and the server; `npm install` also builds (postinstall),
  because Hostinger's Express preset has no build step. Start: `npm start` (entry file `server.js`).
- The entry file must load with `require()` (LiteSpeed): no top-level `await` in `server.js`.
- Read-only routes answer `HEAD` like `GET`.

## 2. Data goes through one door, chosen by `DB_DRIVER`
- All reads and writes go through `api/_lib/store.ts` (`getDoc`, `getDocForUpdate`, `putDoc`,
  `createDoc`, `deleteDoc`, `listDocs`). Never call a database or `fs` for app data anywhere else.
- `DB_DRIVER` picks the backend; nothing else in the code changes:

  | `DB_DRIVER` | Backend | Settings |
  |---|---|---|
  | `file` | folder on disk | `LOCAL_STORE_DIR` (outside the app folder) |
  | `mysql` | Hostinger MySQL / MariaDB | `DATABASE_URL=mysql://user:pass@host:3306/db` |
  | `postgres` (alias `supabase`) | Supabase / Neon / any Postgres | `DATABASE_URL=postgresql://…` |
  | `blob` | Vercel Blob | `BLOB_READ_WRITE_TOKEN` |

  Unset: `LOCAL_STORE_DIR` → file, else `BLOB_READ_WRITE_TOKEN` → blob (backwards compatible).
- Defaults: Hostinger → `mysql` (or `file` for tiny sites). Vercel → `postgres` (Supabase).
  Do not make Vercel Blob the main database (Hobby plan: 10k reads/month, then the store is blocked).
- Updates that read-modify-write use `getDocForUpdate` + `putDoc({ ifMatch })` and retry on
  `ConflictError`. Every backend implements this compare-and-set; keep it that way.
- Only **one host is live at a time**. To move: Dashboard → Backup → Download full backup, change
  host / `DB_DRIVER`, Restore full backup.
- Every project ships with full backup + restore in the admin dashboard.

## 3. Settings only in environment variables
- `SITE_URL`, `DB_DRIVER`, `DATABASE_URL`, API keys, `ADMIN_SETUP_KEY` … never in code.
- Exception for API keys the owner of a site types in (AI, payments, WhatsApp, Facebook): they may also be entered in
  Settings → Integrations. They are stored only through `api/_lib/keys.ts`: AES-256-GCM, key derived from
  `ADMIN_SETUP_KEY` (or `KEYS_SECRET`), write-only (never sent back, only `••••last4`), owner only, and the server's
  environment variable always wins. Code reads them with `keyEnv()` / `keyValue()`, never `process.env` directly.
- Keep `.env.example` complete. Host-specific features (Vercel Analytics) must be optional.
- Optional integrations (email, WhatsApp, Meet/Zoom) switch off silently when their variables are unset.

## 4. WhatsApp (optional feature)
- Click-to-chat (`https://wa.me/<number>?text=…`) needs nothing.
- Automated messages use the WhatsApp Business Platform (Meta Cloud API):
  `api/_lib/whatsapp.ts` (send) + `api/whatsapp.ts` (webhook), env `WA_TOKEN`, `WA_PHONE_ID`,
  `WA_VERIFY_TOKEN`, `WA_APP_SECRET`. Always verify the `X-Hub-Signature-256` webhook signature.
  Business-initiated messages outside the 24-hour window need approved templates.

## 5. Search engines and AI agents from day one
- Server-rendered pages with one `<h1>`, real URLs for about / contact / privacy / terms,
  `mailto:` / `tel:` links, JSON-LD (Person / Organization or LocalBusiness, sameAs, services, FAQ).
- `robots.txt` with `Content-Signal`, `/llms.txt`, Markdown versions (`Accept: text/markdown`, `/page.md`),
  `Link` headers, read-only MCP server at `/mcp` + `/.well-known/mcp/server-card.json`, WebMCP tools.
- Agents never see private data (bookings, leads, students, keys).

## 6. Security
- Admin: scrypt password hash, HttpOnly SameSite=Strict cookie, CSRF header on writes, login lockout.
- Validate and size-limit all input; escape all HTML output; no secrets in logs or responses.
- Postgres tables live in their own schema with row-level security on (Supabase's public API cannot read them).

## 7. Workflow
- Branch → PR → review bots (Codex, Kilo) → check the Hostinger PR preview → merge → auto-deploy.
- Before pushing: `npm run lint`, `npm run build`, and test the changed flow on the Node server
  (`npm start`). Test storage changes on every `DB_DRIVER` (file, mysql, postgres).
- Answer review comments on their threads; fix real findings with a test that reproduces them first.

## 8. Open items for this repository (not part of the template)
- None. (The 26 lost blog posts were rewritten and sent as drafts on 27 Nov 2026; the owner publishes them from the dashboard.)

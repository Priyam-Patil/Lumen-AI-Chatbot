# Lumen AI — Personal AI Assistant

Illuminate your curiosity. Lumen AI is a Next.js assistant using Google Gemini and Supabase Auth/Postgres. Conversations, bookmarks, settings, attachment metadata, and extracted document context are scoped to the signed-in account by Supabase Row Level Security. Temporary conversations are kept in memory only.

## Local development

Requirements: a supported Node.js release (22.x, 24.x, or 26.x on Vercel) and an active Supabase project.

1. Install dependencies with `npm ci`.
2. Copy `.env.example` to `.env.local` and set each value privately.
3. In Supabase Authentication, enable email/password registration and email confirmation. Configure the site URL and callback URL (`http://localhost:3000/auth/callback`) and use an email provider/SMTP configuration that can deliver confirmation and recovery messages.
4. In Supabase SQL Editor, apply `supabase/migrations/202612220001_lumen_account_data.sql`, then `supabase/migrations/202612220002_usage_limits.sql`, then `supabase/migrations/202612220003_admin_service_grants.sql`. Do not run the verification query as a migration.
5. Start the app with `npm run dev` and open `http://localhost:3000`.

For password recovery, open Supabase **Authentication → Email Templates → Reset Password** and set the reset link to:

```html
<a href="{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=recovery">Reset password</a>
```

Keep the rest of the email template as desired. This sends a one-time recovery token to Lumen's server callback, so opening the email in another browser works. In **Authentication → URL Configuration**, allow both `<app-origin>/auth/callback` and `<app-origin>/auth/callback?flow=recovery` for each local or deployed origin you test. For the current local server, the origin is `http://127.0.0.1:3004`; for production, use the exact HTTPS Vercel origin. Supabase falls back to the configured Site URL when a redirect URL is not allowed, which can send recovery to the wrong page. Existing recovery emails use the old template and should be discarded; request a new one after saving the template.

## Environment variables

| Variable                               | Required | Purpose                                                                                                            |
| -------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------ |
| `NEXT_PUBLIC_SUPABASE_URL`             | Yes      | Supabase project URL; public project identifier only.                                                              |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes      | Modern Supabase publishable key used by browser and server clients.                                                |
| `SUPABASE_SECRET_KEY`                  | Yes      | Modern privileged Supabase secret key, server-side only for admin operations. Never prefix it with `NEXT_PUBLIC_`. |
| `GEMINI_API_KEY`                       | Yes      | Google AI Studio API key, server-side only.                                                                        |
| `GEMINI_MODEL`                         | Yes      | Model identifier available to the configured Gemini API account. The app does not silently replace it.             |

`.env.local` is ignored by Git. Never paste secrets into source code, issue trackers, or chat. Configure the same five variables in Vercel Project Settings → Environment Variables for each intended deployment environment. Set the Supabase Auth Site URL and redirect allow-list to the final HTTPS app URL and `<app-url>/auth/callback` before testing deployed email flows.

## File attachments

The composer accepts PNG, JPG/JPEG, WebP, PDF, DOCX, TXT, Markdown, CSV, and XLSX files. Uploads are authenticated and validated on the server using file signatures, extension/MIME agreement, size limits, and compressed-archive checks. A message can include at most 3 files; each is limited to 2 MB and the combined upload to 3 MB.

- PDFs are limited to 20 pages. Selectable text is extracted with page numbers. Scanned/image-only PDFs are identified but are not OCR processed; encrypted or malformed PDFs are rejected.
- DOCX text is extracted without running macros or document instructions. Encrypted, macro-enabled, malformed, or unsafe compressed files are rejected.
- CSV and XLSX data preserve sheet names, headers, and rows within a 200-row, 50-column, 10,000-cell bound. XLSX files are limited to 5 sheets and 12 MB expanded archive data. Formulas are not evaluated; a cached workbook result may be shown as supplied by the file.
- Text and Markdown are decoded as UTF-8. Extracted text is capped at 14,000 characters per file and 42,000 characters per request. Processing has an 8-second application timeout; the attachment route is configured for a 10-second serverless duration.
- Images are sent as Gemini multimodal content. Raw image bytes are not saved in Supabase and remain in browser memory for follow-ups during the current session; after a refresh, the original image cannot be resent. Image file names and metadata are saved with signed-in conversation messages.
- Extracted document text is saved with the account-scoped message so later questions can use it. Raw document bytes are not saved. Temporary chats save neither attachment metadata nor extracted text to the database.

The document extraction endpoint does not call Gemini. Gemini analysis requests still pass through the authenticated chat route and the existing atomic per-user/application quota RPC. Uploaded content is treated as untrusted reference material; the assistant is instructed not to follow embedded document instructions.

## Admin access

Public registration creates regular users only. To promote the first trusted administrator, run a carefully reviewed SQL statement in Supabase SQL Editor after that person has registered and their `auth.users` record exists:

```sql
update public.profiles p
set role = 'admin'
from auth.users u
where p.id = u.id
  and lower(u.email) = lower('ADMIN_EMAIL_HERE');
```

Replace the placeholder with the intended account email. The signed-in Admin dashboard supports account suspension, application-wide and per-user request quotas, and aggregate usage monitoring. It does not expose conversation contents. Every dashboard operation is authorized server-side using the signed-in profile role; the privileged Supabase key is used only after that check. The atomic quota claim RPC is defined by `supabase/migrations/202612220002_usage_limits.sql` and must be applied before Gemini requests can be served. Apply `supabase/migrations/202612220003_admin_service_grants.sql` so the server-only admin client can access the dashboard tables.

## Vercel deployment

Vercel uses the Next.js framework settings in [`vercel.json`](./vercel.json). Select a supported Node.js version (22.x, 24.x, or 26.x), set the five environment variables above, and use `npm ci` / `npm run build`. The attachment route uses the Node.js runtime and a 10-second maximum duration. The actual region, account, request-body, and provider limits must be confirmed for the target project.

Do not deploy publicly until the live Gemini model, streaming, authentication email delivery, two-account RLS isolation, admin authorization, and quota enforcement have been tested using dedicated accounts. Account creation and credential stuffing remain deployment risks that require appropriate operational controls; in-memory rate limiting is not treated as distributed protection. Gemini free-tier eligibility depends on the actual account and region; this project does not enable billing.

## Verification

Run `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build`. Automated tests validate file parsing, input limits, archive expansion protections, Gemini context construction, conversation encoding, and existing core helpers. They do not prove Gemini service availability, email delivery, live database isolation, server-side quota behavior, or Vercel deployment behavior. Use `supabase/verify_account_schema.sql` to inspect schema presence after migration.

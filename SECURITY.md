# Security and privacy

Lumen AI uses Supabase Auth for account access. Server routes validate the signed-in user; account data is restricted by Supabase Row Level Security. The admin API checks the user's active admin profile before using the server-only Supabase secret key. Gemini requests require an authenticated account and use an atomic database quota claim for application-wide and per-user daily limits.

Set the five variables documented in [README.md](./README.md) privately in local and Vercel environments. Never commit `.env.local`, Supabase secret keys, Gemini API keys, access tokens, or session cookies. Apply all three SQL migrations before serving requests. Review the live policies with `supabase/verify_account_schema.sql` and test isolation with two dedicated accounts before deployment.

Attachment processing requires authentication and validates file types and size limits. Extracted document text and file metadata are stored with the account's conversation so follow-up questions can use them; raw document bytes are not stored. Image bytes remain in browser memory for the current session and can be sent to Gemini for analysis. Scanned PDFs do not receive OCR. See [README.md](./README.md#file-attachments) for the supported formats and limits.

Public account registration and email delivery depend on the configured Supabase project. Configure appropriate operational protection for public registration and abusive traffic. The in-memory request limiter is not a distributed security boundary. Verify the deployed origin and authentication flows over HTTPS.

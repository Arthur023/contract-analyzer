# Contract analysis with AI: source-linked extraction and human review

A working prototype of a document-processing pilot for a law firm: an LLM reads a contract and
proposes its key clauses, **every answer is linked to the exact passage it came from and checked in
code**, and a person approves, corrects or rejects each result before anything is used.

Live demo: https://demo.arthurvandevelde.ch (the sample analysis is open to everyone; analysing your own PDF is on request)

## Why it is built this way

In legal work, an AI answer that cannot be checked is useless. The design follows three rules:

1. **Traceability.** For each field the model must return a value, a page number and a quote copied
   word for word from the contract. The server then checks that the quote really is on that page. The
   reviewer sees "verified", "found on another page" or "not found" next to every answer, and can open
   the page with the passage highlighted.
2. **Human validation.** Nothing is final until a person approves, corrects or rejects it. The export
   keeps both the AI value and the reviewed value, with the decision, as an audit trail.
3. **"I don't know" is a valid answer.** If the contract does not say something, the model returns
   null instead of guessing. The contract text is treated as data, never as instructions.

## How it works

```
Browser                               Cloudflare Pages Functions                 Claude API
-------                               --------------------------                 ----------
PDF -> text per page (PDF.js) ──────▶ /api/analyze
                                        1. session + quota check (D1, atomic)
                                        2. structured extraction request ──────▶ JSON: value,
                                                                                 page, quote
                                        3. verify each quote on its page   ◀────
                                        4. log the run (no contract text)
Review table: approve / correct /  ◀──
reject, source viewer, JSON export
```

- **Extraction:** Claude via the Anthropic TypeScript SDK, with structured outputs (a Zod schema), so
  the response is always valid JSON with the expected fields.
- **Verification:** whitespace and quote-mark normalisation, then an exact substring match on the
  stated page, falling back to the other pages.
- **Accounts:** passwordless sign-in with a 6-digit email code (hashed, single use, rate limited,
  attempt cap), server-side sessions in a signed httpOnly cookie, so logout revokes immediately.
- **Cost control:** the sample contract is analysed once by the AI and the saved result is served to
  everyone, with no sign-in and no model call. Analysing your own PDF needs an account and access
  granted by the admin: the user asks from the page, the admin gets an email, grants access on the
  admin page, and the user is notified by email. Then a per-user limit (default 5 per 24 h) and a
  global daily cap apply. Login codes are throttled per email and per IP. Answers are capped in
  length. A monthly spend limit is set on the API account. Limits of 10 pages and 5 MB per document.
- **Privacy:** the PDF is read in the browser; only its text is sent. The server stores the file
  name, page count and verification outcome, never the contract text.

## Production note: Swiss hosting

This demo calls Claude through Anthropic's API. For a law firm's real documents (professional
secrecy, Swiss data protection law), the same pipeline would run on a model hosted in Switzerland,
for example an open model through Infomaniak's OpenAI-compatible API, or on the firm's own servers.
The extraction schema, verification and review steps do not change.

## Project layout

```
functions/api/
  _lib.ts               auth helpers: codes, sessions, cookies, email (Resend)
  auth/                 request-code, verify, me, logout
  analyze.ts            access + limits, Claude call, quote verification, run log, save sample (admin)
  sample.ts             the saved sample analysis, open to everyone
  access/request.ts     ask the admin for upload access (emails the admin)
  admin/users.ts        list users, grant access, set daily limits (admin only, emails the user)
public/
  index.html, app.js    demo UI (French / English), PDF.js text extraction, review table
  admin.html            user and quota management
  samples/              fictional Swiss IT services contract (4 pages)
schema.sql              D1 tables: users, login_codes, sessions, runs, sample_cache
migrations-001-access.sql  adds upload access and the sample cache to an existing database
```

## Run it yourself

```sh
npm install
npx wrangler d1 create contract-demo          # put the id in wrangler.toml
npm run db:local
echo 'AUTH_COOKIE_SECRET=dev' > .dev.vars     # without RESEND_API_KEY the login code is printed in the console
echo 'ANTHROPIC_API_KEY=sk-ant-...' >> .dev.vars
echo 'ADMIN_EMAIL=you@example.com' >> .dev.vars
npm run dev                                   # http://localhost:8788
```

Deploy: `npm run db:remote`, set the secrets with
`npx wrangler pages secret put NAME --project-name contract-demo`, then `npm run deploy`.

---

Built by [Arthur Van de Velde](https://arthurvandevelde.ch). The sample contract is fictional.

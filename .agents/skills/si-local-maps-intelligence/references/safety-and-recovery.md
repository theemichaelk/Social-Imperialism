# Safety, SSRF Guardrails & Partial-Run Recovery

## Safe Website Email Enrichment (SSRF-Protected)

When `extractEmails: true` is enabled for a lead's website:
1. Validate URL protocol is strictly `http:` or `https:`.
2. Resolve the hostname via DNS and **block** any loopback (`127.0.0.0/8`, `::1`), RFC1918 private (`10/8`, `172.16/12`, `192.168/16`), link-local/cloud metadata (`169.254.0.0/16`, `fe80::/10`), or unique local IPv6 (`fc00::/7`) addresses.
3. Enforce a **10-second** request timeout and **2 MiB** max response size.
4. Crawl the homepage first; if no email is found, follow at most **3 same-origin** links matching `/contact`, `/about`, `/team`, or `/impressum`.
5. Filter out asset extensions (`.png`, `.jpg`, `.svg`, `.webp`, `.css`, `.js`) and boilerplate placeholders (`example.com`, `wixpress.com`, `sentry.io`).

## Proxy Hygiene

- Proxy routing is managed strictly in Social Imperialism's Admin & Proxy Pool settings (`proxyManager.js`).
- Never accept raw proxy passwords in chat prompts and never echo proxy URLs with embedded credentials in logs or API responses.

## Failure Recovery & Partial Results

- Every job checkpoints discovered leads incrementally.
- If a user clicks **Cancel** or an upstream timeout occurs, the job transitions to `cancelled` or `partial` while keeping 100% of already-collected leads available for preview, AI analysis, and CSV/JSON export.
- Deduplication runs deterministically by `placeId`, normalized `title + address`, and normalized domain so retries never create duplicate outreach targets.

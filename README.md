# zb_print – Invoice & Receipt print portal (Catalyst function)

New Advanced I/O function for project **menafoodscustomermiddleware**. It does not change any existing function or the web client.

## Deploy (only the new function)
    catalyst deploy --only functions:zb_print

Or in Catalyst console > Serverless > Functions, upload `functions/zb_print` as a zip (node24, Advanced I/O).

## Environment variables (function: zb_print)
| Key | Value |
|---|---|
| ZBP_CLIENT_ID / ZBP_CLIENT_SECRET | Zoho API console server-based client |
| ZBP_ACCESS_KEYS | comma-separated keys staff type once on their phone |
| ZBP_SETUP_KEY | key for the one-time Zoho connection |
| ZBP_BUCKET | Stratus bucket for the stored token (default `customermiddleware`) |

Add this redirect URI to the API client:
`https://menafoodscustomermiddleware-809407193.development.catalystserverless.com/server/zb_print/oauth/callback`

## One-time connection
Open `.../server/zb_print/setup?key=<ZBP_SETUP_KEY>` and approve read-only Zoho Books access.
The refresh token is stored in Stratus at `zb_print/oauth.json`.

## Use
Open `.../server/zb_print/` → enter access key → choose organisation → Invoices / Payments / Blank receipt voucher → Download PDF or Print.

Optional per-organisation settings (Zoho Books > Settings > Organisation profile > custom fields):
`BRAND` (header title), `ARABIC NAME`, `COLOR`; any field labelled bank/IBAN/account is printed under the totals.
Customer Arabic name: contact's Arabic name field, or a line `Arabic name: ...` in the contact notes.

Last deploy request: 2026-12-04T02:08:41Z

> Note: each deploy clears this function's environment variables in Catalyst. Set them again after every deploy.

Last deploy request: 2026-12-04T20:20:34Z

Last deploy request: 2026-12-04T20:39:41Z

Last deploy request: 2026-12-05T02:28:05Z

Last deploy request: 2026-12-05T03:09:27Z

Last deploy request: 2026-12-05T05:47:53Z

Last deploy request: 2026-12-05T06:05:49Z

Last deploy request: 2026-12-05T06:24:42Z

Last deploy request: 2026-12-05T06:48:30Z

Last deploy request: 2026-12-05T06:56:08Z


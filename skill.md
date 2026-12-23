---
name: darvas
description: Query financial, SEC EDGAR, stock, macro, crypto, DeFi, and prediction market data through the Darvas REST API and Darvas MCP servers, or inspect a read-only Darvas trading account over Terminal MCP.
---

# Darvas

Darvas is a read-only financial data platform and multi-asset trading terminal. It reads connected OKX, Binance, Bybit, FxPro (cTrader), and partner broker accounts. Darvas never places, modifies, or cancels exchange orders, over MCP or anywhere else.

## Canonical endpoints and discovery

| Resource | URL | Purpose |
| --- | --- | --- |
| REST API | `https://api.darvas.app/v1` | OpenAPI 3.1 operations covering SEC filings, financials, ownership, US stocks, futures COT, macro, crypto, DeFi, prediction markets, tokenized stocks, and webhooks |
| Data API MCP | `https://api.darvas.app/mcp` | Streamable HTTP MCP server exposing `search`, `execute`, and `whoami` by default plus every direct read and search endpoint |
| Terminal MCP | `https://darvas.app/mcp` | OAuth 2.1 MCP server for your connected Darvas account, watchlists, indicators, alerts, schedules, and market context (`https://darvas.app/mcp/v3` is a second resource with separate tokens) |
| Docs MCP | `https://docs.darvas.app/mcp` | No-key MCP server that searches and reads Darvas documentation |
| OpenAPI 3.1 spec | `https://docs.darvas.app/openapi.yaml` | Full parameter, schema, and example definitions for every REST operation |
| Docs index | `https://docs.darvas.app/llms.txt` | Indexed docs pages with summaries (`https://docs.darvas.app/llms-full.txt` holds every page in one file, and appending `.md` to any docs page URL returns Markdown) |
| Platform index | `https://darvas.app/llms.txt` | Live market tool hubs, agent catalog, and discovery endpoints on `darvas.app` |

## Authentication and transport

### REST API authentication

Send your `dvk_` API key in the `X-API-KEY` header or as `Authorization: Bearer dvk_...`. Create keys in Darvas under **Settings**, then **Data API**. Each key secret is shown once.

```bash
curl "https://api.darvas.app/v1/company/facts?ticker=AAPL" \
	-H "X-API-KEY: $DARVAS_API_KEY"
```

### MCP authentication (OAuth 2.1, CIMD, and API keys)

- **Data API MCP (`https://api.darvas.app/mcp`).** Accepts either a `dvk_` API key (`X-API-KEY` or `Authorization: Bearer`) or an OAuth 2.1 access token (`dmat_`, 1-hour TTL, with a rotating `dmrt_` refresh token with 30-day TTL) bound to `https://api.darvas.app/mcp` with scope `data:read`. The access token goes only in `Authorization: Bearer`. Sending it in `X-API-KEY` returns HTTP `401` with `error="invalid_token"`. Protected resource metadata (RFC 9728) lives at `https://api.darvas.app/.well-known/oauth-protected-resource/mcp`.
- **Terminal MCP (`https://darvas.app/mcp` and `https://darvas.app/mcp/v3`).** Uses OAuth 2.1 Authorization Code with mandatory PKCE `S256` and RFC 8707 `resource` binding. Grants `darvas:read` on first sign-in and steps up cumulatively to `darvas:read darvas:write` for workspace writes (alerts, watchlists, schedules). Every workspace write requires an `idempotencyKey` and user confirmation through form elicitation. Protected resource metadata lives at `https://darvas.app/.well-known/oauth-protected-resource/mcp`.
- **Client registration and discovery.** Authorization server metadata (RFC 8414) lives at `https://darvas.app/.well-known/oauth-authorization-server`. Both MCP servers support open HTTPS Client ID Metadata Documents (CIMD) and RFC 7591 Dynamic Client Registration (`POST https://darvas.app/oauth/register`). Tokens are bound to one resource URL and are rejected at any other server.

### Stateless Streamable HTTP transport

Both `https://api.darvas.app/mcp` and `https://darvas.app/mcp` run stateless Streamable HTTP.

- Send one JSON-RPC 2.0 request per `POST` with `Content-Type: application/json`. The servers issue no `Mcp-Session-Id` header and hold no session state.
- Speak MCP `2026-07-28` (`server/discover`, `MCP-Protocol-Version`, `Mcp-Method`, `Mcp-Name`) first, with fallback to `2025-11-25`, `2025-06-18`, and `2025-03-26` (`initialize`, `ping`).
- Unauthenticated `GET` and `DELETE` requests return HTTP `401` with `WWW-Authenticate` discovery metadata. Authenticated `GET` and `DELETE` requests return HTTP `405` with `Allow: POST`.
- Invalid, expired, revoked, or wrong-resource credentials return HTTP `401` with `WWW-Authenticate: Bearer error="invalid_token", ...` on both servers. A request without a credential gets the challenge without `error`. Valid tokens missing a scope return HTTP `403` with `error="insufficient_scope"`.
- Terminal MCP checks the token before `Content-Type` and `Accept`, so a request without a token gets the `401` challenge, not `406` or `415`.

## Darvas MCP (`search`, `execute`, and `whoami`)

Both `https://api.darvas.app/mcp` and `https://darvas.app/mcp` default to three compact tools (`search`, `execute`, and `whoami`). Every tool in the catalog remains callable by name in `tools/call` across all modes.

| Server and mode | `tools/list` contents | Payload size |
| --- | --- | --- |
| `https://api.darvas.app/mcp` (default) | `search`, `execute`, `whoami` | 5,567 bytes (97.9% smaller than full catalog) |
| `https://api.darvas.app/mcp?mode=progressive` | 8 flagship read tools, `search_data_tools`, `call_data_tool` | 15,044 bytes |
| `https://api.darvas.app/mcp?mode=full` | Every read and search tool (add `&output_schema=true` for output schemas) | More than 260 KB, growing with each tool |
| `https://api.darvas.app/mcp?toolsets=sec,crypto,macro` | Domain subsets (`equities`, `financials`, `filings`, `ownership`, `crypto`, `defi`, `macro`, `prediction`, `tokenized`) | Varies by domain |
| `https://darvas.app/mcp` (default) | `search`, `execute`, `whoami` | 5,610 bytes |
| `https://darvas.app/mcp?mode=default` | `search`, `execute`, `whoami`, and 6 direct read tools | 16,917 bytes |
| `https://darvas.app/mcp?mode=full` | `whoami` and all 143 Terminal MCP operations | Over 300 KB |

### How the MCP sandbox runs

- **`search`.** Runs an async arrow function against the frozen inlined `spec` object (`spec.paths` and `spec.tags` on Data API MCP, and `spec.operations` and `spec.domains` on Terminal MCP). Sends zero network requests and costs `0` credits.
- **`execute`.** Runs an async arrow function with a frozen `darvas.request()` bridge inside a fresh secret-free QuickJS WebAssembly isolate (64 MiB VM memory, 30 s wall timeout, zero credentials, no `fetch`, `URL`, timers, or `Intl`). Data API `execute` allows up to 64 read calls per run (6 concurrent, capped by plan concurrency). Terminal `execute` allows up to 32 requests (6 reads concurrent, at most 1 confirmed write).
- **`whoami`.** Takes `{}` for `0` credits and returns the permanent caller ID (`key:<id>` or `user:<id>`), plan, rate limit, and remaining credits or connected venues. It never returns API keys, tokens or email addresses, on either server.
- **Truncation.** Large outputs truncate to valid JSON at 24,000 characters on Data API MCP and 23,800 on Terminal MCP. Pass `"truncate": false` for up to 1 MiB.

```javascript
// Data API MCP execute({ code })
async () => {
	const [statements, snapshot] = await Promise.all([
		darvas.request("list_income_statements", { ticker: "NVDA", period: "annual", limit: 2 }),
		darvas.request("get_financial_metrics_snapshot", { ticker: "NVDA" }),
	]);
	return {
		latest_revenue: statements.income_statements[0]?.revenue ?? null,
		pe_ratio: snapshot.snapshot?.price_to_earnings_ratio ?? null,
	};
}
```

Setup guides for Claude Code, Codex, Cursor, VS Code, Windsurf, and Devin live at [MCP server](https://docs.darvas.app/mcp-server), [MCP sandbox](https://docs.darvas.app/mcp-sandbox), and [Terminal MCP](https://docs.darvas.app/terminal-mcp).

## Plans, credits, and rate limits

Two platform plans govern charts, workspace automation, webhooks, and personal Account MCP, while Data API & Data MCP run separately on non-expiring pay-per-use credit packs with no subscription required.

### Platform plans

| Plan | Price (excl. tax) | Alerts / Briefings | Webhooks | Personal Account MCP (`0` credits) |
| --- | --- | --- | --- | --- |
| Darvas Free | `$0` | `5` active (`30d`), `1` Pine, `1` briefing | `0` | Not included |
| Darvas Pro | `$30/mo` or `$300/yr` | `200` active (no expiry), `50` Pine, `50` Footprint, `20` briefings | `15` (`100,000` deliveries/mo) | Included (`30` req/min) |

### Standalone Data API & MCP credit packs

| Credit pack | Price (excl. tax) | Credits | RPM | Concurrent | Live keys | Expiry |
| --- | --- | --- | --- | --- | --- | --- |
| Starter Pack | `$10` | `100,000` | `1,200` | `10` | Up to `10` | Never expires |
| Growth Pack | `$50` | `500,000` | `1,200` | `10` | Up to `10` | Never expires |
| Scale Pack | `$100` | `1,000,000` | `1,200` | `10` | Up to `10` | Never expires |

- **Credit billing.** `1 credit = 1 successful call that returns data` (up to `1,000` rows per page, no endpoint multipliers). Empty responses, `4xx` or `5xx` errors, FINRA `/short-volume`, MCP discovery and metadata calls (`tools/list`, `search`, `search_data_tools`, `whoami`, `resources/*`, `prompts/*`), and Pro personal Account MCP (`https://darvas.app/mcp`, `https://darvas.app/mcp/v3`) cost `0` credits.
- **Pay-per-use credit packs and billing.** Non-expiring credit packs (`$10` for `100,000`, `$50` for `500,000`, `$100` for `1,000,000` credits) work on any Darvas Free or Darvas Pro account with no subscription required, unlocking `1,200` req/min, `10` concurrent requests, and up to `10` live keys. Annual Darvas Pro billing includes two months free (`$300/yr`). Self-serve Stripe Checkout and the Stripe Customer Portal (Darvas Technologies Ltd) handle subscriptions, credit packs, and invoices. Prices exclude applicable taxes, and VAT or sales tax is calculated at checkout. Apify Store Actors use their own pay-per-event pricing.
- **Data use.** Darvas Free covers personal research. Darvas Pro covers personal and internal analysis (including CSV/JSON screener and journal exports). Data API & MCP credit packs cover internal commercial use plus external distribution of US public-domain data (`SEC`, `Fed`, `BLS`, `BEA`, `CFTC`) and explicitly licensed partner data. Unlicensed third-party and exchange datasets stay internal-use only.

## Verified REST API examples

Every path below is defined in `https://docs.darvas.app/openapi.yaml` under base URL `https://api.darvas.app/v1`.

| Dataset | Method and path | Example request |
| --- | --- | --- |
| Company profile | `GET /company/facts` | `GET /v1/company/facts?ticker=AAPL` |
| Company dossier | `GET /company/dossier` | `GET /v1/company/dossier?ticker=NVDA` |
| Company search | `GET /companies/search` | `GET /v1/companies/search?q=Berkshire` |
| SEC filings | `GET /filings` | `GET /v1/filings?ticker=AAPL&filing_type=10-K&limit=5` |
| SEC full-text search | `POST /search` | `POST /v1/search` with JSON query body |
| Income statements | `GET /financials/income-statements` | `GET /v1/financials/income-statements?ticker=NVDA&period=annual&limit=4` |
| Valuation snapshot | `GET /financial-metrics/snapshot` | `GET /v1/financial-metrics/snapshot?ticker=AAPL` |
| Stock screener | `POST /financials/search/screener` | `POST /v1/financials/search/screener` with filter criteria JSON |
| Earnings releases | `GET /earnings` | `GET /v1/earnings?ticker=MSFT&limit=4` |
| Insider trades (Forms 4 and 5) | `GET /insider-trades` | `GET /v1/insider-trades?ticker=NVDA&limit=20` |
| 13F institutional holdings | `GET /institutional-holdings` | `GET /v1/institutional-holdings?ticker=AAPL&limit=25` |
| Historical stock prices | `GET /prices` | `GET /v1/prices?ticker=AAPL&interval=day&start_date=2026-01-02` |
| Live stock price snapshot | `GET /prices/snapshot` | `GET /v1/prices/snapshot?ticker=AAPL` |
| FINRA short volume (`0` credits) | `GET /short-volume` | `GET /v1/short-volume?ticker=NVDA` |
| CFTC Commitments of Traders | `GET /cot` | `GET /v1/cot?symbol=ES&limit=10` |
| Economic calendar | `GET /macro/economic-calendar` | `GET /v1/macro/economic-calendar` |
| Treasury yield curve snapshot | `GET /macro/yield-curve/snapshot` | `GET /v1/macro/yield-curve/snapshot` |
| Crypto OHLCV candles | `GET /crypto/prices` | `GET /v1/crypto/prices?ticker=BTC-ALLUSD&exchange=darvas&interval=day&start_date=2026-01-01` |
| Crypto L2 order book | `GET /crypto/order-book` | `GET /v1/crypto/order-book?ticker=BTC-USDT-SWAP&exchange=okx` |
| Crypto derivatives snapshot | `GET /crypto/derivatives/snapshot` | `GET /v1/crypto/derivatives/snapshot?ticker=BTC-USDT-SWAP&exchange=okx` |
| Crypto screener | `POST /crypto/screener` | `POST /v1/crypto/screener` with conditions JSON |
| DeFi protocols TVL | `GET /defi/protocols` | `GET /v1/defi/protocols?limit=25` |
| Prediction markets | `GET /prediction-markets` | `GET /v1/prediction-markets?limit=25` |
| Data webhooks | `POST /webhooks` | `POST /v1/webhooks` with HTTPS `url` and `events` array |

## Conventions, pagination, and errors

- **Identifiers and dates.** Pass US companies by `ticker` or `cik` (share classes accept a dot or a dash, such as `BRK.B` or `BRK-B`). UK and French companies take `ticker` plus `market=UK` or `market=FR`, or `isin`. Dates use `YYYY-MM-DD`, and timestamps use UTC RFC 3339.
- **Pagination.** List responses return one page and include `next_page_url` while more rows remain. Request `next_page_url` unchanged until absent. On MCP tools that take `cursor`, pass only the `cursor` query parameter value from `next_page_url`. See [Pagination](https://docs.darvas.app/pagination).
- **Errors.** Responses return JSON with `error` and `message`: `400 VALIDATION_ERROR`, `400 AMBIGUOUS_TICKER`, `401 UNAUTHORIZED`, `403 PLAN_REQUIRED`, `404 NOT_FOUND`, `429 RATE_LIMITED`, `429 CONCURRENCY_LIMIT`, `429 QUOTA_EXCEEDED`, `500 INTERNAL_ERROR`, `503 BUSY`, and `503 UNAVAILABLE`. Wait `Retry-After` seconds before retrying `429` or `503`. See [Authentication and pricing](https://docs.darvas.app/authentication).
- **Webhooks and Pine Script.** Data webhooks (`https://docs.darvas.app/webhooks`) and workspace webhooks (`https://docs.darvas.app/pro/webhooks`) sign every delivery with `Darvas-Signature: t=<unix>,v1=<hex>` using HMAC-SHA256. Custom chart indicators run Pine Script v5 and v6 (`https://docs.darvas.app/pine-script/introduction`).

## Documentation map

- [Overview](https://docs.darvas.app/overview): conventions and complete dataset directory.
- [Quickstart](https://docs.darvas.app/quickstart): first REST request in curl, Python, and TypeScript.
- [Authentication and pricing](https://docs.darvas.app/authentication): API keys, OAuth, plans, headers, and errors.
- [MCP server](https://docs.darvas.app/mcp-server): client setup, toolsets, response shaping, catalog resources, and analyst prompts.
- [MCP sandbox](https://docs.darvas.app/mcp-sandbox): QuickJS `search` and `execute`, limits, truncation, and measured token cost.
- [Terminal MCP](https://docs.darvas.app/terminal-mcp): OAuth 2.1, CIMD, dynamic registration, scope step-up, `whoami`, and status codes.
- [AI agents](https://docs.darvas.app/ai-agents): full question-to-endpoint and MCP tool routing table.
- [Market coverage](https://docs.darvas.app/market-coverage): history depth, markets, and update cadence for every dataset.

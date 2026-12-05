# Darvas docs (Mintlify)

This directory is the **source of truth** for docs.darvas.app: the data API guide and the custom indicators documentation.

## Architecture

- **Source:** `web/apps/docs/` inside the private `cberktavsan/darvas` monorepo.
- **Mirror:** `cberktavsan/darvas-docs`, public, synced on every push to `main` by `.github/workflows/sync-docs.yml`.
- **Renderer:** Mintlify, at `https://darvas.mintlify.app`.

## Development

```bash
# from monorepo root
cd web/apps/docs
bunx mintlify@latest dev --port 3333
# opens http://localhost:3333 with hot reload
```

Edit any `.mdx` file and save it. The browser updates within about a second.

## Data API pages

`openapi.yaml` is written by `web/apps/web/scripts/data-api-openapi.ts` (`bun run data-api-openapi` in `web/apps/web`); never edit it here. Endpoint pages live in one folder per dataset family: `companies/`, `earnings/`, `sec-edgar/`, `financials/`, `ownership/`, `stocks/`, `futures/`, `tokenized-stocks/`, `crypto/`, `defi/`, `prediction-markets/` and `macro/`. Each names its operation in front matter, such as `openapi: "openapi.yaml GET /insider-trades"`, followed by `hideApiMarker: true` so the menu shows the title without a method badge, and Mintlify adds the parameter and response reference below the page's own text. `docs.json` turns LaTeX off (`styling.latex: false`), which keeps its script off every page. `style.css` holds the layout and color overrides.

The API playground (**Try it**) is on (`api.playground.display: "interactive"`). It sends each request from the reader's browser straight to the API (`proxy: false`), by default the first server in `openapi.yaml`, `https://api.darvas.app/v1`, so the key a reader types goes only to Darvas, never through Mintlify's proxy. The Darvas API allows CORS from every origin with the `X-API-KEY` header. The key field comes from the spec's `apiKey` and `bearerKey` schemes. No key or secret lives in this folder. The playground and the generated code samples fill a parameter only from its schema's `default` or `x-default`. The generator writes each required parameter's example (skipping `format: uuid` path IDs, whose placeholder UUIDs always return 404), and each `ticker`'s, as `x-default`, so a sample such as `GET /prices` carries `ticker=AAPL`. Leave `api.examples.prefill` off: it fills every optional parameter too, a cursor of another endpoint included.

## Pages

`docs.json` defines the sidebar/navigation. Every page referenced there must exist as a matching `.mdx` file (no extension in the JSON path; the file extension is implied).

Page front-matter requirements:

```mdx
---
title: "SEC Form 4 Insider Trading Data API Reference"
sidebarTitle: "Insider trading (Form 4)"
description: "Track insider buys, sells, grants and option exercises by officers, directors and 10% owners from SEC Forms 4 and 5 since 2006, by ticker, CIK or owner."
keywords: ["Form 4", "insider trades"]
openapi: "openapi.yaml GET /insider-trades"
hideApiMarker: true
---
```

- `title` is the page heading and the search result title, which Mintlify renders as the title followed by ` - Darvas`. Write 36 to 51 characters, so the whole tag stays between 45 and 60. Lead with the search term the page answers, such as `Balance Sheet API: Assets, Debt & Equity Data`.
- `sidebarTitle` is the short menu label. Set it when it differs from `title`.
- `description` is the meta description, the Open Graph text and the page's line in `llms.txt`. Write 140 to 156 characters that name the data, the main parameters and when to use the page. Every description is unique.
- `keywords` are search terms that do not appear in the title, such as form numbers. Mintlify's search and the page's structured data read them.
- Pages that describe an endpoint keep `openapi` and `hideApiMarker: true`.
- `noindex: true` keeps a page in the menu and out of search engines, `llms.txt`, the docs search and the docs MCP server. Lookup lists (tickers, CIKs, types, sectors, filters, investors) and the as-reported and segment statement pages that repeat a sibling carry it.

When a page moves or is removed, add a `redirects` entry in `docs.json` for its old path. Mintlify answers it with a permanent 308.

## Adding a dataset page

1. Write `<family>/<dataset>.mdx`, such as `ownership/insider-trading.mdx`, with the front matter above, an `## Overview` that states coverage, history and update time, and a `MCP tool` row or line naming its tool. Slugs have at most two segments and never start with `data-api`.
2. Add the page to the `Datasets` group in `docs.json`.
3. Add a row to the dataset tables in `overview.mdx` and `market-coverage.mdx`, and to the question table in `ai-agents.mdx` with its MCP tool name from `web/apps/web/src/lib/findata/mcp-tools.generated.json`.
4. Link related pages to each other, such as a dataset and its tickers page.
5. Name coverage only, never the services Darvas reads the data from.

## Do NOT edit the public mirror directly

`cberktavsan/darvas-docs` is force-pushed on every monorepo `main` push. Any direct commit to it will be **overwritten** on the next sync.

## How sync works

`.github/workflows/sync-docs.yml`:

1. Triggers on push to `main` that touches `web/apps/docs/**` (or manual `workflow_dispatch`).
2. Checks out the monorepo.
3. Configures an SSH key from `DOCS_SYNC_KEY` secret (write-enabled deploy key on `darvas-docs`).
4. Initializes a fresh git repo inside `web/apps/docs/`.
5. `git push --force` to `git@github.com:cberktavsan/darvas-docs.git`.

The public repo is therefore a **history-less mirror** of this directory. Commit history lives in the monorepo only.

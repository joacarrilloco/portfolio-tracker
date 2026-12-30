# Portfolio tracker

A multi-currency portfolio tracker that answers three questions: what do I own, how well is it really doing, and what will I owe in tax? It runs on Azure Static Web Apps.

![Portfolio view](docs/screenshot.png)

This is the public demo of an app I use privately. The investor and every transaction are invented. Market prices are real, from Yahoo Finance, and exchange and interest rates come from the [Bank of Canada](https://www.bankofcanada.ca/valet/docs).

## What it does

- **Performance:** time-weighted and money-weighted (XIRR) returns, volatility, Sharpe ratio, beta and drawdown, plus what the same contributions would be worth in VOO, QQQ or another benchmark, dividends included.
- **Canadian tax:** pooled adjusted cost base in CAD, capital gains, and the superficial-loss rule, including purchases in registered accounts. It warns before a purchase would cancel a loss.
- **Two currencies:** past values are converted at the rate of their own day, so history does not move with today's rate.
- **Everything is editable:** changes stay in the visitor's browser and every number updates.

The tax logic is simplified. Nothing here is tax or investment advice.

## How it fits together

```mermaid
flowchart LR
  B[Browser<br/>calculations and charts] -->|GET /api/snapshot| F[Azure Function<br/>cached for an hour]
  F -->|prices and dividends| Y[Yahoo Finance]
  F -->|exchange and policy rates| C[Bank of Canada]
  B <-->|visitor edits| L[(localStorage)]
```

| Folder | Contents |
| --- | --- |
| `src/core` | Pure calculations: ledger, performance, tax. No browser code |
| `src/demo` | The invented investor, who trades at real historical prices |
| `src/ui` | Views and SVG charts |
| `api` | The single read-only endpoint |
| `infra` | Azure resources, in Bicep |

## Decisions worth explaining

- **No database.** The invented investor follows fixed rules, so the whole portfolio is rebuilt from market data on each refresh. It is always up to date, and there is nothing to store or leak.
- **No write endpoint.** Anyone can edit, and nobody can affect another visitor or run up a bill.
- **Upstream services are asked once an hour, however many visitors arrive.** Simultaneous requests share one refresh. During an outage the last good data is served, and prices are never made up.
- **Fair benchmarks.** The portfolio's dividends count as return, so the benchmark's are reinvested too.
- **No UI framework or chart library.** The whole app is about 13 KB of compressed JavaScript.
- **Transactions are the only source of truth.** Balances, costs and gains are always derived, so they cannot drift apart.

## Run it

Needs Node 22 or later.

```bash
npm install
npm run dev        # the API runs inside the dev server
npm test
npm run typecheck
npm run build
```

## Deploy it

```bash
az group create --name rg-portfolio-tracker-demo --location eastus2
az deployment group create --resource-group rg-portfolio-tracker-demo --template-file infra/main.bicep
```

Then save the app's deployment token as the GitHub secret `AZURE_STATIC_WEB_APPS_API_TOKEN` and set the repository variable `DEPLOY` to `true`. Every push to `main` that passes the checks is deployed.

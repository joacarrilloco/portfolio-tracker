# Portfolio tracker

**[Open the live demo](https://ashy-ocean-06948020f.8.azurestaticapps.net)**

A multi-currency portfolio tracker that answers three questions: what do I own, how well is it really doing, and what will I owe in tax? It runs on Azure Static Web Apps.

**This is the public demo of an app I use privately.** The investor is invented and market prices are simulated; exchange and interest rates are real, from the [Bank of Canada](https://www.bankofcanada.ca/valet/docs).

[![Portfolio view](docs/screenshot.png)](https://ashy-ocean-06948020f.8.azurestaticapps.net)

## Demo and private version

| | This demo | Private version |
| --- | --- | --- |
| Data | An invented investor | My own accounts |
| Prices | Simulated | Live market prices, with full daily history |
| Storage | None: edits stay in the browser | Private Azure Blob Storage, with version history and recovery of deleted data |
| Access | Open to everyone | Microsoft login, restricted to me |
| Editing from several devices | Not needed | ETags stop one device from overwriting another's changes |

## What it does

- **Performance:** time-weighted and money-weighted (XIRR) returns, volatility, Sharpe ratio, beta and drawdown, plus what the same contributions would be worth in an index fund, dividends included.
- **Canadian tax:** pooled adjusted cost base in CAD, capital gains, and the superficial-loss rule, including purchases in registered accounts. It warns before a purchase would cancel a loss.
- **Two currencies:** past values are converted at the rate of their own day, so history does not move with today's rate.
- **Everything is editable:** changes stay in the visitor's browser and every number updates.

The tax logic is simplified. Nothing here is tax or investment advice.

## How it fits together (demo)

```mermaid
flowchart LR
  B[Browser<br/>calculations and charts] -->|GET /api/snapshot| F[Azure Function<br/>simulates prices, caches for an hour]
  F -->|exchange and policy rates| C[Bank of Canada]
  B <-->|visitor edits| L[(localStorage)]
```

| Folder | Contents |
| --- | --- |
| `src/core` | Pure calculations: ledger, performance, tax. No browser code |
| `src/demo` | Seeded market simulator and the invented investor |
| `src/ui` | Views and SVG charts |
| `api` | The single read-only endpoint |
| `infra` | Azure resources, in Bicep |

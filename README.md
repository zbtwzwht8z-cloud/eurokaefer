# Eurokäfer

Say where you live and where you want to go; see which rental vans need
driving there, from €1. Public, no accounts. **https://eurokaefer.vercel.app**

## How it works

- **Data**: `src/lib/movacar.ts` fetches Movacar's whole inventory in one
  request. The API silently cuts off at `size`, so we ask for far more than
  exist. The page is ISR with `revalidate = 600`; if Movacar is down, the last
  good page keeps being served.
- **Places**: `src/lib/places.ts` maps depot towns to the cities people search
  for (Viladecans → Barcelona) and lists hometowns without a depot.
- **Planner**: `src/lib/planner.ts` searches outward from the traveller's home,
  up to 3 vans, simplest trips first, and returns *cities* with a few options
  each. Options are ranked by hassle in rough euros: price, getting to the
  pickup, changing vans, waiting, detours, fuel.
- **UI**: three steps, `Search` → `Results` (one card per city) → `Plan`
  (numbered steps). State lives in the URL; opening a trip is a history entry.
  The map only shows the cities you can reach, or the one trip you opened.
- **Claude connector**: `/mcp` is a public, read-only MCP server
  (`src/app/mcp/route.ts`, `src/lib/mcp-tools.ts`) using the same planner. Add
  `https://eurokaefer.vercel.app/mcp` as a custom connector in Claude.

## Develop

```bash
npm install
npm run dev              # http://localhost:3000, fetches live data
npm run typecheck && npm run lint
npm run snapshot         # save the live feed to data/snapshot.json
npm run engine:sanity    # ask the planner real questions and check the answers
```

No environment variables are needed.

Data from [Movacar](https://movacar.com). Not affiliated with Movacar.

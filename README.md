# Examensradar

**Dein Examen ist durch. Wir sagen dir, wann die Noten da sind.**

Email notifications when a German Justizprüfungsamt (JPA) publishes exam results. Double opt-in, one-click unsubscribe, no account: subscriptions are managed through a magic link.

Stack: TanStack Start, tRPC, Drizzle on Bun SQLite, Tailwind v4.

## Getting started

```bash
mise install                    # Bun
bun install
cp .env.example .env.local      # every variable is explained there
bun run db:migrate && bun run db:seed
bun run dev                     # http://localhost:3000
```

`bun run check` runs everything CI runs: type check, Biome, knip and the tests (including the layering rules in `src/architecture.test.ts`). The remaining commands are in `package.json`.

## License

Private

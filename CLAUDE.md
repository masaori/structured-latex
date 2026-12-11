# CLAUDE.md

This is the structured text system (the source of truth for the input language, the resolver, the generators, and the renderers).
What it owns is in [README.md](README.md); next steps and open problems are in [MEMORY.md](MEMORY.md).

- Write everything in this repository (docs, comments, messages, commit messages) in English.

## Pass the checks after every change

```sh
pnpm install --frozen-lockfile   # first time only (requires Node 22.18 or later)
npm run check                    # ER definitions freshness → generated files freshness → type check → dependency direction → unit tests → negative type tests
```

- Actions (`.github/workflows/check.yml`) runs the same `npm run check` on pushes to main and on pull requests.
  After merging into main, confirm that the run passed.
- When you make a change, update [MEMORY.md](MEMORY.md) in the same commit.

## Relationship with consumers

- Consumers (such as `masaori/math`) read this repository as a submodule pinned to a commit
  (see "How consumers read this system" in the README). Merging into main has no effect on a consumer until the consumer advances its pinned commit.
- If you change something the consumers' papers use (the input language types, the generator CLI, `tsconfig.base.json`, `renderers/`),
  advance the pinned commit to that commit in the consumer's repository and confirm that the consumer's paper checks (each paper's `npm run check`) pass.
  Follow the consumer repository's rules for advancing the pinned commit (in `masaori/math`, "Shared tools" in its CLAUDE.md).

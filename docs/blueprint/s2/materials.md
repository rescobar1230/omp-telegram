# Materials: Slice 2

Brownfield: the project's own toolchain stays (PROTOCOL §18). Nothing is added, removed, or re-pinned in this Slice.

## Runtime

- Node.js **22.19.0**. Source of truth: `.github/workflows/validate.yml` (`node-version: 22.19.0`) and `package.json` `engines.node: ">=22.19.0"`. The repo has no `.nvmrc`; CI's `setup-node` pin is the version file.
- Node must be built with TypeScript type-stripping (`node -p process.features.typescript` prints `strip`). A distro Node without it fails every test with `ERR_NO_TYPESCRIPT`. When the host Node lacks it, install the official build into a scratch directory and put its `bin` first on `PATH` (PROTOCOL §16):
  ```sh
  R=$(mktemp -d); curl -fsSL https://nodejs.org/dist/v22.19.0/node-v22.19.0-linux-x64.tar.xz | tar -xJ -C "$R"
  export PATH="$R/node-v22.19.0-linux-x64/bin:$PATH"
  ```
- Package manager: npm, `package-lock.json` lockfileVersion 3. Every worktree runs `npm ci` once before its first command (Slice 1 retro finding 6).
- Supported platforms: Linux and Windows. macOS is unsupported (`AGENTS.md` §7); no command, row, or CI job targets it.

## Dependencies (as-built, from `package-lock.json` at the base commit)

| Package | Locked version | Kind |
| --- | --- | --- |
| `typescript` | 6.0.3 | devDependency |
| `@types/node` | 25.9.3 | devDependency |
| `@earendil-works/pi-coding-agent` | 1.0.0 | peerDependency (types only in this Slice) |
| `@earendil-works/pi-ai` | 1.0.0 | peerDependency |
| `@earendil-works/pi-agent-core` | 1.0.0 | peerDependency |
| `@sinclair/typebox` | 0.34.49 | peerDependency (unused in this Slice) |

No dependency is added. Both changed modules need only the language and the existing Pi SDK types.

## Commands

| Purpose | Command |
| --- | --- |
| install | `npm ci` |
| typecheck | `npm run typecheck` |
| lint (Domain DAG) | `SKILL_DIR=.agents/skills/domain-dag bash .agents/skills/domain-dag/scripts/validate-domain-dag.sh --root .` |
| build | `npm run build` |
| build in sync | `npm run build:check` |
| import smoke | `npm run check` |
| single test file | `node --experimental-strip-types --import ./tests/fixtures/canonical-tmpdir.ts --test --test-reporter=spec <path>` |
| domain tests | `node scripts/run-ci-tests.mjs domains all` |
| new `A-` rows | see `### Commands containing a pipe` |
| integration tests | see below |
| domain tests without new rows (Unit 01) | see below |
| integration tests without new rows (Unit 01) | see below |
| red-state check (Unit 01 only) | see below |

### Commands containing a pipe

Copy these verbatim; they hold literal `|` characters that a table cell cannot carry.

New `A-` rows of this Slice:

```sh
node --experimental-strip-types --import ./tests/fixtures/canonical-tmpdir.ts --test --test-reporter=spec --test-name-pattern='^A-(1[1-9]|2[0-9]|30) ' tests/integration.test.ts
```

Integration tests. The eight shards run concurrently, as CI runs them, and the command fails if any shard fails (Slice 1 retro finding 4: sequential shards exceed the 3600 s harness cap; concurrent shards took about 8.5 minutes on this host at the base commit):

```sh
pids=""; for i in 0 1 2 3 4 5 6 7; do node scripts/run-ci-tests.mjs integration "$i/8" > "${TMPDIR:-.}/integration-$i.log" 2>&1 & pids="$pids $!"; done; rc=0; for p in $pids; do wait $p || rc=1; done; tail -n 3 "${TMPDIR:-.}"/integration-*.log; exit $rc
```

Domain tests without new rows (Unit 01). A file whose tests are all skipped exits 0 (probed on Node 22.19.0 in Slice 1):

```sh
node --experimental-strip-types --import ./tests/fixtures/canonical-tmpdir.ts --test --test-concurrency=4 --test-reporter=dot --test-skip-pattern='^(OH-(29|[3-6][0-9])|PC-[0-9]+|A-(1[1-9]|2[0-9]|30)) ' $(ls tests/*.test.ts | grep -v '^tests/integration\.test\.ts$')
```

Integration tests without new rows (Unit 01), shards concurrent:

```sh
pids=""; for i in 0 1 2 3 4 5 6 7; do PI_TELEGRAM_INTEGRATION_SHARD="$i/8" node --experimental-strip-types --import ./tests/fixtures/canonical-tmpdir.ts --test --test-concurrency=1 --test-reporter=tap --test-skip-pattern='^A-(1[1-9]|2[0-9]|30) ' tests/integration.test.ts > "${TMPDIR:-.}/integration-$i.log" 2>&1 & pids="$pids $!"; done; rc=0; for p in $pids; do wait $p || rc=1; done; tail -n 3 "${TMPDIR:-.}"/integration-*.log; exit $rc
```

Red-state check (Unit 01 only). Every new id (`OH-29`–`OH-69`, `PC-01`–`PC-20`, `A-11`–`A-30`, only the ids the test Sheets define) appears exactly once. Every new id is `not ok` except the rows each test Sheet lists under "Passes at red state", which are `ok`. Every Slice 1 row in the same files stays `ok`; `OH-27` no longer appears:

```sh
node --experimental-strip-types --import ./tests/fixtures/canonical-tmpdir.ts --test --test-reporter=tap tests/omp-host.test.ts tests/index.test.ts tests/pi.test.ts; node --experimental-strip-types --import ./tests/fixtures/canonical-tmpdir.ts --test --test-reporter=tap --test-name-pattern='^A-(0[1-9]|[12][0-9]|30) ' tests/integration.test.ts
```

Do not use `npm test` as a completion command: it runs `tests/integration.test.ts` unsharded, which exceeds 10 minutes on this host. CI shards it (`validate.yml`).

Known flake family: the real-process integration tests named "Production separate OS …" can fail once under load. Rerun the failing shard once before treating a failure there as real.

## As-built baseline (base commit `f6046c2`, Node 22.19.0, this host, 2026-12-05)

- typecheck: 0 errors.
- Domain DAG: 0 errors, 0 warnings.
- build:check: `pi-telegram: dist is current`.
- domain tests (`run-ci-tests.mjs domains all`): exit 0.
- integration: all eight `/8` shards exit 0, run concurrently (329 + 315 + 327 + 329 + 331 + 323 + 318 + 330 = 2602 `ok`, 0 `not ok`).
- Known environment failure: with a distro Node lacking type stripping, every file fails with `ERR_NO_TYPESCRIPT`. Not a code failure.

## Credentials manifest

None in this Slice. Tests use the existing fake bot token `123:abc` and fake fetch; no real Telegram call is made.

## Fixtures manifest

No fixture is added. Rows read the Slice 1 fixture already on `main`:

| Repo path | Source | Real or derived |
| --- | --- | --- |
| `tests/fixtures/omp-19.4.0-extension-events.json` | On `main` since Slice 1 (`docs/blueprint/s1/materials.md` §Fixtures manifest). Unchanged. | derived |

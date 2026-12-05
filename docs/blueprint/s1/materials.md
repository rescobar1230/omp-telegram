# Materials: Slice 1

Brownfield: the project's own toolchain stays (PROTOCOL §18). Nothing is added, removed, or re-pinned in this Slice.

## Runtime

- Node.js **22.19.0**. Source of truth: `.github/workflows/validate.yml` (`node-version: 22.19.0`) and `package.json` `engines.node: ">=22.19.0"`. The repo has no `.nvmrc`; CI's `setup-node` pin is the version file.
- Node must be built with TypeScript type-stripping (`node -p process.features.typescript` prints `strip`). A distro Node without it fails every test with `ERR_NO_TYPESCRIPT`. When the host Node lacks it, install the official build into a `mktemp -d` directory and put its `bin` first on `PATH` (PROTOCOL §16):
  ```sh
  R=$(mktemp -d); curl -fsSL https://nodejs.org/dist/v22.19.0/node-v22.19.0-linux-x64.tar.xz | tar -xJ -C "$R"
  export PATH="$R/node-v22.19.0-linux-x64/bin:$PATH"
  ```
- Package manager: npm, `package-lock.json` lockfileVersion 3.

## Dependencies (as-built, from `package-lock.json` at the base commit)

| Package | Locked version | Kind |
| --- | --- | --- |
| `typescript` | 6.0.3 | devDependency |
| `@types/node` | 25.9.3 | devDependency |
| `@earendil-works/pi-coding-agent` | 1.0.0 | peerDependency (types only in this Slice) |
| `@earendil-works/pi-ai` | 1.0.0 | peerDependency |
| `@earendil-works/pi-agent-core` | 1.0.0 | peerDependency |
| `@sinclair/typebox` | 0.34.49 | peerDependency (unused in this Slice) |

No dependency is added. `lib/omp-host.ts` uses only the language and the existing `ExtensionAPI` type.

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
| single integration row | see `### Commands containing a pipe` below |
| domain tests | `node scripts/run-ci-tests.mjs domains all` |
| integration tests | see below |
| domain tests without new rows (Unit 01) | see below |
| integration tests without new rows (Unit 01) | see below |
| red-state check (Unit 01 only) | see below |

### Commands containing a pipe

Copy these verbatim; they hold literal `|` characters that a table cell cannot carry.

Single integration row (all `A-` rows):

```sh
node --experimental-strip-types --import ./tests/fixtures/canonical-tmpdir.ts --test --test-reporter=spec --test-name-pattern='^A-(0[1-9]|10) ' tests/integration.test.ts
```

Integration tests:

```sh
for i in 0 1 2 3 4 5 6 7; do node scripts/run-ci-tests.mjs integration "$i/8" || exit 1; done
```

Domain tests without new rows (Unit 01). A file whose tests are all skipped exits 0 (probed on Node 22.19.0):

```sh
node --experimental-strip-types --import ./tests/fixtures/canonical-tmpdir.ts --test --test-concurrency=4 --test-reporter=dot --test-skip-pattern='^(OH|A)-[0-9]+ ' $(ls tests/*.test.ts | grep -v '^tests/integration\.test\.ts$')
```

Integration tests without new rows (Unit 01):

```sh
for i in 0 1 2 3 4 5 6 7; do PI_TELEGRAM_INTEGRATION_SHARD="$i/8" node --experimental-strip-types --import ./tests/fixtures/canonical-tmpdir.ts --test --test-concurrency=1 --test-reporter=tap --test-skip-pattern='^A-[0-9]+ ' tests/integration.test.ts || exit 1; done
```

Red-state check (Unit 01 only). Every `OH-` and `A-` id appears. Every id is `not ok` except the characterization rows `OH-28` and `A-10`, which pin as-built Pi behaviour and are `ok` (PROTOCOL §18 characterization; they are outside the red-state proof), the static row `OH-26`, which reads only the source text of the verbatim stub `lib/omp-host.ts` and is `ok` (Amendment A2; it is outside the red-state proof), and the regression pins `A-01`, `A-03`, `A-04`, `A-06`, `A-07`, which the as-built runtime already meets under omp events and are `ok` (Amendment A3; they are outside the red-state proof):

```sh
node --experimental-strip-types --import ./tests/fixtures/canonical-tmpdir.ts --test --test-reporter=tap tests/omp-host.test.ts tests/index.test.ts; node --experimental-strip-types --import ./tests/fixtures/canonical-tmpdir.ts --test --test-reporter=tap --test-name-pattern='^A-(0[1-9]|10) ' tests/integration.test.ts
```

Do not use `npm test` as a completion command: it runs `tests/integration.test.ts` unsharded, which exceeds 10 minutes on this host. CI shards it the same way (`validate.yml`).

## As-built baseline (base commit, Node 22.19.0, this host)

- typecheck: 0 errors.
- Domain DAG: 0 errors, 0 warnings (76 source files, 389 local edges).
- build:check: in sync.
- domain tests: every file except `integration.test.ts` passes (73 files).
- integration: all eight `/8` shards exit 0 (327 + 313 + 326 + 328 + 331 + 321 + 317 + 329 = 2592 `ok`, 0 `not ok`).
- Known environment failure: with a distro Node lacking type stripping, every file fails with `ERR_NO_TYPESCRIPT`. Not a code failure.

## Credentials manifest

None in this Slice. Tests use the existing fake bot token `123:abc` and fake fetch; no real Telegram call is made.

## Fixtures manifest

| Repo path | Source | Real or derived |
| --- | --- | --- |
| `tests/fixtures/omp-19.4.0-extension-events.json` | Authored during drafting at `docs/blueprint/s1/fixtures/tests/fixtures/omp-19.4.0-extension-events.json`, extracted from `omp: extensibility/extensions/types.ts` `ExtensionAPI.on(event: "…")` overloads in the host reference tarball named in `index.md`. | derived |

# LOU-10 — Installed Skill Evidence

Eight authentic upstream, project-scoped skills installed at `.opencode/skills/`
and read by the implementing agent before implementation. Each entry records
the local path, the upstream source it was verified against, its version
metadata, and concrete read evidence (files actually opened, with citations).

Authenticity check method: for each skill, the local `SKILL.md` was fetched
from the upstream GitHub repository and `diff`ed against the installed copy.
All eight are byte-identical to upstream (verified 2026-11-29). No fabricated
substitutes; nothing was hand-written into `.opencode/skills/`.

## 1. karpathy-guidelines

- Local path: `.opencode/skills/karpathy-guidelines/SKILL.md`
- Source: `forrestchang/andrej-karpathy-skills` (repo now `multica-ai/andrej-karpathy-skills`), `skills/karpathy-guidelines/SKILL.md`
- Version: no version field; frontmatter `license: MIT`
- Verification: `diff` vs upstream raw file → identical
- Read: loaded via the `skill` tool; full file read. Evidence:
  - §1 "Think Before Coding — Don't assume. Don't hide confusion. Surface tradeoffs."
  - §2 "Simplicity First — Minimum code that solves the problem. Nothing speculative. No features beyond what was asked."
  - §4 "Goal-Driven Execution — Transform tasks into verifiable goals."
- Applied: minimal route tree (root + signup + chat), no speculative message
  protocol beyond rendering incoming WS frames, verifiable test criteria per
  scenario.

## 2. vercel-react-best-practices

- Local path: `.opencode/skills/vercel-react-best-practices/SKILL.md`
- Source: `vercel-labs/agent-skills`, `skills/react-best-practices/SKILL.md` (installed dir renamed `vercel-react-best-practices`)
- Version: frontmatter `metadata: author: vercel, version: "1.0.0"`; 70 rules / 8 categories
- Verification: `diff` vs upstream raw file → identical
- Read: loaded via the `skill` tool; SKILL.md read fully, rule index captured.
  Evidence:
  - "Contains 70 rules across 8 categories, prioritized by impact"
  - Priority 1 "Eliminating Waterfalls (CRITICAL)" — `async-parallel` etc.
  - "client-swr-dedup — Use SWR for automatic request deduplication" (TanStack
    Query provides this; hence query cache for `/me`)
  - `rerender-move-effect-to-event`, `js-early-exit` applied in WS client.
- Applied: single `/me` query deduped via Query; WS state updates batched;
  no waterfalls in the entry path (one request on load).

## 3. web-design-guidelines

- Local path: `.opencode/skills/web-design-guidelines/SKILL.md`
- Source: `vercel-labs/agent-skills`, `skills/web-design-guidelines/SKILL.md`; bundled rule snapshot pinned to `vercel-labs/web-interface-guidelines` commit `434b7f91364665f2f733b310ec54809bf8f37937` (SHA-256 `d246b026…0234`)
- Version: frontmatter `metadata: author: vercel, version: "1.1.0"`
- Verification: `diff` vs upstream raw file → identical
- Read: loaded via the `skill` tool; then read the bundled
  `references/command.md` (191 lines, all rules) as the skill instructs.
  Evidence (rule citations from command.md):
  - "Icon-only buttons need `aria-label`"; "Async updates (toasts, validation) need `aria-live='polite'`"
  - "Submit button stays enabled until request starts; spinner during request"
  - "Errors inline next to fields; focus first error on submit"
  - "Inputs need `autocomplete` and meaningful `name`"; "Disable spellcheck on emails… (`spellCheck={false}`)"
  - "Loading states end with `…`"; "Error messages include fix/next step"
- Applied: signup form labels/autocomplete/spellcheck, `aria-live` status
  region for connection state and errors, `…` in loading labels, retry
  buttons that state the next step.

## 4. react-router

- Local path: `.opencode/skills/react-router/SKILL.md`
- Source: `TanStack/router`, `packages/react-router/skills/react-router/SKILL.md`
- Version: frontmatter `metadata: library: tanstack-router, library_version: '1.166.2'`
- Verification: `diff` vs upstream raw file → identical
- Read: loaded via the `skill` tool; full file read. Evidence:
  - "Full Setup: File-Based Routing with Vite" — `tanstackRouter({ target: 'react', autoCodeSplitting: true })` must come before `react()` in plugins.
  - "REQUIRED — without this, Link/useNavigate/useSearch have no type safety" (`declare module '@tanstack/react-router' { interface Register … }`)
  - Hooks: `useRouter`, `useNavigate`, `useLoaderData`, `useSearch`, `Link`, `Outlet`, `CatchBoundary`.
  - "Create the router once … Do NOT recreate the router on auth changes."
- Applied: `vite.config.ts` plugin order, `routeTree.gen.ts`, `Register`
  declaration in `src/main.tsx`, single router instance with `Wrap` for the
  QueryClient provider.

## 5. router-query

- Local path: `.opencode/skills/router-query/SKILL.md`
- Source: `TanStack/router`, `packages/react-router/skills/compositions/router-query/SKILL.md`
- Version: frontmatter `metadata: library: tanstack-router, library_version: '1.166.2'`
- Verification: `diff` vs upstream raw file → identical
- Read: loaded via the `skill` tool; full file read. Evidence:
  - "CRITICAL: Set `defaultPreloadStaleTime: 0` when using TanStack Query."
  - "QueryClient in Router Context" — `context: { queryClient }` + `Wrap: ({children}) => <QueryClientProvider client={queryClient}>`
  - "Core Pattern: Static `query` in Loader + `useSuspenseQuery` in Component" with `staleTime: 'static'`
  - "Error Handling with `useQueryErrorResetBoundary`" — reset boundary + `router.invalidate()` retry button.
- Applied: `defaultPreloadStaleTime: 0`, queryClient in router context, root
  loader does a static `/me` query, error screen uses the query error reset
  boundary pattern with a manual retry that revalidates.

## 6. auth-and-guards

- Local path: `.opencode/skills/auth-and-guards/SKILL.md`
- Source: `TanStack/router`, `packages/router-core/skills/router-core/auth-and-guards/SKILL.md`
- Version: frontmatter `metadata: library: tanstack-router, library_version: '1.171.15'`
- Verification: `diff` vs upstream raw file → identical
- Read: loaded via the `skill` tool; full file read. Evidence:
  - "Protect routes with `beforeLoad` + `redirect()` in a pathless layout route (`_authenticated`)"
  - "Router Context for Auth State" — `createRootRouteWithContext` + `RouterProvider` `context` prop, router created once with placeholder.
  - "Non-Redirect Auth (Inline Login)" — show the login form in place of the `Outlet`, keep the URL unchanged.
  - "HIGH: Auth check in component instead of beforeLoad — Component-level auth checks cause a flash of protected content before the redirect."
- Applied: the app uses the inline-auth pattern (root checks `/me`; unauth
  renders the signup form in place of the chat outlet), `/me` is checked in a
  loader (before render), and the session cookie — not client state — is the
  source of truth.

## 7. shadcn

- Local path: `.opencode/skills/shadcn/SKILL.md`
- Source: `shadcn-ui/ui`, `skills/shadcn/SKILL.md`
- Version: no version field in frontmatter; tracks the live registry via `npx shadcn@latest`
- Verification: `diff` vs upstream raw file → identical
- Read: loaded via the `skill` tool; SKILL.md read fully, plus the rule files
  it requires for this work:
  - `rules/chat.md` (507 lines): "Scrollable threads use MessageScroller",
    "Message rows use Message", "Message surfaces use Bubble", "System notes
    and dividers use Marker"; `MessageScrollerProvider autoScroll`,
    `MessageScrollerItem messageId scrollAnchor`, `MessageScrollerButton`.
  - `rules/forms.md` (192 lines): "Forms use `FieldGroup` + `Field`";
    validation "uses `data-invalid` + `aria-invalid`".
  - `rules/styling.md` (185 lines): semantic colors only, "No `space-y-*`…
    use `gap-*`", `size-*` over `w-* h-*`, `cn()` for conditional classes.
  - `cli.md`: `init`/`add`/`info` flags; "Only use the flags documented
    below. Do not invent or guess flags."
- Applied: components added via `npx shadcn@latest add` (button, input,
  field, badge, card, alert, skeleton, separator, sonner, avatar, spinner,
  message-scroller, message, bubble, marker); signup form uses FieldGroup/
  Field with data-invalid/aria-invalid; chat uses MessageScroller/Message/
  Bubble/Marker composition; semantic tokens everywhere.

## 8. playwright-cli

- Local path: `.opencode/skills/playwright-cli/SKILL.md`
- Source: `microsoft/playwright-cli`, `skills/playwright-cli/SKILL.md`
- Version: no version field; frontmatter `allowed-tools: Bash(playwright-cli:*) Bash(npx playwright:*)`
- Verification: `diff` vs upstream raw file → identical
- Read: loaded via the `skill` tool; SKILL.md read fully (command surface).
  Evidence:
  - Quick start: `playwright-cli open` / `goto` / `click e15` / `type` / `snapshot` / `close`.
  - "If global `playwright-cli` command is not available, try a local version via `npx playwright cli`. It needs Playwright 1.59 or newer: `npx --no-install playwright --version`"
  - Storage: `cookie-list`, `cookie-get`, `state-save/state-load`; Tabs: `tab-new`, `tab-list`, `tab-close`; "Multi-tab workflow" example.
  - `find "Sign in"` for snapshot search; `eval` for DOM inspection.
- Applied: used `npx playwright cli` (playwright-cli) to drive a real browser
  for the signup, refresh, session-error, independent-tab, tab-close,
  EDS-outage/recovery and rapid-retry scenarios.

## Update: monorepo restructure (apps/web)

The app was moved into an npm workspace at `apps/web` (root keeps the Vite+
toolchain config, skills, and e2e infra). All eight skills above remain
installed at the repo root under `.opencode/skills/`, byte-identical to the
upstream files listed above; the verification table is unchanged. The
"Applied" file paths in sections 4-8 now live under `apps/web/` (e.g.
`apps/web/vite.config.ts`, `apps/web/src/main.tsx`). The browser checks were
re-run after the restructure against the real chat server + EDS + disposable
Postgres/Redis (10/10 passing) and remain reproducible from a clean checkout
via `CHAT_SERVER_DIR` and `EDS_DIR` (see README).

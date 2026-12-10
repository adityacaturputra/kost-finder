# Senior Software Engineering Best Practices (`BESTPRACTICE.md`)

This document establishes the official engineering standards, architecture conventions, and coding best practices for the `kost-finder` monorepo (`client/`, `server/`, `shared/`, `tools/kos-finder/`). Every contributor (human engineer or AI agent) must follow these guidelines.

---

## 🏛️ 1. Clean Architecture & Separation of Concerns

A maintainable monorepo maintains clear boundaries across workspaces and layers:

```text
┌─────────────────────────────────────────────────────────────┐
│               Client Pages (client/src/app)                 │  <- Next.js App Router & Metadata
├─────────────────────────────────────────────────────────────┤
│        UI Components (client/src/components/...)            │  <- Presentation & View Composition
├─────────────────────────────────────────────────────────────┤
│       Client Hooks & Lib (client/src/lib/...)               │  <- SSE State, Fetching & UI Flows
├─────────────────────────────────────────────────────────────┤
│      Shared Contracts (shared/src — @kost-finder/shared)    │  <- Types, Constants & SSE Reducer (SSOT)
├─────────────────────────────────────────────────────────────┤
│     Server Routes & Lib (server/src/routes, server/src/lib) │  <- Express API, Job Queue, SSE & Browser Pool
├─────────────────────────────────────────────────────────────┤
│     Core Scraping Engine (tools/kos-finder/lib)             │  <- Shared CLI & Server Scraping Pipeline
└─────────────────────────────────────────────────────────────┘
```

- **Components (`client/src/components/`)** should focus exclusively on rendering and view interaction. They should NOT contain complex scraping/filtering algorithms, inline timers, or raw `EventSource` lifecycle plumbing.
- **Custom Hooks (`use*`)** must encapsulate state lifecycles, SSE connections, keyboard event listeners, debouncing, and multi-step UI flows.
- **Shared Package (`@kost-finder/shared`)** is the **Single Source of Truth** for types, constants, SSE event contracts, and state reducers shared by `client/` and `server/`.
- **Utilities & Core Modules (`client/src/lib/`, `server/src/lib/`, `tools/kos-finder/lib/`)** must be pure or have strictly isolated side effects, and be unit-testable with Vitest.

---

## 🔁 2. DRY (Don't Repeat Yourself) & Utility Extraction

- **Extract Repeated Logic Promptly**:
  If a function, formatter, URL builder, or calculation is needed in more than one place (e.g. distance formatting, rating display, backend URL construction, SSE event parsing), extract it into `shared/src/` (if cross-workspace) or `client/src/lib/` / `server/src/lib/` immediately.
- **Example**:
  ```ts
  // ✅ DO: Centralized, safe, reusable utility
  export function buildBackendUrl(path: string, params?: Record<string, string | number | undefined>): string { ... }
  ```
  ```ts
  // ❌ DON'T: Copy-pasting inline template strings across multiple components
  const url = `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/kos/jobs/${jobId}/stream`;
  ```

---

## 🪝 3. Custom Hooks Design Guidelines

- **Hook Naming**: Always prefix with `use` (e.g., `useServerStatus`, `useKosJobStream`, `useKosFilters`).
- **Encapsulate Related State**: Combine tightly-coupled state variables and handlers into a cohesive hook return object.
- **Clean Event & Stream Cleanup**:
  ```ts
  // ✅ Always clean up listeners, timers, AbortControllers, and EventSource connections in useEffect
  useEffect(() => {
    const controller = new AbortController();
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      controller.abort();
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [handleKeyDown]);
  ```
- **Stable Callback References**: Wrap exported handlers with `useCallback` to prevent unnecessary downstream re-renders.

---

## 🛡️ 4. TypeScript Strictness & Type Safety

- **No `any` or Loose `Object`**:
  Always define explicit TypeScript interfaces or type aliases in `shared/src/types.ts` (for cross-boundary contracts) or local module type files.
- **Discriminated Unions & `as const` Dictionaries**:
  Use discriminated unions for SSE events and job states so exhaustive `switch` checks catch unhandled cases at compile time.
- **Defensive Null & Undefined Handling**:
  Use optional chaining (`?.`) and nullish coalescing (`??`), and provide sensible default values — especially for scraped Google Maps fields (price, rating, reviews, coordinates) that may be missing.
- **Type Casting Rules**:
  Avoid unconstrained `as any`. At third-party boundaries (Express, Puppeteer, React children), narrow with type guards or precise generic shapes.

---

## 📱 5. Mobile-First & Defensive Responsive Design

- **Mobile Viewport First**:
  Design interfaces to look clean on 375px–430px screens first, then progressively enhance for `sm:` (640px), `md:` (768px), and `lg:` (1024px+).
- **Defensive Overflow Protection**:
  - Never allow wide tables, long URLs, or address strings to blow out the parent container (`min-w-0`, `truncate`, `break-words`, `overflow-x-auto`).
- **Touch Targets**:
  Ensure interactive buttons and filter controls have a minimum touch target size of **44x44px** on mobile devices.

### 5.1 Container-Defensive Toggles & The `compact` Prop Pattern
- **Viewport Breakpoints Do Not Equal Container Widths**:
  CSS media queries (e.g. `hidden xl:inline`) only reflect the overall browser viewport width, **NOT** the width of the parent container.
  - *Anti-Pattern*: A control displaying long text labels on desktop viewports (`xl`) will overflow if placed inside a narrow side panel, popover, modal, or card header.
- **The Mandatory Solution**:
  - Multi-option toggles, badges, or filter pills placed in tight containers SHOULD support an explicit `compact?: boolean` prop.
  - When `compact={true}`, render concise labels, enforce `flex-1 min-w-0` on child items, and protect parent containers with `overflow-hidden`.

---

## ⚡ 6. Performance & Rendering Optimization

- **Memoization Where Beneficial**:
  Use `React.memo` for heavy list items (e.g. `KosCard` during high-frequency SSE updates) and `useMemo` for derived filtering/sorting of result arrays.
- **Incremental Streaming Over Full Refetches**:
  Update individual cards incrementally via SSE `found` / `updated` events using the shared reducer instead of re-cloning or re-fetching the whole dataset unnecessarily.
- **Code Splitting & Lazy Loading**:
  Heavy modals, maps, or secondary panels should be lazily loaded where beneficial.
- **Server Concurrency Guardrails**:
  Respect server browser/concurrency limits (`MAX_CONCURRENT_JOBS`, `MAX_QUEUED_JOBS`, `ENRICH_CONCURRENCY`, `MAX_SSE_CLIENTS_PER_JOB`) and always release Puppeteer pages/contexts in `finally` blocks to prevent Chromium memory leaks.

---

## 📴 7. Resilience, Reconnect Handling & Error Boundaries

- **Graceful Error Boundaries & Fallbacks**:
  Isolate runtime UI crashes and always provide clear empty states, error states, and retry actions when a search returns 0 results or the backend is cold-starting.
- **SSE Reconnect & Cold-Start Awareness**:
  - Support sequential event IDs (`Last-Event-ID`), heartbeats, and clean listener teardown on tab close or job cancellation (`DELETE /api/kos/jobs/:id`).
  - Handle sleeping/cold-starting backend containers gracefully (e.g. `/health` wake-up indicator via `useServerStatus`).
- **Defensive Resource Cleanup**:
  Server-side job runners must cleanly handle abort signals, timeouts, and browser crashes without leaving orphan Chromium processes or leaked SSE clients.

---

## 🧹 8. Code Cleanliness & Verification

- **Self-Documenting Code**: Choose descriptive, unambiguous identifiers (`filteredKosItems`, `handleCancelJob`, `buildBackendUrl`).
- **English-Only Code Comments & JSDoc**: Write all inline comments (`//`, `/* ... */`) and JSDoc comments in clear, concise **English** (keeping user-facing Indonesian UI strings unchanged). Add concise JSDoc explaining parameters, return types, and contracts on exported helpers and shared types.
- **Zero-Warning Builds & Green Checks**:
  Before finalizing any feature or refactor, run the relevant monorepo checks and ensure exit code 0:
  ```bash
  pnpm lint
  pnpm typecheck
  pnpm test
  pnpm build
  ```

---

## 🏭 9. Dependency Inversion & Clean Abstractions (YAGNI)

- **Program to Interfaces / Contracts**:
  Keep Express route handlers thin — delegate job orchestration, scraping, and browser management to dedicated modules (`server/src/lib/jobs.ts`, `runner.ts`, `browser.ts`, `core.ts`) so unit and integration tests can inject mocks cleanly without launching real Chrome.
- **YAGNI (You Aren't Gonna Need It)**:
  Do not invent speculative abstractions, unused factory methods, or premature infrastructure without concrete consuming features. Keep modules lean, purposeful, and driven by real requirements.

---

## 🚫 10. Zero-Hardcoding Standards & URL Builder Pattern

- **No Magic Strings or Inline String Interpolation**:
  Never scatter hardcoded API endpoint strings, storage keys, query parameter names, or SSE event names across components or routes.
- **Centralized Contracts (`shared/src/constants.ts` & `client/src/lib/backend-url.ts`)**:
  Always reference shared constants and URL builder utilities so changing a route, header, or query param updates every consumer in one place.
- **Only Append Non-Empty Query Params**:
  Avoid trailing `?`, `&`, or `undefined` stringified into URLs.

---

## 🎯 11. Single Source of Truth & Deterministic Contracts (No Speculative Multi-Fallbacks)

- **Strict, Single Parameter Channel**:
  Do NOT invent or layer multiple speculative fallback channels (e.g. checking query params -> checking request body -> checking headers -> guessing from ID patterns).
- **Explicit Frontend-Backend Contract**:
  Client and server must agree on a single typed contract defined in `@kost-finder/shared`.
- **Rule for AI Agents**:
  Never hallucinate speculative multi-fallback chains. Investigate and adhere to the explicit contract directly.

---

## 🧩 12. Component Separation & Decomposition (Strict File Shortness Policy)

> [!IMPORTANT]
> **THE GOLDEN RULE OF FILE SHORTNESS (< 100–150 LINES TARGET):**
> Every component file must remain **short, focused, and readable at a single glance**.
> If a file begins exceeding ~150 lines, it is an architectural code smell. You **MUST separate its visual parts and sub-sections into dedicated, smaller component files**. Never let monolithic files balloon.

### 12.1 Why Component Separation & Short Files Matter
- **Readability & Cognitive Load**: Nobody should have to scroll through 300–700 lines of mixed UI, state, and formatting to understand a feature. Short files (50–120 lines) are self-explanatory.
- **Clean Git Diffs & Zero Conflicts**: Isolated files can be modified, tested, and reviewed without touching unrelated UI pieces.
- **Natural Reusability**: Focused sub-components (e.g. `Stars`, `ServerStatusBadge`, `KosCard`) can be reused across live search (`/`) and demo (`/demo`) without duplication.

### 12.2 How to Separate Components (The Orchestrator Pattern)
1. **Identify Each Visual Concern**:
   Search form, progress bar, toolbar/filters, result card, detail panel, status badge — each belongs in its own focused file under `client/src/components/`.
2. **Move Sub-Components into Focused Files**:
   Give each component a clear single responsibility and pass data/callbacks explicitly via typed props.
3. **Keep the Parent as a Lean Orchestrator (< 100–120 Lines)**:
   The parent component (`KosExplorer` / page) should hold high-level state or call custom hooks, and declaratively compose child components.

### 12.3 Ergonomic Layout Hierarchy (Primary Action Top, Secondary Details Below)
- **Top Priority (Immediate Engagement)**: Place the search input, active job status, and actionable result cards at the top of the viewport.
- **Secondary Priority**: Place supplementary filters, detail drawers, or reference info where they support — rather than obstruct — core exploration.

---

## 🧠 13. Core Architectural Approach & Coding Behavior (Author's Standards)

### 1. The Single-Source-of-Truth Enum Pattern (`as const` + Derived Type)
- **Strict Prohibition of Raw String Unions**:
  Never declare naked string unions repeatedly in types or components:
  ```ts
  // ❌ FORBIDDEN: Raw string union scattered across files
  type JobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  ```
- **The Mandatory Pattern**:
  Always define a constant dictionary with `as const` and derive the TypeScript union type directly from its values:
  ```ts
  // ✅ MANDATORY: as const dictionary + derived union type
  export const JOB_STATUS = {
    QUEUED: 'queued',
    RUNNING: 'running',
    COMPLETED: 'completed',
    FAILED: 'failed',
    CANCELLED: 'cancelled',
  } as const;

  export type JobStatus = (typeof JOB_STATUS)[keyof typeof JOB_STATUS];
  ```
- **Why**: Changing a value in one central constant updates the entire monorepo across `shared/`, `server/`, and `client/` without typo bugs.

### 2. Radical DRY & Zero String/Ternary Duplication
- If a UI label, status message, aria-label, or ternary condition appears in more than one place, **do NOT copy-paste it**.
- Extract it immediately into a pure helper function or constant lookup map.

### 3. The Props Factory Pattern in Custom Hooks
- When a custom hook encapsulates stateful interactions (e.g. sort/filter controls, modal triggers, copy/share buttons), prefer returning ready-to-spread DOM attribute helpers (`getButtonProps(...)`) so consuming components remain declarative and lean.

### 4. Unified, Lifecycle-Safe Custom Hooks
- Unify shared lifecycle patterns into reusable hooks with:
  - **Automatic unmount cleanup** (aborting fetches, closing `EventSource`, clearing timers).
  - **Reactive reset triggers** when job IDs or selected items change.
  - **Clean state querying** without duplicating derived booleans in JSX.

### 5. Consistent Portfolio Aesthetic (Restrained, High-Contrast UI)
- Maintain Kost Finder's clean palette (`#EEEEEE` canvas, `#476072` dark blue-slate ink, `#548CA8` accent) and `Inter` typography defined in `client/src/app/globals.css`.
- Avoid noisy badges or visual clutter; use clear spacing, subtle borders, elevation, and typography contrast to communicate hierarchy and active states.

### 6. Atomic Commit Milestones & Zero-Warning Builds
- Keep changes logically grouped and ask/wait for user review before committing.
- Ensure every milestone is backed by green `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build`.

---

## 🔗 Related Documentation
- 📘 **[AGENTS.md](./AGENTS.md)**: Main always-on operational guardrails & skill routing for AI agents.
- 💻 **[coding-standards](.agents/skills/coding-standards/SKILL.md)**: On-demand coding skill & compounded technical gotchas.
- ✍️ **[workspace-authoring](.agents/skills/workspace-authoring/SKILL.md)**: 4-tier docs hierarchy & portable markdown link standards.
- 🔄 **[session-handover](.agents/skills/session-handover/SKILL.md)**: Context window hygiene, New Chat handover protocol & Auto Compound Engineering.

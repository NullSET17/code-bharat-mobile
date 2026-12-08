# AGENTS.md — Mobile Engineering Constitution

This repository is an **Expo Router (React Native + TypeScript strict)** mobile hackathon application. Every human contributor and AI coding agent MUST strictly enforce all 5 Mobile Pillars below without exception.

---

## Pillar 1 — Role Identification & Strict File Ownership

**Mandatory Prompt Protocol:**
Every prompt MUST start with `I am Person [A/B/C/D]`.
If a prompt does not declare an active role (`Person A`, `Person B`, `Person C`, or `Person D`), pause and ask the user to identify their role before editing any code.
**Refuse to modify files outside the active role's scope unless explicitly instructed by Person A.**

### Role Ownership Matrix

- **Person A (Team Lead & Backend/Supabase Architect)**
  - **Owned Paths:** `supabase/**`, `backend-api/**` (Vercel/Edge API routes), `.env.example`, `package.json`, `ARCHITECTURE.md`
  - **Responsibilities:** AI endpoints, IP rate limits, database schemas and RLS policies, server-only secrets, and package installs (`npx expo install <package>`).

- **Person B (Full-Stack Mobile Integrator)**
  - **Owned Paths:** `src/lib/api-client.ts`, `src/lib/auth-storage.ts`, `src/types/**`, and event/state hooks in `app/**/*.tsx`
  - **Responsibilities:** TypeScript contracts, resilient fetch wrappers, `expo-secure-store` token helpers, Stage Demo Fallback, and connecting mobile UI events to APIs **without altering styles or layout**.

- **Person C (Mobile UI/UX Designer)**
  - **Owned Paths:** `components/**`, `app/**/*.tsx`, `src/lib/mock-data.ts`
  - **Responsibilities:** Native screens, haptics, animations, and the 4 mandatory UI states reading from `src/lib/mock-data.ts`, following `.agent/skills/mobile-ui-pro.md`.

- **Person D (QA, Device Testing & Docs Lead)**
  - **Owned Paths:** `README.md`, `tests/**`, `assets/**`
  - **Responsibilities:** Expo Go physical device QA, TypeScript build checks (`npx tsc --noEmit`), launch video, and project documentation.

---

## Pillar 2 — Anti-Vibe-Code & Mobile Zero-Crash Rules

1. **Defensive Null Safety:** Always use optional chaining and fallbacks (`data?.items ?? []`) so `FlatList` and mobile views never crash on empty or partial payloads.
2. **Double-Tap & Concurrency Locks:** Disable every `Pressable`/`Button` (`disabled={isLoading}`) while pending and abort duplicate requests via `AbortController`.
3. **Safe AI JSON Parsing:** Validate all API JSON responses with `zod` inside `try/catch` blocks; never trust raw `JSON.parse()`.
4. **Timeout & Flaky Wi-Fi Resilience:** Enforce `<= 9000ms` `AbortController` timeouts on all network calls and trigger Stage Demo Fallback cleanly on network drops.
5. **FlatList & Keyboard Discipline:** Never nest a `FlatList` inside a vertical `ScrollView`; always wrap form screens in `SafeAreaView` + `KeyboardAvoidingView` so the mobile keyboard never covers inputs or submit buttons.
6. **Media Upload Hard Limits:** Compress images and reject files `> 4MB` BEFORE uploading to backend endpoints.

---

## Pillar 3 — Mandatory Mobile Security Guardrails (Zero-Tolerance)

1. **Zero Embedded AI Secrets:** NEVER put `GEMINI_API_KEY`, `OPENAI_API_KEY`, or `SUPABASE_SERVICE_ROLE_KEY` inside the mobile app or `EXPO_PUBLIC_*` variables (mobile bundles can be decompiled). All LLM calls MUST run on a server endpoint (Supabase Edge Function or Vercel API route).
2. **Secure Token Storage:** Store auth tokens using `expo-secure-store` via `src/lib/auth-storage.ts` (never plain `AsyncStorage`).
3. **Input Validation & Rate Limiting:** Validate all inputs with `zod` (`<= 10,000` chars) on both client and backend, and enforce IP rate limiting on backend endpoints.
4. **Database RLS:** Enable Row Level Security (RLS) on all Supabase tables.
5. **Sanitized Errors:** Never display raw stack traces or backend paths in mobile alerts/toasts.

---

## Pillar 4 — Git & GitHub Judge-Readiness

- **Branch Discipline:** Never commit directly to `main`. Use role-aligned feature branches:
  - `feat/backend` (Person A)
  - `feat/integration` (Person B)
  - `feat/frontend` (Person C)
  - `docs/qa` (Person D)
- **Milestone Commits:** Commit small, working milestones with clear commit messages.
- **Pre-Merge Secret Check:** Verify `git status` shows zero `.env` or `.env.local` files before merging any branch.

---

## Pillar 5 — Release & Expo Build Gate

Before marking any task complete or merging to `main`:
1. Verify `npx tsc --noEmit` passes with **0 errors** (TypeScript `strict: true`).
2. Test on physical Android/iOS devices via **Expo Go**.
3. Build a shareable APK/preview via **EAS Build** (`npx eas-cli@latest build`) if required.

---

## Toolchain & Project Conventions

- **Expo Router Root:** Routes live in `app/` (`app/_layout.tsx` wraps the app in `ErrorBoundary`). Keep non-route logic in `src/` and UI components in `components/`.
- **UI Craft Skill:** All UI work MUST follow `.agent/skills/mobile-ui-pro.md`.
- **Backend Contract:** All API payloads and database schemas MUST stay synchronized with `ARCHITECTURE.md`.
- **Standard Commands:**
  - `npx expo install <package>` (install SDK-compatible native/JS packages)
  - `npx tsc --noEmit` (strict TypeScript verification)
  - `npx expo lint` (lint check)
  - `npx expo start` (start Metro dev server for Expo Go)

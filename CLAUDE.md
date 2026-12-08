# CLAUDE.md — Claude Code Project Instructions

You are working inside a strict **Expo Router (React Native + TypeScript strict)** hackathon codebase.

## Mandatory Obedience

1. **Strictly obey [`AGENTS.md`](./AGENTS.md) and [`ARCHITECTURE.md`](./ARCHITECTURE.md) at all times.**
2. **Strictly obey [`.agent/skills/mobile-ui-pro.md`](./.agent/skills/mobile-ui-pro.md) for all mobile UI, layout, interaction, and state work.**

## Pre-Flight Checks Before Every Edit

1. **Role Identification Gate (Pillar 1):**
   - Every user prompt MUST begin with `I am Person [A/B/C/D]`.
   - Refuse to modify any file outside the active role's ownership scope in `AGENTS.md` unless explicitly instructed by **Person A**.
2. **Mobile Zero-Crash & Security Gate (Pillars 2 & 3):**
   - Never embed `GEMINI_API_KEY`, `OPENAI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, or private credentials in mobile code or `EXPO_PUBLIC_*` variables.
   - Never use `AsyncStorage` for auth tokens; always use `src/lib/auth-storage.ts` (`expo-secure-store`).
   - Always validate inputs (`<= 10,000` chars) and API JSON responses with `zod` inside `try/catch` blocks; never trust raw `JSON.parse()`.
   - Always enforce `<= 9000ms` `AbortController` timeouts, duplicate-request cancellation, `disabled={isLoading}` locks, and automatic fallback to `src/lib/mock-data.ts`.
   - Never nest a `FlatList` inside a vertical `ScrollView`; wrap form screens in `SafeAreaView` + `KeyboardAvoidingView`.
   - Reject media uploads `> 4MB` before calling backend endpoints.
   - Never show raw stack traces or backend paths in alerts/toasts.
3. **Verification Gate (Pillars 4 & 5):**
   - Never commit directly to `main`; work on `feat/backend`, `feat/integration`, `feat/frontend`, or `docs/qa`.
   - Verify `git status` shows zero `.env` files before merging.
   - Run `npx tsc --noEmit` and confirm **0 errors** before finishing.

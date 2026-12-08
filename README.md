# Hackathon Mobile App (Expo Router + TypeScript Strict)

A crash-resilient, stage-demo-ready **Expo Router (React Native + TypeScript strict)** mobile application scaffolded with strict role ownership, runtime safety boundaries, secure token storage, and offline/Wi-Fi fallback.

## Engineering Rulebooks & Contracts

- [`AGENTS.md`](./AGENTS.md) — 5 Mobile Pillars (Role Ownership, Anti-Vibe-Code Zero-Crash Rules, Security Guardrails, Git Discipline, Expo Build Gate)
- [`CLAUDE.md`](./CLAUDE.md) — Claude Code enforcement instructions
- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — Living backend/API & Supabase RLS contract
- [`.agent/skills/mobile-ui-pro.md`](./.agent/skills/mobile-ui-pro.md) — Native mobile UI/UX craft skill

## Quick Start

```bash
# 1. Copy public env template (never commit .env or .env.local)
cp .env.example .env.local

# 2. Verify TypeScript strict compilation (0 errors required)
npx tsc --noEmit

# 3. Start Expo Go dev server
npx expo start
```

## Team Roles (Pillar 1)

Every AI or contributor prompt MUST start with `I am Person [A/B/C/D]`:

- **Person A:** Team Lead & Backend/Supabase Architect (`supabase/**`, `backend-api/**`, `.env.example`, `package.json`, `ARCHITECTURE.md`)
- **Person B:** Full-Stack Mobile Integrator (`src/lib/api-client.ts`, `src/lib/auth-storage.ts`, `src/types/**`, event/state hooks in `app/**/*.tsx`)
- **Person C:** Mobile UI/UX Designer (`components/**`, `app/**/*.tsx`, `src/lib/mock-data.ts`)
- **Person D:** QA, Device Testing & Docs Lead (`README.md`, `tests/**`, `assets/**`)

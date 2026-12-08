---
name: mobile-ui-pro
description: Enforces native mobile craft, safe-area & thumb-zone ergonomics, 60-30-10 color & typography, tactile polish, zero broken navigation, and the 4 mandatory UI states for Expo Router screens and components.
---

# Mobile UI Pro Skill

Every screen (`app/**/*.tsx`) and UI component (`components/**`) MUST satisfy every specification below.

---

## 1. Safe Area & Thumb-Zone Ergonomics

- **SafeAreaView Everywhere:** Wrap every screen in `SafeAreaView` (from `react-native-safe-area-context`) so content never collides with notches, Dynamic Island, status bars, or home indicators.
- **Keyboard Discipline:** Wrap all form/input screens in `SafeAreaView` + `KeyboardAvoidingView` (`behavior={Platform.OS === 'ios' ? 'padding' : 'height'}`) so the mobile keyboard never covers inputs or submit buttons.
- **Scroll & List Discipline:** Never nest a `FlatList` inside a vertical `ScrollView`.
- **Touch Target Minimums:** Enforce a minimum **`48px x 48px`** (`minHeight: 48, minWidth: 48`) hit area on every interactive `Pressable`, button, and chip, with **`>= 8px`** spacing (`gap: 8` or higher) between adjacent interactive controls.
- **Thumb-Zone Placement:** Place primary action triggers (e.g., `Analyze Brief`, submit CTAs) inside a bottom-docked action bar within natural bottom thumb reach.

---

## 2. Strict 60-30-10 Color & Typography

- **60% Primary Canvas:** Clean, low-glare background canvas (`#F8FAFC`).
- **30% Elevated Card Surfaces:** Crisp elevated surface cards (`#FFFFFF`) separated by subtle `1px` borders (`#E2E8F0`).
- **10% Single High-Contrast Focal Accent:** One primary action accent (`#2563EB`) reserved for primary CTAs, active step pills, and key focal badges.
- **Readable Mobile Typography:** Minimum **`15px`** body text (`fontSize: 15`) across inputs, helper copy, summaries, action items, and error banners for crisp readability on phone screens.

---

## 3. Native Tactile Polish

- **Haptic Feedback:** Trigger subtle `expo-haptics` feedback on primary button taps (`Haptics.impactAsync`), demo sample chip taps (`Haptics.selectionAsync`), and completed result states (`Haptics.notificationAsync`), wrapped safely so unsupported environments never crash.
- **Execution Telemetry:** Display monospace execution telemetry (latency in `ms`, confidence percentage, and response source/model) inside result cards using platform monospace fonts (`Menlo` on iOS, `monospace` on Android).
- **Concurrency Visual Lock:** Disable interactive triggers (`disabled={isLoading}`) with clear disabled styling while requests are in flight.

---

## 4. Zero Broken Navigation & 4 Mandatory UI States

- **Direct Entry, Zero Dead Controls:** Open directly into the core utility screen (`app/index.tsx`) with zero dead tabs, unimplemented routes, or placeholder buttons.
- **Implement All 4 Mandatory UI States:**
  1. **Empty State:** Display 3 tappable demo chips populated directly from `DEMO_SAMPLES` in `src/lib/mock-data.ts`.
  2. **Skeleton Loading State:** Render animated skeleton placeholder blocks alongside active step pills (e.g., `Validating`, `Edge Request`, `Schema Check`). Never show a bare spinner.
  3. **Populated State:** Render the structured result using defensive null safety (`result.actionItems ?? []`), a one-tap clipboard copy button (`expo-clipboard`) with an inline confirmation feedback banner, and monospace telemetry.
  4. **Non-Blocking Error Banner:** Display a non-blocking inline error banner with a sanitized error message (never raw stack traces or backend paths) and a >= 48px `Retry` trigger.

# RIVAYA — handoff for another ChatGPT account
Last checked: 2026-12-12 (Europe/Paris). This document records repository facts and the latest verified CI events; it does not claim that Apple has approved or released a build unless explicitly stated below.

## 1. Canonical project
- Product: RIVAYA, habit/goal planner and progress tracker.
- GitHub repository: https://github.com/Ismail924/second-project
- App source root: `rivaya-next/`
- iOS native source: `rivaya-next/ios/`
- Shared web app/assets: `rivaya-next/app/src/main/assets/`
- Tests: `rivaya-next/tests/`
- Supabase integration/schema: `rivaya-next/cloud/`
- Bundle ID: `app.rivaya.smart01`
- Apple App ID: `6823716293`
- Apple Developer Team ID: `M2329MH9ZX`
- Supabase project ref in integration notes: `uerhkthubarwrikjtxul`
- Website/support domain used in store docs: `rivayaapp.com`

## 2. Which branch to use
- Latest branch with a verified signed internal TestFlight upload: `release/rivaya-4.5.0-archive-testflight`.
- User-selected development base: `feature/rivaya-widget-polish-441`.
- Work branch created from that base: `feature/rivaya-4.5-optional-shared-goals-steps`.
- Do not assume the feature branch and release branch are identical. Before editing, compare their commits and select the intended base. For continuing from the most recent verified iOS TestFlight build, start by inspecting `release/rivaya-4.5.0-archive-testflight`.

## 3. Verified build and store history
- GitHub Actions run 42117232615, branch `release/rivaya-4.5.0-archive-testflight`, completed SUCCESS on 2026-11-05.
- The run compiled the iOS app and WidgetKit, signed the IPA, uploaded it to App Store Connect and verified the exact build in the personal internal TestFlight group.
- The final Apple confirmation in the job log says: **RIVAYA 4.5.1 (build 46006), processing VALID, available to the personal internal TestFlight group**.
- Run: https://github.com/Ismail924/second-project/actions/runs/42117232615
- Build/test companion run: https://github.com/Ismail924/second-project/actions/runs/42117232684
- Earlier, run 41350683092 on 2026-11-01 successfully verified and replaced all four Russian screenshots in each of two screenshot sets (`APP_IPHONE_67` and `APP_IPHONE_61`), verified zero old screenshots in those sets, and successfully submitted RIVAYA 4.5.0 build 46004 for App Review. That was a separate submission/build from the later 4.5.1 TestFlight upload.
- Screenshot submission run: https://github.com/Ismail924/second-project/actions/runs/41350683092
- Important: the latest evidence in this handoff proves the 4.5.1 build was uploaded to internal TestFlight. It does NOT prove that Apple has approved/released 4.5.1 publicly. The public App Store state must be checked live in App Store Connect before making a release claim. A previous screenshot from the user showed the public store listing still had older images. Do not claim that public listing is current without verifying it.

## 4. Product behaviour and user requirements
- Core navigation: Today, Plan, central add action, Progress, Profile.
- Visual identity: dark navy/black surfaces, neon violet/cyan accents; retain the established RIVAYA UI rather than redesigning unrelated screens.
- Habits, personal goals/plans, progress, reminders, profile, step goal and actual health-provider step count.
- iOS steps are read from Apple Health/HealthKit; no fabricated or manually invented step samples. Permission is optional.
- WidgetKit extension exists; inspect `rivaya-next/ios/Widgets/RivayaWidgets.swift` and `RivayaWidgetBridge.swift` before changing widgets.
- Shared goals are intended to be optional: users who do not join/create a shared goal should not get a forced shared-goals panel on Today. Shared-goal creation/invitations belong in Plan. When joined, show participants, assignments/activity and shared progress.
- Invitation codes are intended as single-use, seven-day invites per `cloud/INTEGRATION-4.1.md`; check the actual current implementation before changing code/expiry/acceptance rules.
- User reported lag/delay while opening/testing shared goals. Profile performance before optimizing; avoid blocking the main/UI thread, repeated full-list fetches, and unbounded polling. Keep account/session isolation and conflict handling intact.
- Focus of Day should be reduced only slightly in height; Steps card should be compact and readable; preserve the real HealthKit step count and target.
- Keep existing data/storage compatibility. Do not clear local user data, change the storage key, or overwrite the production Supabase project casually.

## 5. Architecture map
- iOS wrapper/native lifecycle, WebView and bridge: `rivaya-next/ios/Sources/App.swift`
- Apple Sign in: `rivaya-next/ios/Sources/AppleSignIn.swift`
- native backend transport: `rivaya-next/ios/Sources/BackendTransport.swift`
- secure session vault: `rivaya-next/ios/Sources/SessionVault.swift`
- notifications: `rivaya-next/ios/Sources/Reminders.swift`
- Widget bridge: `rivaya-next/ios/Sources/RivayaWidgetBridge.swift`
- Widget UI: `rivaya-next/ios/Widgets/RivayaWidgets.swift`
- shared goals and sync client: inspect `shared-service.js`, `sync-core.js`, `sync-transport.js`, `account-service.js`, `account-ui.js`, `backend-fetch.js` under `rivaya-next/app/src/main/assets/`.
- cloud SQL/functions and security notes: `rivaya-next/cloud/shared-schema.sql`, `001_sync.sql`, `security-hardening.sql`, `delete-account.ts`, `INTEGRATION-4.1.md`.
- Important backend note: `backend-config.js` is described in the cloud README as disabled/gated; inspect the exact release branch and runtime configuration before assuming accounts/cloud sync are active for all users. The integration notes document a Supabase project and tests, but some email delivery, real Apple sign-in, deletion and two-device end-to-end gates were still listed as needing verification. Do not describe every backend feature as fully production-verified without rechecking.
- Tests include `shared-client-check.cjs`, `shared-sql-check.cjs`, `sync-check.cjs`, `sync-transport-check.cjs`, `accounts-check.cjs`, `apple-signin-check.cjs`, `next-browser.cjs`, `widget-snapshot-check.cjs`.

## 6. Build and release workflow
- Read `rivaya-next/ios/README.md`, the exact workflow YAML, and `rivaya-next/ios/fastlane/Fastfile` before running a build.
- iOS build uses XcodeGen: `python3 scripts/prepare-resources.py && xcodegen generate`; Xcode 26+ is documented.
- CI uses GitHub Actions with the `app-store` environment and Apple signing/API secrets. Never paste, print, commit, or export those secrets.
- TestFlight workflow run 42117232615 is the proven reference for a successful internal upload. It checks out the release branch, runs JS/data safety checks, prepares Xcode, compiles simulator app, signs and uploads IPA, then confirms Apple processing and internal tester-group assignment.
- Uploading to TestFlight is not the same as App Store review submission or public release.
- For each new update: create a fresh branch from the verified release base; inspect current build number/version and Apple status; run JS/data safety tests; compile iOS + WidgetKit; verify on real iPhone; upload to internal TestFlight; test login/guest flows, habits/goals, shared invite lifecycle with two accounts, HealthKit, notifications, widgets and upgrade/data preservation; capture genuine screenshots from the actual app; verify every App Store screenshot set; only then submit review.
- Never auto-submit/release to the public store without the owner's explicit approval of that release.

## 7. Secrets and access — do not put these in this handoff
GitHub Actions uses environment `app-store`. Names documented in the repo include:
- `APPLE_CERTIFICATE_P12_BASE64`
- `APPLE_CERTIFICATE_PASSWORD`
- `APPLE_PROFILE_BASE64`
- `ASC_KEY_ID`
- `ASC_ISSUER_ID`
- `ASC_KEY_P8_BASE64`
There may be additional Supabase/Apple Sign in server secrets. Keep all private keys, passwords, signing certificates, provisioning profiles, Supabase service-role keys, and personal access tokens in their secure secret stores only. A new ChatGPT account must be granted GitHub/App Store Connect access by the owner; this document does not transfer permissions.

## 8. Files to open first in a new chat
1. This file: `RIVAYA_HANDOFF_RU.md`.
2. `rivaya-next/ios/README.md` (some older statements may be stale; cross-check against the latest Actions run).
3. `rivaya-next/cloud/INTEGRATION-4.1.md` and `rivaya-next/cloud/shared-schema.sql`.
4. `rivaya-next/ios/fastlane/Fastfile` and the workflow that produced run 42117232615.
5. The JS assets listed in section 5 and their corresponding tests.
6. App Store Connect: https://appstoreconnect.apple.com/apps/6823716293/appstore
7. Public App Store listing: https://apps.apple.com/ru/app/rivaya/id6823716293

## 9. Prompt to paste into a new ChatGPT account
Continue my existing RIVAYA app project. Do not recreate it. First read `RIVAYA_HANDOFF_RU.md` and inspect the actual GitHub repository `Ismail924/second-project`, especially branch `release/rivaya-4.5.0-archive-testflight`, before changing anything. The latest verified internal TestFlight upload is RIVAYA 4.5.1 build 46006 (GitHub Actions run 42117232615, successful on 2026-11-05). Public App Store approval/release status must be checked live; do not assume the TestFlight upload is public. Preserve all existing data, bundle ID `app.rivaya.smart01`, Apple team `M2329MH9ZX`, Supabase/account security, guest mode, shared-goal invitation semantics, and the existing dark neon interface. Shared goals must remain optional and must not obstruct Today for users who do not use them. Investigate the reported shared-goals lag and fix without weakening isolation or sync correctness. Make changes on a new feature branch, run existing tests and iOS/WidgetKit build, then TestFlight first. Do not submit a public release or change App Store metadata/screenshots until I approve the release candidate. Never expose signing/API/Supabase secrets. Give me exact verified status and links, not assumptions.

# Flaude Testing Guide

This is the step-by-step local test guide for the current Flaude branch. It now reflects both:

- automated regression coverage that already exists in-repo
- manual checks that still need a simulator, emulator, or real device

If you follow it in order, you will verify the core local product flow:

- auth and onboarding
- workspace overview
- provider-aware chat
- project files
- cloud-side runs and logs
- cancel flow
- worker recovery
- build and deploy
- usage dashboard
- inbox and operator controls

This guide assumes you are testing locally on the current branch.

## Branch Reality Check

The branch already supports the MVP flow end to end. The remaining manual burden is not proving greenfield viability; it is checking that mobile truth stays readable and honest under interruption, reconnect, auth expiry, workspace switching, and staged provider/runtime posture.

This branch now also needs explicit Phase 10 IA checks:

- top-level `CLI` tab plus direct access to hidden-but-supported `Projects`, `Usage`, and `Inbox` routes
- hidden legacy `runs` route compatibility
- shared project/thread selector behavior
- chat draft restore by workspace + project + thread scope
- durable terminal tab creation, rename, archive, and replay recovery
- project search, recent-file quick access, and draft-safe project detail recovery

## 0. What Is Already Automated

The repo already has automated coverage for the backend portions of the main MVP path, including:

- register and login
- workspace overview loading
- rendered sign-in, Home, Chat, CLI, More, and Usage mobile surfaces
- project creation through the API
- project file edit persistence
- a successful run with lifecycle events and logs
- a durable terminal session tab with replayable output and duplicate-submit recovery
- build output matching edited project content
- deploy output matching edited project content
- usage ledger and category updates
- inbox notification listing and mark-read
- cancel semantics, launch safeguards, runtime posture, and artifact access

Primary coverage lives in:

- `apps/api/src/server.testing-guide.test.ts`
- `apps/api/src/server.test.ts`
- `apps/api/src/server.launch.test.ts`
- `apps/mobile/src/rendered/mobile-verification.test.tsx`

Treat the rest of this document as the manual and UI-oriented checklist.

## 1. Prerequisites

Make sure you have:

- Node.js 20+
- `pnpm` 10+
- `curl`
- `jq`
- an iOS simulator, Android emulator, or a real phone with Expo Go

If you are using a real phone, it must be on the same network as your computer.

## 2. Prepare The Repo

From the repo root:

```bash
cd /Users/amanpandey/projects/flaude
pnpm install
cp .env.example .env
rm -rf data
```

`rm -rf data` gives you a clean local database and artifact store, which makes the rest of this guide deterministic.

## 2A. Run Safe Automated Checks First

From the repo root, run:

```bash
pnpm typecheck
pnpm test
pnpm build
```

Expected:

- all commands pass before you start the manual app pass

If any of these fail, fix them first. The rest of this guide assumes the repo is already in a green automated state.

## 2B. Phase 10-13 IA And Terminal Regression Checks

Before the longer manual pass, verify:

1. The floating tab bar shows `Home`, `Chat`, `CLI`, and `More`.
2. `Projects`, `Usage`, and `Inbox` remain directly reachable even though they are not visible top-level tabs.
3. Existing `/(tabs)/runs?...` links still land in the CLI surface.
4. Chat shows current workspace, project, thread, and model near the top.
5. CLI shows current workspace, project, terminal tab, and active state near the top.
6. Switching projects from chat happens in-place and does not require leaving the chat surface.
7. Creating a new terminal tab does not disturb the active chat thread or selected project elsewhere in the app.
8. Re-sending the same terminal command with the same reconnect/idempotency path does not create a second command silently.
9. If the active environment is using the remote sandbox service with the local child-process executor, CLI shows `line input on supported tabs`; otherwise it continues to show `stdin unsupported`.
10. Sending two different terminal commands to the same tab at nearly the same time results in one accepted command and one explicit `busy` error.
11. Chat provider selection shows capability pills and does not flatten staged-off, mock-only, and live-callable providers into the same state.

## 2C. Phase 14 Projects Regression Checks

Before the longer manual pass, also verify:

1. `Projects` supports local search by project name or type.
2. Opening a project detail screen shows current workspace, project, and file context near the top.
3. Project detail exposes quick access for recent or unsaved files.
4. Editing a file, backgrounding the app, and reopening the same project does not wipe the unsaved local draft.
5. If you save the file, the unsaved badge clears and the saved content remains visible without a stale-content flash.
6. Project detail distinguishes website preview flows, cloud-service package flows, and mobile-app unsupported flows instead of flattening them into generic preview copy.
7. More → Workspace shows the release posture explicitly as operator-gated beta with billing outside the app.

## 3. Start The Services

Open 3 terminals for the supported local path.

Terminal 1: sandbox

```bash
cd /Users/amanpandey/projects/flaude
set -a
source .env
set +a
PORT=8080 pnpm --filter @flaude/sandbox dev
```

Terminal 2: API

```bash
cd /Users/amanpandey/projects/flaude
set -a
source .env
set +a
PORT=3000 pnpm --filter @flaude/api dev
```

Terminal 3: mobile app

```bash
cd /Users/amanpandey/projects/flaude
pnpm --filter @flaude/mobile dev
```

Why this is the default:

- local development uses file-backed PGlite
- the supported local posture is the API plus its embedded worker loop
- a separate `apps/worker` process is for shared PostgreSQL setups, not the default local PGlite walkthrough

When Expo starts:

- press `i` for iOS simulator, or
- press `a` for Android emulator, or
- scan the QR code with Expo Go on a real phone

## 4. Check Service Health

In a fifth terminal, run:

```bash
curl -s http://127.0.0.1:3000/health | jq
curl -s http://127.0.0.1:8080/healthz | jq
```

Expected:

- API returns `"ok": true`
- API returns `"worker": "embedded"`
- sandbox returns a healthy JSON response

If the API or sandbox health checks fail, stop here and fix that first.

## 5. Create Your Test Account In The App

On the sign-in screen:

1. Leave the default values as-is:
   - email: `demo@flaude.app`
   - name: `Flaude Builder`
   - password: `mobile-first`
2. Tap `Need an account?`
3. If you are on a simulator, leave API base URL as `http://127.0.0.1:3000`
4. If you are on a real phone:
   - tap `Show connection settings`
   - replace `http://127.0.0.1:3000` with `http://<YOUR-LAN-IP>:3000`
   - on macOS, you can usually get your LAN IP with:

```bash
ipconfig getifaddr en0 || ipconfig getifaddr en1
```

5. Tap `Create Account`

Expected:

- the app routes into the main tab shell
- the Home screen loads a workspace
- the workspace status pill shows `active`

## 6. Seed A Website Project

Project creation is still not fully first-class in the mobile shell, so use this one-time API setup step.

In a terminal:

```bash
API_BASE_URL=http://127.0.0.1:3000

LOGIN_JSON=$(curl -s "$API_BASE_URL/v1/auth/login" \
  -H "Content-Type: application/json" \
  -d '{
    "deviceId": "testing-cli",
    "email": "demo@flaude.app",
    "password": "mobile-first"
  }')

export ACCESS_TOKEN=$(echo "$LOGIN_JSON" | jq -r '.tokens.accessToken')
export WORKSPACE_ID=$(echo "$LOGIN_JSON" | jq -r '.currentWorkspaceId')

PROJECT_JSON=$(curl -s "$API_BASE_URL/v1/projects" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: testing-project-1" \
  -d "{
    \"workspaceId\": \"$WORKSPACE_ID\",
    \"name\": \"Testing Site\",
    \"type\": \"website\"
  }")

export PROJECT_ID=$(echo "$PROJECT_JSON" | jq -r '.project.id')
echo "$PROJECT_JSON" | jq
```

Expected:

- the API returns a project
- the project type is `website`
- the project already has a starter `index.html`

Back in the app, go to Home and pull-to-refresh by leaving the screen and returning, or simply reopen the app tab. You should now see `Testing Site` under Projects.

## 7. Verify Home Screen

On the Home tab, verify:

1. The workspace name is visible
2. The top summary reads as “what matters now” instead of a dense dashboard dump
3. `Testing Site` appears in the workspace scope row
4. The primary actions stay obvious:
   - `Continue in chat`
   - `Open CLI`
   - `Usage`
5. The `Now` card clearly distinguishes:
   - current run or quiet state
   - latest alert or quiet inbox
   - workspace scope/projects

Expected:

- the screen loads without empty-state errors
- project count is at least `1`
- the screen feels calmer than the previous branch state
- deeper context is available, but the first screenful stays summary-first and one-hand readable

## 8. Verify Chat

Go to `Chat`.

1. Confirm the runtime pill shows `Mock mode`
2. Open the provider picker row
3. Select the currently available mock provider/model if it is not already selected
4. Send this prompt:

```text
Summarize this workspace in 3 short bullets and mention safety, runs, and budgets.
```

Expected:

- a chat session is created automatically
- the message sends successfully
- an assistant reply appears
- returning to Home shows updated recent activity
- the composer stays visible and usable with the keyboard open
- provider posture remains readable without expanding dense cards

## Additional Manual Checks For The Current Hardening Pass

Run these after the main walkthrough:

### Project readability and action hierarchy

1. Open a project from Home.
2. Confirm the Project header shows preview posture without exposing the signed preview URL itself.
3. Confirm the primary action remains safe on mobile:
   - `Open preview` only when preview is actually ready
   - `Build` and `Deploy` use durable job truth, not optimistic local assumptions
4. Confirm the latest project job summary matches what CLI shows for the same job.
5. Confirm file browse vs edit remains readable on a small device and unsaved changes stay obvious.

### Usage readability and billing truth

1. Open Usage after at least one chat turn, run, or build.
2. Confirm settled spend is presented as settled, not as forecast.
3. Confirm pending estimates, pending token count, and drift remain visibly separate from settled totals.
4. Toggle between breakdown and ledger views and confirm neither lane wraps or truncates into unreadable backend-shaped copy on a small screen.
5. If the ledger is empty, confirm the screen explains why instead of showing a blank card list.

### Inbox readability and reopen behavior

1. Open Inbox after at least one job/build/deploy notification exists.
2. Confirm each card shows whether it is read or unread, what kind of alert it is, and what the next action is.
3. Confirm `Open terminal`, `Open chat`, `Open project`, or `Open usage` lands in the correct screen.
4. Reopen one alert from a push/deep-link path and confirm the inbox explains that it was reopened directly.
5. If a notification has no reopen route, confirm the UI falls back to the `review only` state instead of implying an action.

### Offline, reconnect, and stale-state behavior

1. Put the device or simulator into an offline posture or stop the API temporarily.
2. Visit Home, Chat, CLI, Usage, and Inbox.
3. Confirm each primary surface shows a deliberate unavailable/offline state with a retry affordance instead of a blank region.
4. Bring the API back and confirm the surfaces recover without duplicate banners or contradictory copy.
5. On CLI and Chat, confirm reconnect copy makes it clear that durable history remains the source of truth while the socket recovers.

### Auth expiry, sign-out, and workspace switching

1. Invalidate the session by deleting or expiring the refresh token server-side, then trigger a protected request from the app.
2. Confirm the tab shell returns to sign-in and a visible session notice explains why re-authentication is required.
3. Sign in again and confirm the session notice clears after a successful login.
4. Use More to switch workspaces.
5. Confirm Home/CLI/Usage/Project no longer show stale data from the prior workspace and current-device notification state re-syncs against the newly selected workspace.
6. Sign out and confirm the local session clears even if the server-side logout or device revoke call fails.

### Build, deploy, and preview honesty

1. Trigger a build from Project.
2. Confirm the app routes to CLI and the Project screen later reflects the latest build/deploy posture instead of generic static copy.
3. For a `website` project, trigger a deploy without step-up auth and confirm the failure explains exactly how to refresh the unlock window.
4. After step-up, trigger website deploy again and confirm the resulting job state is readable from both Project and CLI.
5. For a `cloud-service` project, confirm the action labels shift to package language such as `Build package`, `Create deploy package`, or `Download package` instead of preview language.
6. When a remote-service local-executor terminal job requests follow-up input, confirm mobile shows line-input-only affordances and never implies PTY cursor control or full stdin streaming.

### Theme mode and small-screen fit

1. Validate Home, Chat, CLI, Project, Usage, Inbox, and More in Light, Dark, and Cypherpunk.
2. Confirm the floating tab bar remains readable and does not clip labels on a smaller device.
3. Confirm body typography stays platform-native and IBM Plex Mono remains confined to code/terminal contexts.

## Independent QA Prompt

Use this in a separate validation thread:

`Validate the current Flaude branch as a production-leaning mobile release candidate. Work from the repo state and running app, not assumptions. Focus on Home, Chat, CLI, Project, Usage, Inbox, and More. Verify small-screen readability, Light/Dark/Cypherpunk theme contrast, floating tab-bar behavior, expired-session redirect behavior, workspace switching without stale context, real-device push registration/retry/revoke truth, build/deploy/preview honesty, usage settled vs pending vs drift wording, inbox reopen-path precision, reconnect/offline behavior on chat/CLI, provider rollout and billing honesty in More, startup diagnostics plausibility, and operator/runtime posture clarity. Record exact failures, misleading copy, security/privacy leaks, stale-state moments, or actions that imply more certainty than the backend truth supports. Finish with pass/fail by area, explicit risks, and the exact manual follow-up still required before release.`  

## 9. Verify Project File Editing

Open `Testing Site` from the Home screen.

1. Wait for the project detail screen to load
2. Confirm the project screen lets you switch between `Files` and `Editor`
3. Select `index.html`
3. Replace the paragraph text with:

```html
<p>Manual test build from Flaude.</p>
```

4. Tap `Save file` from the bottom action area

Expected:

- save completes without error
- leaving and reopening the project still shows the updated content
- the editor is only shown when you open it, instead of competing with the file list all at once

## 10. Verify Terminal Tabs And A Successful Command

Go to `CLI`.

1. Make sure `Testing Site` is selected as the target project.
2. Create a new terminal tab if one is not already open.
3. Rename the tab to `Testing Site shell`.
4. Enter `pwd`.
5. Submit the command.

Expected:

- the selected tab card makes the workspace, project, tab name, and status obvious at a glance
- the linked command moves through `queued` -> `running` -> `succeeded`
- the tab returns to `idle` once the command finishes
- replayed output stays readable without taking over the full screen
- reopening the tab later still shows the completed command in durable history

### Multi-tab checks

1. Create a second terminal tab.
2. Switch back and forth between the two tabs.
3. Confirm each tab keeps its own title, project scope, and command draft.
4. Archive the second tab and confirm it disappears from the open-tab strip without deleting the first tab.

## 11. Verify Cancel Flow

Stay on `CLI`.

1. Replace the command with:

```text
python3 -c "import time; print('start'); time.sleep(15); print('done')"
```

2. Tap `Run on Testing Site`
3. As soon as the command reaches `running`, tap `Cancel run`

Expected:

- the button changes to `Cancellation pending`
- the main job pill changes to `cancel requested`
- Event history shows `job.cancel_requested`
- the job eventually reaches `canceled`
- Event history later shows `job.canceled`

Important: for a remote sandbox job, immediate `canceling` is the correct behavior. It should not jump straight to terminal `canceled` before the worker confirms termination.

## 12. Optional: Split-Worker Recovery

Do not use this section for the default local PGlite walkthrough above.

This recovery test is only valid when all of the following are true:

- `FLAUDE_DB_URL` points at a shared PostgreSQL DSN
- the API is started with `FLAUDE_ENABLE_EMBEDDED_WORKER=false`
- `apps/worker` is running as a separate process against that same shared database

If you are using the default local `.env`, skip this section.

When you do have the split PostgreSQL setup, recovery is verified by:

1. Starting a long-running command from `CLI`
2. Waiting until the job is clearly `running`
3. Stopping the separate worker process
4. Waiting 3 to 5 seconds
5. Starting the separate worker again
6. Confirming the run survives and later shows `recovered attempt 2`

## 13. Verify Build And Preview

Go back to the project detail screen for `Testing Site`.

1. Tap `Build`
2. Wait for the build job to complete
3. Confirm a preview URL appears
4. Open the preview

Expected:

- the build job succeeds
- the preview opens
- the HTML includes `Manual test build from Flaude.`

## 14. Verify Deploy

On the same project detail screen:

1. Tap `Deploy`
2. Wait for the deploy job to complete
3. Open the resulting preview/deploy URL

Expected:

- deploy job succeeds
- artifact-backed content opens
- the deployed page still reflects your latest saved `index.html`

## 14A. Verify Cloud-Service Packaging

Create or open a `cloud-service` project detail screen.

1. Tap `Build package`
2. Wait for the build job to complete
3. Confirm the latest artifact is presented as a package download, not as a preview URL
4. Tap `Create deploy package`
5. Confirm the resulting artifact is still a package and the screen never implies a hosted runtime exists

Expected:

- build and deploy jobs both succeed
- the latest artifacts are downloadable package files
- the screen keeps preview/deploy language scoped to website projects and package language scoped to `cloud-service`

## 15. Verify Usage Dashboard

Go to `Usage`.

Verify:

1. `settled today` is non-zero after chat/run/build/deploy
2. `Pending spend` is visible if a run has not fully settled yet
3. Category breakdown shows at least:
   - `chat`
   - `run`
   - `build`
   - `deploy`
4. Switching to `Ledger entries` shows recent usage rows
5. `Show settlement detail` opens the deeper reconciliation metrics only when needed

Expected:

- usage is not blank
- settled and estimated values are both visible
- the UI does not collapse everything into one opaque total
- budget posture is visible near the top of the screen without excessive scrolling

## 16. Verify Inbox

Go to `Inbox`.

Expected:

- you see notifications for project creation, build completion, deploy completion, or job results
- unread notifications have a `Mark read` button
- tapping `Mark read` removes the unread action after refresh
- notifications with related job, chat, project, or usage context show the most specific action label available, such as `Open terminal`, `Open chat`, `Open project`, or `Open usage`
- that action reopens the most relevant screen instead of always dropping you back into Inbox
- reopening from an inbox notification does not stack duplicate copies of the same destination route

## 17. Verify More Grouping And Step-Up

Go to `More`.

Verify first:

- `Projects` is not repeated here, while `Usage` is intentionally available as a More quick-action sheet
- grouped lanes are `Activity`, `Workspace & account`, `Providers & models`, `Device & notifications`, and `Security & execution`
- theme switching appears once under `Appearance`, not both in the launcher area and a nested panel

### Workspace section

1. Open `Workspace & access`, then verify the `Workspace & account` sheet

Verify:

- current workspace is visible
- health/runtime summary is present
- artifact store, execution posture, and database posture render
- the workspace sheet shows startup readiness metrics such as `Ready` and `Router`
- those startup metrics feel plausible for the current session instead of reading like hard-coded placeholder values

### Security section

1. Open `Security & execution`
2. Enter the password:

```text
mobile-first
```

3. Unlock sensitive actions

Expected:

- the step-up action succeeds
- runtime posture data loads
- risk events render without auth errors
- execution posture and worker boundary truth stay visible without mixing provider controls into the same panel

### Optional admin mutation

If you want to verify a real admin write:

1. Change the daily budget from `2500` to `2600`
2. Save controls
3. Change it back to `2500`
4. Save again

Expected:

- both saves succeed
- Home and Usage continue to load afterward

## 18. Verify Theme Modes And Navigation Weight

From `More`, use the top-level `Appearance` control to switch between Light, Dark, and Cypherpunk.

Verify:

1. The floating tab bar stays readable and tappable in every mode.
2. Status pills, destructive states, and budget/risk information remain legible.
3. Chat, CLI, Usage, Inbox, and More all keep the same semantic color meaning across modes.

Expected:

- no mode becomes unreadable
- the app feels light and mobile-native rather than card-heavy
- terminal views keep strong contrast without overpowering the rest of the UI

## 19. Verify Notification Registration Truth

Open `More`, then expand `Device & notifications`.

Verify:

1. The current device shows an honest registration state such as `registered`, `syncing`, `permission denied`, `unavailable`, `failed`, `revoked`, or `mismatch`.
2. If this local environment cannot register an Expo token, the UI explains why instead of claiming success.
3. Tapping `Retry push sync` does not require a sign-out cycle and updates the current device row after refresh.
4. If you disconnect the current device from the app controls, the device status updates to a revoked posture after refresh.

### Real device notification pass

Use a real iPhone or Android device for this section. Simulator-only confidence is not enough.

1. In the sign-in screen, point the app to `http://<YOUR-LAN-IP>:3000`.
2. Sign in on the real phone and open `More -> Device & notifications`.
3. Confirm whether the device reaches `registered` or an explicit environment-limited state such as `unavailable`, `permission denied`, or `failed`.
4. If registration is successful, create a run, build, or deploy that emits a notification.
5. Tap the delivered notification once while the app is foregrounded, once from background, and once after fully killing and reopening the app.
6. Confirm each tap lands in the most specific related route and does not double-route or reopen the same destination twice.
7. While the matching route is already open, trigger another notification and confirm the app does not surface a duplicate foreground banner for the same context.
8. Use `Disconnect`, then `Retry push sync`, and confirm the state recovers to a new active row if Expo returns a usable token.
9. If the app is running on a simulator, confirm the registration copy explicitly says Expo push tokens require a physical device instead of pretending the device is ready.

Expected:

- registration messaging is explicit
- no silent-success or fake-ready notification state appears
- notification taps do not double-route
- foreground push banners do not duplicate work you are already looking at
- revoked or mismatched device state recovers cleanly through the retry path
- no signed preview tokens, access tokens, or provider secrets appear in the visible notification routing or delivery copy

## 20. Optional BYOK Test

Do this only if you explicitly want to test credential storage UX.

1. In `More`, open `Providers & models`
2. Perform step-up first if required
3. Add a fake key like `sk-test-placeholder`

Expected in mock mode:

- the key can be stored and listed
- provider status still stays truthful about mock mode
- the UI should not pretend live traffic is enabled just because a key exists

Then revoke the key and confirm it disappears from the list.

## 21. Automated Regression Checks

From the repo root:

```bash
pnpm typecheck
pnpm test
pnpm build
```

Expected:

- all commands pass

`pnpm test:deploy` is still environment-dependent. Only run it when your local machine is configured for the deploy and provider-rollout scripts:

```bash
pnpm test:deploy
```

Expected when configured:

- deploy image checks pass
- provider rollout checks pass

## 22. Pass Criteria

Treat the build as working if all of the following are true:

- `pnpm typecheck`, `pnpm test`, and `pnpm build` pass
- you can register and sign in from the app
- Home loads a workspace and at least one project
- chat sends and receives a response
- file edits save
- a safe command run succeeds
- a long-running command can be canceled
- when you are using the optional split PostgreSQL + separate-worker setup, a long-running command survives worker restart and shows a recovered attempt
- build and deploy both complete
- preview content matches the saved file
- usage dashboard shows meaningful non-zero data
- inbox shows notifications
- inbox or push navigation reopens the right related context
- More groups controls cleanly, keeps `Projects` out of the sheet launcher, and keeps theme switching in one place
- workspace and security panels load truthful runtime posture and allow step-up
- provider rollout posture is glanceable and honest without implying fake parity
- startup readiness metrics in More are visible and plausible for the current session
- theme modes keep readable contrast and the floating tab bar remains usable
- automated checks pass

## 22A. Manual-Only Focus

Even with the current automated coverage, these still need a human pass:

- service startup and health across real terminals
- Expo launch on simulator, emulator, or phone
- sign-in and onboarding UI behavior
- Home, Chat, Project, CLI, Usage, Inbox, and More rendering
- the real cancel interaction in the app
- Home scanability and the selected-terminal hierarchy on a phone-sized screen
- startup calmness on cold launch plus first tab switches
- split-worker recovery when you are using the optional PostgreSQL plus separate-worker setup
- opening preview and deploy URLs from the app
- theme-mode readability and floating-tab usability
- provider rollout/operator understanding in More
- optional BYOK form behavior
- real-device push registration, revoke, retry, and tap-reopen behavior in Expo environments

## 22B. Independent QA Prompt

Use this prompt in a fresh validation thread:

```text
You are independently validating the current Flaude branch on a real mobile device plus local backend services.

Repo: /Users/amanpandey/projects/flaude

Run and verify:
- pnpm --filter @flaude/mobile test
- pnpm --filter @flaude/mobile typecheck
- pnpm --filter @flaude/api test
- pnpm --filter @flaude/runtime test
- pnpm build

Then perform a manual mobile pass that checks:
- Home is summary-first, calm, and clearly shows what matters now
- Terminal makes the selected tab state, next action, and replayed output obvious without backend-shaped density
- Notification registration state is explicit and trustworthy
- Real-device notification taps reopen the right route in foreground, background, and cold-start without double-routing
- Disconnecting and re-registering the current device recovers cleanly
- Startup calm diagnostics appear in More and feel plausible for the current session
- Provider rollout posture is glanceable and honest:
  - mock vs live runtime
  - rollout-enabled providers
  - credential-ready providers
  - callable-now providers
  - BYOK-only vs platform-managed posture
  - mock-only or staged-off providers are not presented as broken or equivalent

Report:
- what passed
- what failed
- any UI honesty gaps
- any remaining launch risks
- exact repro steps for each issue
```

## 23. Troubleshooting

### The phone cannot reach the API

Use your computer's LAN IP in the sign-in screen instead of `127.0.0.1`.

### Terminal commands stay queued forever

The worker is not running, or `FLAUDE_ENABLE_EMBEDDED_WORKER` is false and you forgot to start the worker.

### Terminal commands fail with sandbox or adapter errors

Make sure:

- the sandbox terminal is running
- `FLAUDE_SANDBOX_SERVICE_URL=http://127.0.0.1:8080`
- `FLAUDE_SANDBOX_SHARED_SECRET` matches in API, worker, and sandbox shells

### Chat is disabled

That is expected if provider readiness fails. In the default local setup, mock mode should still leave the mock provider available.

### Notification registration is unavailable

That is acceptable locally if Expo push credentials are not configured. The app should show an honest unsupported or unavailable state rather than a fake success.

### Build or deploy succeeds but preview does not open

Check the API terminal first. Local preview serving depends on the API process being alive and able to read the local artifact store.

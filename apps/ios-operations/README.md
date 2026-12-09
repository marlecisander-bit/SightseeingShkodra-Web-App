# Sightseeing Shkodra Operations

The Xcode target is **Operations**. Its bundle ID is `com.sightseeingshkodra.operations`. It uses SwiftUI and runs on iOS 17 or later.

## Booking integration

Website checkout uses holds and the existing booking confirmation transaction. Staff creation uses `create_staff_product_booking_v1`. Customer changes use `modify_customer_booking_v1`, which also handles the existing staff move workflow. Staff cancellation uses `cancel_order_v1`, and the customer cancellation wrapper calls the same function. The migration adds Operations history and push jobs in those transactions by observing their existing booking and booking-item writes. Contact updates record only that a contact field changed.

Today uses the same schedule, closure and seat counts as the website’s operating calendar. Sign-in uses the same Supabase Auth users and server-verified staff membership, with owner access required on each request. The app keeps session tokens in the device Keychain. Activity and notifications contain no customer contact information. Opening an Activity entry fetches the current booking reference, status and contact through the owner-only, operator-scoped API. The app keeps those details in memory while the booking is open. WhatsApp is the first contact action for a saved international phone number. Text and email remain available where contact details exist.

The push worker sends generic text and an event ID. Events do not depend on notification delivery. Activity fetches the journal on opening, returning to the foreground, or reconnecting, and can be refreshed manually. Jobs are unique per event and device. Workers lease jobs before sending, retry temporary rejections, and leave ambiguous sends for reconciliation to avoid a second alert. The app links to the existing web admin booking detail on the configured server.

## Isolated test setup

1. Use a local Supabase project with the existing synthetic operator and schedule fixtures. Apply `supabase/migrations/20261204000100_native_operations.sql` to that project only. Start the website backend with `OPERATIONS_TEST_ENABLED=true`, a loopback Supabase URL, local credentials, and all existing email and background delivery switches off. The isolated API requires an explicit flag and loopback Supabase. Production read access is bound to the canonical admin domain and the production website Supabase project. Production device registration is disabled.
2. Serve the isolated website at port 4490. The Simulator build points to `127.0.0.1:4490`. For phone testing, set `OPERATIONS_SERVER_HOST` to the Mac’s reachable local host and port and make the isolated website endpoint reachable on that interface. Use a synthetic owner account.
3. For device alerts, select a development team in Xcode and enable push for the App ID. Enable Developer Mode on the iPhone. A Personal Team can install the fetch-only build using the empty PersonalTeam entitlements and the .local bundle variant. Keep the APNs private key in a Mac file outside the repository and configure `OPERATIONS_APNS_KEY_FILE`, `OPERATIONS_APNS_KEY_ID` and `OPERATIONS_APNS_TEAM_ID` on the server. The worker connects only to Apple’s sandbox. Start it with `node scripts/run-operations-push-worker.mjs`.
4. Run `node scripts/test-operations-isolated.mjs` against the isolated server with the worker stopped. The script registers a synthetic token and verifies queue behavior without contacting Apple. It requires a synthetic active product with two future departures. The Xcode UI test reads `OPERATIONS_TEST_EMAIL` and `OPERATIONS_TEST_PASSWORD` from its isolated runner environment. Its optional simulated notification check is enabled by `OPERATIONS_TEST_SIMULATED_PUSH=1` and expects a `simctl push` after the runner prints `OPERATIONS_SIMULATED_PUSH_READY`.

## Qualification record

| Check | Result |
| --- | --- |
| Native build and installation in the iPhone 17e simulator | Passed |
| Staff sign-in, Today seat counts, Activity detail and Open in Admin link | Passed in isolated simulator UI testing |
| Staff and public confirmation, staff and public modification, staff and public cancellation | Passed through the existing Supabase booking functions with synthetic bookings |
| Authorization and delivery queue | Anonymous and non-owner denied. Duplicate claims blocked. Temporary rejection retried once with a new lease in the isolated test. |
| Missed changes | Verified on the physical iPhone. With Airplane Mode on and Wi-Fi off, a synthetic confirmation was committed at 10:58:35 Shkodër time for two seats at 17:00. After reconnecting and reopening, the exact event appeared in Activity without a push. Today showed two booked and six available. |
| Simulated notification routing | A Simulator notification tap opened the matching booking modification. |
| Physical iPhone | Installed and launched the Personal Team build with Apple push disabled. Verified sign-in, Today with booked and available seats, Activity, and a modification detail with before/after departure times. |
| Website regression suite | 790 tests passed, including staff authorization, booking deletion and RLS coverage. |
| Apple sandbox | Personal Team cannot provision push. A paid Apple Developer team and a server-side APNs sandbox key are required. No lock-screen or save-to-visible timing result. |

The five-second target is measured from a successful booking commit to a visible alert on the locked iPhone. The queue polls once per second under normal operation. Simulator notifications and queue timing cannot establish the physical iPhone result.

## Live iPhone build

The production owner build uses the canonical HTTPS admin origin and separate session storage. Build with the live bundle variant and push disabled. Activity records changes from the journal migration onward. Existing bookings and email, Web Push, and scheduler settings are preserved.

### Native push for the private live build

The paid-team Xcode build uses bundle ID `com.sightseeingshkodra.operations.live`, the canonical HTTPS origin and the Apple development entitlement. The production Vercel worker therefore sends to Apple's Sandbox endpoint using a topic-specific key for the live bundle. This key and endpoint are for the Xcode-installed build. A distribution build requires its own APNs configuration.

The production Vercel project uses `OPERATIONS_LIVE_APNS_KEY_ID`, the sensitive PEM value `OPERATIONS_LIVE_APNS_PRIVATE_KEY` and the explicit `OPERATIONS_LIVE_PUSH_ENABLED=true` switch. The existing authenticated admin notification invocation drains the native queue alongside Web Push. This uses the existing minute scheduler, so live alerts may take a minute or longer even when Apple responds promptly. Existing Activity catch-up continues independently.

To pause native delivery and new registrations, remove the live push switch or set it to `false` and redeploy. Signed-in owners can still unregister while sending is paused. Revoke only the live topic key if Apple access must be withdrawn.

### Delayed Activity history regression

Run the loopback fixture with `python3 apps/ios-operations/OperationsUITests/delayed_history_fixture.py` on a simulator test environment with port 4490 available. From the repository root, run the focused test against a simulator.

```sh
TEST_RUNNER_OPERATIONS_TEST_DELAYED_HISTORY=1 xcodebuild test \
  -project apps/ios-operations/Operations.xcodeproj -scheme Operations \
  -destination 'platform=iOS Simulator,name=iPhone 17e' \
  -parallel-testing-enabled NO \
  -only-testing:OperationsUITests/OperationsUITests/testTodayAndRecentActivityAppearWhileHistoryLoads \
  OPERATIONS_PUSH_ENABLED=NO CODE_SIGNING_ALLOWED=NO
```

The fixture serves Today and the most recent booking event immediately, then delays the older history response by 12 seconds. The test checks that both screens show data while history is pending and that the older event appears once its response arrives.

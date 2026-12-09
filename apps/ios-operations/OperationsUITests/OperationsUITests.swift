import XCTest

final class OperationsUITests: XCTestCase {
    @MainActor func testTodayAndRecentActivityAppearWhileHistoryLoads() throws {
        guard ProcessInfo.processInfo.environment["OPERATIONS_TEST_DELAYED_HISTORY"] == "1" else {
            throw XCTSkip("Requires a loopback fixture with a deliberately delayed history page.")
        }
        let app = XCUIApplication()
        app.launch()
        if app.textFields["Staff email"].exists {
            app.textFields["Staff email"].tap()
            app.textFields["Staff email"].typeText("fixture@example.test")
            app.secureTextFields["Password"].tap()
            app.secureTextFields["Password"].typeText("fixture-password")
            app.buttons["Sign in"].tap()
        }
        XCTAssertTrue(app.staticTexts["No departures"].waitForExistence(timeout: 5))
        app.tabBars.buttons["Activity"].tap()
        let recent = app.buttons["booking-event-confirmed"]
        let older = app.buttons["booking-event-cancelled"]
        XCTAssertTrue(recent.waitForExistence(timeout: 5))
        XCTAssertFalse(older.exists)
        XCTAssertTrue(older.waitForExistence(timeout: 20))
    }

    @MainActor func testCalendarShowsSelectedDayAndPreservesAvailabilityActions() throws {
        let app = XCUIApplication()
        let environment = ProcessInfo.processInfo.environment
        guard let email = environment["OPERATIONS_TEST_EMAIL"],
              let password = environment["OPERATIONS_TEST_PASSWORD"],
              let testDate = environment["OPERATIONS_TEST_SERVICE_DATE"] else {
            throw XCTSkip("An isolated account and current-month booking date are required.")
        }
        app.launch()
        if app.textFields["Staff email"].exists {
            app.textFields["Staff email"].tap()
            app.textFields["Staff email"].typeText(email)
            app.secureTextFields["Password"].tap()
            app.secureTextFields["Password"].typeText(password)
            app.buttons["Sign in"].tap()
        }
        let calendar = app.tabBars.buttons["Calendar"]
        XCTAssertTrue(calendar.waitForExistence(timeout: 20))
        calendar.tap()
        let day = app.buttons["calendar-day-\(testDate)"]
        XCTAssertTrue(day.waitForExistence(timeout: 5))
        let bookedIndicator = XCTNSPredicateExpectation(
            predicate: NSPredicate(format: "value == %@", "Has confirmed bookings"), object: day
        )
        XCTAssertEqual(XCTWaiter.wait(for: [bookedIndicator], timeout: 10), .completed)
        day.tap()
        let departure = app.descendants(matching: .any)["departure-with-bookings"].firstMatch
        for _ in 0..<4 where !departure.isHittable { app.swipeUp() }
        XCTAssertTrue(departure.waitForExistence(timeout: 15))
        departure.tap()
        let party = app.buttons.containing(NSPredicate(format: "label CONTAINS %@", "Synthetic Native Booking")).firstMatch
        XCTAssertTrue(party.waitForExistence(timeout: 15))
        party.tap()
        XCTAssertTrue(app.navigationBars["Booking"].waitForExistence(timeout: 5))
        app.tabBars.buttons["Activity"].tap()
        calendar.tap()
        XCTAssertTrue(app.navigationBars["Booking"].waitForExistence(timeout: 5))
        app.navigationBars["Booking"].buttons.firstMatch.tap()
        app.navigationBars["09:00"].buttons.firstMatch.tap()
        XCTAssertTrue(app.navigationBars["Calendar"].waitForExistence(timeout: 5))
        app.buttons["returnToToday"].tap()
        XCTAssertTrue(app.navigationBars["Calendar"].waitForExistence(timeout: 5))
        app.tabBars.buttons["Today"].tap()
        XCTAssertTrue(app.navigationBars["Today"].waitForExistence(timeout: 5))
        app.buttons["Availability"].tap()
        let closeDay = app.buttons["Close entire day"]
        XCTAssertTrue(closeDay.waitForExistence(timeout: 10))
        closeDay.tap()
        let confirm = app.buttons["availability-confirm-close"]
        XCTAssertTrue(confirm.waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Close the entire day?"].exists)
        app.buttons["Cancel"].tap()
        XCTAssertTrue(closeDay.waitForExistence(timeout: 5))

        let closeDeparture = app.buttons.matching(NSPredicate(format: "label MATCHES %@", #"Close [0-9]{2}:[0-9]{2}"#)).firstMatch
        XCTAssertTrue(closeDeparture.waitForExistence(timeout: 5))
        let departureTime = String(closeDeparture.label.suffix(5))
        closeDeparture.tap()
        XCTAssertTrue(confirm.waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Close \(departureTime) departure?"].exists)
        XCTAssertTrue(app.staticTexts["New bookings will stop. Existing bookings stay confirmed."].exists)
        app.buttons["Cancel"].tap()
        XCTAssertTrue(closeDeparture.waitForExistence(timeout: 5))
    }

    @MainActor func testSettingsSavesAppearanceAndUsesIPhoneNotificationSound() throws {
        let environment = ProcessInfo.processInfo.environment
        guard let email = environment["OPERATIONS_TEST_EMAIL"],
              let password = environment["OPERATIONS_TEST_PASSWORD"] else {
            throw XCTSkip("Isolated account is required.")
        }
        let app = XCUIApplication()
        func launchAndSignIn() {
            app.launch()
            guard app.textFields["Staff email"].exists else { return }
            app.textFields["Staff email"].tap()
            app.textFields["Staff email"].typeText(email)
            app.secureTextFields["Password"].tap()
            app.secureTextFields["Password"].typeText(password)
            app.buttons["Sign in"].tap()
        }

        launchAndSignIn()
        let settings = app.buttons["Settings"]
        XCTAssertTrue(settings.waitForExistence(timeout: 20))
        settings.tap()
        let dark = app.buttons["Dark"]
        XCTAssertTrue(dark.waitForExistence(timeout: 5))
        dark.tap()
        XCTAssertTrue(dark.isSelected)
        let enable = app.buttons["Enable notifications"]
        enable.tap()
        XCTAssertTrue(app.staticTexts["Push notifications are unavailable in this build."].exists)

        let systemTone = app.descendants(matching: .any)["notification-tone-system"].firstMatch
        XCTAssertTrue(systemTone.waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts.containing(NSPredicate(format: "label CONTAINS %@", "Default Alerts → Classic")).firstMatch.exists)
        XCTAssertFalse(app.descendants(matching: .any)["notification-tone-picker"].firstMatch.exists)

        app.terminate()
        launchAndSignIn()
        XCTAssertTrue(settings.waitForExistence(timeout: 20))
        settings.tap()
        XCTAssertTrue(dark.waitForExistence(timeout: 5))
        XCTAssertTrue(dark.isSelected)
        XCTAssertTrue(systemTone.exists)
        app.buttons["Light"].tap()
        XCTAssertTrue(app.buttons["Light"].isSelected)
        let playTestNotification = app.buttons["Play local test notification"]
        for _ in 0..<3 where !playTestNotification.isHittable {
            app.swipeUp()
        }
        XCTAssertTrue(playTestNotification.isHittable)
        playTestNotification.tap()
        let allow = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Allow"]
        if allow.waitForExistence(timeout: 5) { allow.tap() }
        XCTAssertTrue(app.staticTexts["Test notification sent on this iPhone."].waitForExistence(timeout: 10))
    }

    @MainActor func testOwnerCanReadTodayAndOpenBookingChange() throws {
        let app = XCUIApplication()
        guard let email = ProcessInfo.processInfo.environment["OPERATIONS_TEST_EMAIL"],
              let password = ProcessInfo.processInfo.environment["OPERATIONS_TEST_PASSWORD"] else {
            throw XCTSkip("Isolated account is required.")
        }
        addUIInterruptionMonitor(withDescription: "Notification permission") { alert in
            let allow = alert.buttons["Allow"]
            if allow.exists { allow.tap(); return true }
            return false
        }
        app.launch()
        if app.textFields["Staff email"].exists {
            app.textFields["Staff email"].tap()
            app.textFields["Staff email"].typeText(email)
            app.secureTextFields["Password"].tap()
            app.secureTextFields["Password"].typeText(password)
            app.buttons["Sign in"].tap()
        }
        let todayTab = app.tabBars.buttons["Today"]
        XCTAssertTrue(todayTab.waitForExistence(timeout: 20))
        todayTab.tap()
        XCTAssertTrue(app.navigationBars["Today"].waitForExistence(timeout: 5))
        let slowActivityFixture = ProcessInfo.processInfo.environment["OPERATIONS_TEST_SLOW_ACTIVITY"] == "1"
        let departure = app.descendants(matching: .any)["departure-with-bookings"].firstMatch
        XCTAssertTrue(departure.waitForExistence(timeout: slowActivityFixture ? 4 : 20))
        if slowActivityFixture { XCTAssertTrue(app.staticTexts["Updating…"].exists) }
        app.tabBars.buttons["Activity"].tap()
        let firstEvent = app.descendants(matching: .any)["booking-event-confirmed"].firstMatch
        XCTAssertTrue(firstEvent.waitForExistence(timeout: 20))
        let modified = app.descendants(matching: .any)["booking-event-modified"].firstMatch
        for _ in 0..<4 where !modified.isHittable { app.swipeUp() }
        XCTAssertTrue(modified.isHittable)
        modified.tap()
        let adminLink = app.descendants(matching: .any)["Open in Admin"].firstMatch
        XCTAssertTrue(adminLink.waitForExistence(timeout: 5))
        if !app.staticTexts["After"].isHittable { app.swipeUp() }
        XCTAssertTrue(app.staticTexts["Before"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["After"].exists)
        app.buttons["Done"].tap()
        if ProcessInfo.processInfo.environment["OPERATIONS_TEST_SIMULATED_PUSH"] == "1" {
            XCUIDevice.shared.press(.home)
            print("OPERATIONS_SIMULATED_PUSH_READY")
            let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
            let notification = springboard.staticTexts["Booking activity updated. Open Operations to view."]
            XCTAssertTrue(notification.waitForExistence(timeout: 20))
            notification.tap()
            XCTAssertTrue(app.navigationBars["Booking modified"].waitForExistence(timeout: 15))
            XCTAssertTrue(app.staticTexts["Before"].exists)
        }
        if ProcessInfo.processInfo.environment["OPERATIONS_TEST_ICON_BADGE"] == "1" {
            if app.buttons["Done"].exists { app.buttons["Done"].tap() }
            let activityTab = app.tabBars.buttons["Activity"]
            let unread = try XCTUnwrap((activityTab.value as? String)?.split(separator: " ").first.flatMap { Int($0) })
            XCTAssertGreaterThan(unread, 0)
            XCUIDevice.shared.press(.home)
            let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
            let tutorial = springboard.buttons["Continue"]
            if tutorial.isHittable { tutorial.tap() }
            let librarySearch = springboard.searchFields["dewey-search-field"]
            let icons = springboard.icons.matching(identifier: "Sightseeing Shkodra Operations")
            func visibleIcon() -> XCUIElement? {
                guard !librarySearch.isHittable else { return nil }
                return icons.allElementsBoundByIndex.first(where: \.isHittable)
            }
            XCUIDevice.shared.press(.home)
            for _ in 0..<3 where visibleIcon() == nil {
                if librarySearch.isHittable { springboard.swipeRight() }
                else { springboard.swipeLeft() }
            }
            let appIcon = try XCTUnwrap(visibleIcon())
            let count = XCTNSPredicateExpectation(
                predicate: NSPredicate(format: "value CONTAINS %@", String(unread)), object: appIcon
            )
            XCTAssertEqual(XCTWaiter.wait(for: [count], timeout: 5), .completed)
            app.activate()
            app.buttons["Mark all as read"].tap()
            XCUIDevice.shared.press(.home)
            let cleared = XCTNSPredicateExpectation(
                predicate: NSPredicate(format: "value == nil OR value == ''"), object: try XCTUnwrap(visibleIcon())
            )
            XCTAssertEqual(XCTWaiter.wait(for: [cleared], timeout: 5), .completed)
        }
    }
}

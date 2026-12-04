import XCTest

final class OperationsUITests: XCTestCase {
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
            app.tap()
        }
        XCTAssertTrue(app.tabBars.buttons["Today"].waitForExistence(timeout: 20))
        XCTAssertTrue(app.staticTexts.containing(NSPredicate(format:"label CONTAINS %@", "booked ·")).firstMatch.waitForExistence(timeout: 20))
        app.tabBars.buttons["Activity"].tap()
        let modified=app.buttons.containing(NSPredicate(format:"label CONTAINS %@", "Booking modified")).firstMatch
        XCTAssertTrue(modified.waitForExistence(timeout: 20))
        modified.tap()
        XCTAssertTrue(app.staticTexts["Before"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["After"].exists)
        XCTAssertTrue(app.links["Open in Admin"].exists || app.buttons["Open in Admin"].exists)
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
    }
}

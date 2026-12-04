import SwiftUI
import UIKit
import UserNotifications
import Security
import Network

struct Session: Codable {
    let accessToken: String
    let refreshToken: String
    let userId: String
}

struct Departure: Codable, Identifiable {
    let id, time, title: String
    let scheduleId: String?
    let booked: Int
    let available: Int?
    let parties: [DepartureParty]?
}

struct DepartureParty: Codable, Identifiable {
    let id, name, adminPath: String
    let guests, seats: Int
}

struct Board: Codable {
    let date, timezone: String
    let departures: [Departure]
}

struct BookingSnapshot: Codable {
    let seats: Int?
    let counts: [String:Int]?
    let product, date, time: String?
    var description: String {
        let passengers = counts.map { values in
            ["adult","child","infant"].compactMap { kind in
                values[kind].flatMap { n in n == 0 ? nil : "\(n) \(kind)" }
            }.joined(separator: ", ")
        }
        return [product, date, time.map { String($0.prefix(5)) }, seats.map { "\($0) booked seats" }, passengers]
            .compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
    }
}

struct EventChanges: Codable {
    let before, after: BookingSnapshot?
    let items: [BookingSnapshot]?
    let contactUpdated: Bool?
}

struct BookingEvent: Codable, Identifiable {
    let id, booking_id, kind, occurred_at, adminPath: String
    let changes: EventChanges
    var title: String { "Booking " + kind }
    var date: Date? {
        let parser = ISO8601DateFormatter()
        parser.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return parser.date(from: occurred_at) ?? ISO8601DateFormatter().date(from: occurred_at)
    }
}

struct ActivityPage: Codable {
    let items: [BookingEvent]
    let next: String?
}

struct BookingDetails: Decodable {
    struct Contact: Decodable {
        let name, email, phone: String?
    }

    let reference, status: String
    let contact: Contact?
}

struct APIError: Error {
    let status: Int
    let message: String
}

enum SessionVault {
    static var query: [String: Any] {
        let origin = Bundle.main.object(forInfoDictionaryKey: "OperationsOrigin") as? String ?? ""
        let account = origin.hasPrefix("https://") ? origin : "isolated-session"
        return [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "com.sightseeingshkodra.operations", kSecAttrAccount as String: account]
    }
    static func load() -> Session? {
        var result: CFTypeRef?
        let lookup = query.merging([kSecReturnData as String: true]) { $1 }
        guard SecItemCopyMatching(lookup as CFDictionary, &result) == errSecSuccess,
              let data = result as? Data else { return nil }
        return try? JSONDecoder().decode(Session.self, from: data)
    }
    static func save(_ session: Session?) {
        SecItemDelete(query as CFDictionary)
        guard let session, let data = try? JSONEncoder().encode(session) else { return }
        let item = query.merging([kSecValueData as String: data,
                                  kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]) { $1 }
        SecItemAdd(item as CFDictionary, nil)
    }
}

@MainActor @Observable final class Operations {
    static let shared = Operations()
    let origin = URL(string: Bundle.main.object(forInfoDictionaryKey: "OperationsOrigin") as? String ?? "http://127.0.0.1:4490")!
    let pushEnabled = Bundle.main.object(forInfoDictionaryKey: "OperationsPushEnabled") as? String == "YES"
    let localTimeZone = TimeZone(identifier: "Europe/Tirane")!
    var session = SessionVault.load()
    var board: Board?
    var events: [BookingEvent] = []
    var selected: BookingEvent?
    var pendingEvent: String?
    var deviceToken: String? = UserDefaults.standard.string(forKey: "operations.apnsToken")
    var registeredToken: String?
    var banner: String?
    var pushMessage: String?
    var syncing = false
    var signingIn = false
    var tab = 0
    private var syncRequested = false
    private var refreshTask: Task<Session, Error>?
    private let monitor = NWPathMonitor()

    init() {
        monitor.pathUpdateHandler = { [weak self] path in
            if path.status == .satisfied { Task { @MainActor in await self?.sync() } }
        }
        monitor.start(queue: DispatchQueue(label: "operations.network"))
    }

    func request<T: Decodable>(_ type: T.Type, query: [URLQueryItem] = [], body: [String:String]? = nil, token: String? = nil) async throws -> T {
        var url = URLComponents(url: origin.appending(path: "api/operations"), resolvingAgainstBaseURL: false)!
        url.queryItems = query.isEmpty ? nil : query
        var request = URLRequest(url: url.url!, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        if let token { request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization") }
        if let body {
            request.httpMethod = "POST"
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONEncoder().encode(body)
        }
        let (data, response) = try await URLSession.shared.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard status == 200 else {
            throw APIError(status: status, message: (try? JSONDecoder().decode([String:String].self, from: data)["message"]) ?? "Unable to reach Operations.")
        }
        return try JSONDecoder().decode(type, from: data)
    }

    func authenticated<T: Decodable>(_ type: T.Type, query: [URLQueryItem] = [], body: [String:String]? = nil) async throws -> T {
        guard let session else { throw APIError(status: 401, message: "Sign in again.") }
        do { return try await request(type, query: query, body: body, token: session.accessToken) }
        catch let error as APIError where error.status == 401 {
            let renewed: Session
            if let active = self.session, active.accessToken != session.accessToken { renewed = active }
            else { renewed = try await refresh(session) }
            return try await request(type, query: query, body: body, token: renewed.accessToken)
        }
    }

    private func refresh(_ previous: Session) async throws -> Session {
        if let refreshTask { return try await refreshTask.value }
        let task = Task { try await request(Session.self, body: ["action":"refresh","refreshToken":previous.refreshToken]) }
        refreshTask = task
        defer { refreshTask = nil }
        let renewed = try await task.value
        guard !Task.isCancelled, session?.userId == renewed.userId else {
            throw APIError(status: 401, message: "Sign in again.")
        }
        session = renewed
        SessionVault.save(renewed)
        return renewed
    }

    func signIn(email: String, password: String) async {
        signingIn = true
        defer { signingIn = false }
        do {
            let result = try await request(Session.self, body:["action":"signin","email":email,"password":password])
            session = result
            SessionVault.save(result)
            banner = nil
            await enableAlerts()
            await sync()
        } catch { banner = (error as? APIError)?.message ?? "Could not reach the test server." }
    }

    func signOut() async {
        if let token = registeredToken ?? deviceToken {
            do {
                let _ = try await authenticated([String:Bool].self, body:["action":"unregister","token":token])
            } catch {
                if let error = error as? APIError, [401,403].contains(error.status) {
                    // Access has already ended on the server.
                } else {
                    banner = "Reconnect to turn off this device’s alerts before signing out."
                    return
                }
            }
        }
        clearSession()
    }

    private func clearSession() {
        refreshTask?.cancel()
        session = nil
        SessionVault.save(nil)
        board = nil
        events = []
        selected = nil
        pendingEvent = nil
        registeredToken = nil
        pushMessage = nil
        tab = 0
    }

    func enableAlerts() async {
        guard pushEnabled else { pushMessage = "Native notifications require an updated build signed with a paid Apple Developer team."; return }
        let notificationCenter = UNUserNotificationCenter.current()
        if await notificationCenter.notificationSettings().authorizationStatus == .denied {
            if let url = URL(string: UIApplication.openSettingsURLString) {
                await UIApplication.shared.open(url)
            }
            return
        }
        do {
            if try await notificationCenter.requestAuthorization(options: [.alert,.sound,.badge]) {
                UIApplication.shared.registerForRemoteNotifications()
            } else { pushMessage = "Alerts are off. Activity will still sync." }
        } catch { pushMessage = "Could not enable alerts. Activity will still sync." }
    }

    func registerDevice() async {
        guard session != nil, let token = deviceToken, token != registeredToken else { return }
        do {
            let _ = try await authenticated([String:Bool].self, body:["action":"register","token":token])
            registeredToken = token
            pushMessage = nil
        } catch { pushMessage = "Alert registration is pending. Activity will still sync." }
    }

    private func readActivity() async throws -> [BookingEvent] {
        var result: [BookingEvent] = []
        var cursor: String?
        repeat {
            let page = try await authenticated(ActivityPage.self, query:cursor.map { [.init(name:"before",value:$0)] } ?? [])
            result.append(contentsOf: page.items)
            cursor = page.next
        } while cursor != nil
        return result
    }

    func sync() async {
        guard let user = session?.userId else { return }
        if syncing { syncRequested = true; return }
        syncing = true
        defer {
            syncing = false
            if syncRequested {
                syncRequested = false
                Task { await sync() }
            }
        }
        // Refresh independently so a departure failure never prevents Activity catch-up.
        do {
            let incoming = try await readActivity()
            guard user == session?.userId else { return }
            events = incoming
            if let current = selected, !incoming.contains(where: { $0.id == current.id }) {
                selected = nil
            }
            banner = nil
            if let id = pendingEvent { await openEvent(id) }
        } catch {
            if let error = error as? APIError, [401,403].contains(error.status) {
                clearSession()
                banner = "Sign in again to view Operations."
                return
            }
            banner = "Could not refresh Activity. Pull to refresh when connected."
        }
        do {
            let incoming = try await authenticated(Board.self, query:[.init(name:"view",value:"today")])
            if user == session?.userId { board = incoming }
        } catch {
            if user == session?.userId && banner == nil { banner = "Today’s departures could not be refreshed." }
        }
        await registerDevice()
    }

    func openEvent(_ id: String) async {
        guard UUID(uuidString:id) != nil else { return }
        pendingEvent = id
        tab = 1
        guard let user = session?.userId else { return }
        do {
            let result = try await authenticated(ActivityPage.self, query:[.init(name:"event",value:id)])
            guard user == session?.userId, pendingEvent == id else { return }
            selected = result.items.first
            pendingEvent = nil
            if selected == nil {
                if let booking = events.first(where: { $0.id == id })?.booking_id {
                    events.removeAll { $0.booking_id == booking }
                }
                banner = "This change is unavailable."
            }
        } catch {
            guard user == session?.userId, pendingEvent == id else { return }
            banner = "Reconnect to open this booking change."
        }
    }
}

final class PushDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey:Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken token: Data) {
        let value = token.map { String(format:"%02x",$0) }.joined()
        Task { @MainActor in
            UserDefaults.standard.set(value, forKey:"operations.apnsToken")
            Operations.shared.deviceToken = value
            await Operations.shared.registerDevice()
        }
    }
    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        Task { @MainActor in Operations.shared.pushMessage = "Push registration is unavailable. Activity will still sync." }
    }
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        if let id = response.notification.request.content.userInfo["eventId"] as? String {
            await Operations.shared.openEvent(id)
        }
    }
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        Task { @MainActor in await Operations.shared.sync() }
        return [.banner,.sound,.list]
    }
}

@main struct OperationsApp: App {
    @UIApplicationDelegateAdaptor(PushDelegate.self) var delegate
    @Environment(\.scenePhase) private var phase
    @State private var model = Operations.shared
    var body: some Scene {
        WindowGroup {
            OperationsView(model:model)
                .task { await model.sync() }
                .onChange(of: phase) { _, phase in
                    if phase == .active {
                        if model.session != nil && model.pushEnabled { UIApplication.shared.registerForRemoteNotifications() }
                        Task { await model.sync() }
                    }
                }
        }
    }
}

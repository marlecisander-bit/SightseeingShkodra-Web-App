import SwiftUI
import UIKit
import UserNotifications
import Security
import Network

enum OperationsAppearance: String, CaseIterable, Identifiable {
    case system = "System", light = "Light", dark = "Dark"
    var id: Self { self }
    var colorScheme: ColorScheme? {
        switch self {
        case .system: nil
        case .light: .light
        case .dark: .dark
        }
    }
}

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
    let capacity: Int?
    let status: String?
    let salesClosed: Bool?
    let parties: [DepartureParty]?
}

struct DepartureParty: Codable, Identifiable {
    let id, name, adminPath: String
    let guests, seats: Int
}

struct Board: Codable {
    let date, timezone: String
    let departures: [Departure]
    var manifestIncluded: Bool? = nil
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
    var sequence: Int64? = nil
    var title: String { "Booking " + kind }
    var date: Date? {
        (try? Date.ISO8601FormatStyle(includingFractionalSeconds: true).parse(occurred_at))
            ?? (try? Date.ISO8601FormatStyle().parse(occurred_at))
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
    var departuresError: String?
    var lastSuccessfulSync: Date?
    var online: Bool?
    var activityLoaded = false
    var pushMessage: String?
    var notificationAuthorization: UNAuthorizationStatus?
    var notificationSoundEnabled = false
    var enablingAlerts = false
    var waitingForAPNs = false
    var toneMessage: String?
    private var apnsTimeout: Task<Void, Never>?
    private var registeringDevice = false
    private var uploadingBadge = false
    private var uploadedBadge: BadgeSnapshot?
    var syncing = false
    var refreshingDepartures = false
    var signingIn = false
    var tab = 0
    private var syncRequested = false
    private var todayRefresh: Task<String?, Never>?
    private var activityRefresh: Task<String?, Never>?
    private var sessionGeneration = UUID()
    var activityRefreshing: Bool { activityRefresh != nil }
    private var refreshTask: Task<Session, Error>?
    private let monitor = NWPathMonitor()

    init() {
        // Older pushes referenced this file. Removing it also retires the previous tone on upgrade.
        if let library = FileManager.default.urls(for: .libraryDirectory, in: .userDomainMask).first {
            let oldSound = library.appending(path: "Sounds", directoryHint: .isDirectory)
                .appending(path: "operations-alert.wav")
            try? FileManager.default.removeItem(at: oldSound)
        }
        UserDefaults.standard.removeObject(forKey: "operations.alertTone")
        monitor.pathUpdateHandler = { [weak self] path in
            let connected = path.status == .satisfied
            Task { @MainActor in
                let reconnected = self?.online == false && connected
                self?.online = connected
                if reconnected { await self?.sync(followUpIfBusy: true) }
            }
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
            guard let active = self.session, active.userId == session.userId else { throw error }
            if active.accessToken != session.accessToken { renewed = active }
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
            Task { await enableAlerts(openSettingsIfDenied: false) }
            await sync()
        } catch { banner = (error as? APIError)?.message ?? "Could not reach Operations." }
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
        sessionGeneration = UUID()
        todayRefresh?.cancel()
        activityRefresh?.cancel()
        session = nil
        SessionVault.save(nil)
        board = nil
        departuresError = nil
        events = []
        activityLoaded = false
        uploadedBadge = nil
        updateIconBadge()
        lastSuccessfulSync = nil
        selected = nil
        pendingEvent = nil
        registeredToken = nil
        finishAPNsRegistration()
        pushMessage = nil
        tab = 0
    }

    var notificationsAllowed: Bool {
        switch notificationAuthorization {
        case .authorized, .provisional, .ephemeral: true
        default: false
        }
    }

    var notificationStatus: String {
        if !pushEnabled { return "Unavailable in this build" }
        if notificationAuthorization == .denied { return "Off in iPhone Settings" }
        if enablingAlerts || waitingForAPNs || registeringDevice { return "Connecting…" }
        if !notificationsAllowed { return notificationAuthorization == nil ? "Checking…" : "Off" }
        if registeredToken == nil { return "Device registration pending" }
        return notificationAuthorization == .provisional ? "Enabled for quiet delivery" : "Enabled on this iPhone"
    }

    func refreshNotificationSettings() async {
        let settings = await UNUserNotificationCenter.current().notificationSettings()
        if notificationAuthorization != settings.authorizationStatus { pushMessage = nil }
        notificationAuthorization = settings.authorizationStatus
        notificationSoundEnabled = settings.soundSetting == .enabled
    }

    func openNotificationSettings() async {
        if let url = URL(string: UIApplication.openNotificationSettingsURLString),
           await UIApplication.shared.open(url) { return }
        if let url = URL(string: UIApplication.openSettingsURLString),
           await UIApplication.shared.open(url) { return }
        await refreshNotificationSettings()
        pushMessage = "Open iPhone Settings, find Operations, and tap Notifications."
    }

    func enableAlerts(openSettingsIfDenied: Bool = true) async {
        guard !enablingAlerts, !waitingForAPNs else { return }
        guard pushEnabled else {
            pushMessage = "Push notifications are unavailable in this build."
            return
        }
        enablingAlerts = true
        pushMessage = nil
        defer { enablingAlerts = false }
        await refreshNotificationSettings()
        if notificationAuthorization == .denied {
            pushMessage = "Turn on Allow Notifications in iPhone Settings."
            if openSettingsIfDenied { await openNotificationSettings() }
            return
        }
        do {
            if !notificationsAllowed || notificationAuthorization == .provisional {
                _ = try await UNUserNotificationCenter.current().requestAuthorization(options: [.alert,.sound,.badge])
                await refreshNotificationSettings()
            }
            if notificationsAllowed {
                if activityLoaded { updateIconBadge() }
                if registeredToken != nil && UIApplication.shared.isRegisteredForRemoteNotifications {
                    pushMessage = "Device registration saved."
                } else {
                    requestAPNsRegistration()
                }
            } else {
                pushMessage = "Notifications are off. Booking changes still appear in Activity."
            }
        } catch { pushMessage = "Could not enable notifications. Try again." }
    }

    func refreshAlertsOnActivation() async {
        await refreshNotificationSettings()
        if pushEnabled && session != nil && notificationsAllowed && registeredToken == nil && !waitingForAPNs {
            requestAPNsRegistration()
        }
    }

    private func requestAPNsRegistration() {
        waitingForAPNs = true
        apnsTimeout?.cancel()
        apnsTimeout = Task {
            try? await Task.sleep(for: .seconds(12))
            guard !Task.isCancelled, waitingForAPNs else { return }
            finishAPNsRegistration(message: "Apple hasn’t confirmed registration yet. Check the connection and try again.")
        }
        UIApplication.shared.registerForRemoteNotifications()
    }

    func finishAPNsRegistration(message: String? = nil) {
        apnsTimeout?.cancel()
        waitingForAPNs = false
        if let message { pushMessage = message }
    }

    func registerDevice() async {
        guard pushEnabled, notificationsAllowed, !registeringDevice,
              let user = session?.userId, let token = deviceToken, token != registeredToken else { return }
        registeringDevice = true
        defer { registeringDevice = false }
        do {
            let _ = try await authenticated([String:Bool].self, body:["action":"register","token":token])
            guard session?.userId == user, deviceToken == token else { return }
            registeredToken = token
            pushMessage = "Device registration saved."
            await uploadBadge()
        } catch {
            if session?.userId == user { pushMessage = "Device registration could not be saved. Try again when connected." }
        }
    }

    func testNotification() async {
        let center = UNUserNotificationCenter.current()
        await refreshNotificationSettings()
        do {
            if notificationAuthorization == .notDetermined {
                _ = try await center.requestAuthorization(options: [.alert,.sound,.badge])
                await refreshNotificationSettings()
            }
            guard notificationsAllowed, notificationSoundEnabled else {
                toneMessage = "Turn on notifications and Sounds in iPhone Settings to hear a test alert."
                return
            }
            let content = UNMutableNotificationContent()
            content.title = "Sightseeing Shkodra"
            content.body = "Test notification"
            content.sound = .default
            try await center.add(UNNotificationRequest(identifier: "operations-tone-test", content: content, trigger: nil))
            toneMessage = "Test notification sent on this iPhone."
        } catch { toneMessage = "The test notification could not be sent." }
    }

    func pullToRefreshToday() async {
        if !syncing { startSync() }
        _ = await todayRefresh?.value
    }

    func pullToRefreshActivity() async {
        if !syncing { startSync() }
        _ = await activityRefresh?.value
    }

    func sync(followUpIfBusy: Bool = false) async {
        if syncing {
            syncRequested = syncRequested || followUpIfBusy
        } else {
            startSync()
        }
        _ = await todayRefresh?.value
        _ = await activityRefresh?.value
    }

    private func startSync() {
        guard session != nil else { return }
        let generation = sessionGeneration
        syncing = true
        let today = Task {
            let message = await refreshToday(for: generation)
            if generation == sessionGeneration { departuresError = message }
            return message
        }
        let activity = Task {
            let message = await refreshActivity(for: generation)
            if generation == sessionGeneration { banner = message }
            return message
        }
        todayRefresh = today
        activityRefresh = activity

        Task {
            _ = await today.value
            _ = await activity.value
            todayRefresh = nil
            activityRefresh = nil
            syncing = false
            if generation == sessionGeneration {
                Task { await registerDevice() }
            }
            let needsFollowUp = syncRequested || generation != sessionGeneration
            syncRequested = false
            if needsFollowUp { startSync() }
        }
    }

    private func refreshActivity(for generation: UUID) async -> String? {
        do {
            let previous = events
            var incoming: [BookingEvent] = []
            var seen = Set<String>()
            var cursor: String?
            repeat {
                let query = cursor.map { [URLQueryItem(name: "before", value: $0)] } ?? []
                let page = try await authenticated(ActivityPage.self, query: query)
                guard generation == sessionGeneration, !Task.isCancelled else { return nil }
                incoming.append(contentsOf: page.items.filter { seen.insert($0.id).inserted })

                // Show the newest page while older history is being checked.
                // Keep visible history available until the authoritative refresh finishes.
                if cursor == nil && page.next != nil {
                    let oldestSequence = page.items.last?.sequence
                    events = incoming + previous.filter { event in
                        guard !seen.contains(event.id) else { return false }
                        guard let oldestSequence, let sequence = event.sequence else { return true }
                        return sequence < oldestSequence
                    }
                }
                cursor = page.next
            } while cursor != nil
            events = incoming
            activityLoaded = true
            reconcileBadge()
            if let current = selected, !seen.contains(current.id) { selected = nil }
            if let id = pendingEvent { Task { await openEvent(id) } }
            return nil
        } catch {
            guard generation == sessionGeneration, !Task.isCancelled else { return nil }
            if let error = error as? APIError, [401,403].contains(error.status) {
                clearSession()
                banner = "Sign in again to view Operations."
                return nil
            }
            return "Could not refresh Activity. Pull to refresh when connected."
        }
    }

    private func refreshToday(for generation: UUID) async -> String? {
        refreshingDepartures = true
        defer { refreshingDepartures = false }
        do {
            let incoming = try await authenticated(Board.self, query: [
                .init(name: "view", value: "today"), .init(name: "includeManifest", value: "1"),
            ])
            guard generation == sessionGeneration, !Task.isCancelled else { return nil }
            if incoming.manifestIncluded == true {
                board = incoming
                lastSuccessfulSync = Date()
                return nil
            }
            if board?.date != incoming.date { board = incoming }
            if incoming.manifestIncluded == false { return "Booking counts could not be refreshed." }

            // Continue to support a server that predates the combined Today response.
            do {
                let manifest = try await dayBoard(incoming.date)
                guard generation == sessionGeneration, !Task.isCancelled else { return nil }
                board = manifest
                lastSuccessfulSync = Date()
                return nil
            } catch { return "Booking counts could not be refreshed." }
        } catch { return "Today’s departures could not be refreshed." }
    }

    private var readRevision = 0

    var readEventIDs: Set<String> {
        _ = readRevision
        guard let user = session?.userId else { return [] }
        return Set(UserDefaults.standard.stringArray(forKey: "operations.readEvents.\(user)") ?? [])
    }

    var unreadEvents: Int {
        let read = readEventIDs
        return events.count { !read.contains($0.id) }
    }

    func markAllEventsRead() {
        saveReadEvents(readEventIDs.union(events.map(\.id)))
    }

    private func saveReadEvents(_ ids: Set<String>) {
        guard let user = session?.userId else { return }
        UserDefaults.standard.set(Array(ids), forKey: "operations.readEvents.\(user)")
        readRevision += 1
        if activityLoaded { reconcileBadge() }
    }

    private struct BadgeSnapshot: Equatable {
        let user: String
        let token: String
        let sequence: Int64
        let unread: Int
    }

    private var badgeSnapshot: BadgeSnapshot? {
        guard activityLoaded, let user = session?.userId, let token = registeredToken,
              token == deviceToken else { return nil }
        guard let sequence = events.first?.sequence ?? (events.isEmpty ? 0 : nil) else { return nil }
        return BadgeSnapshot(user: user, token: token, sequence: sequence, unread: unreadEvents)
    }

    private func updateIconBadge() {
        UNUserNotificationCenter.current().setBadgeCount(unreadEvents, withCompletionHandler: nil)
    }

    private func reconcileBadge() {
        updateIconBadge()
        Task { await uploadBadge() }
    }

    private func uploadBadge() async {
        guard !uploadingBadge else { return }
        uploadingBadge = true
        defer { uploadingBadge = false }
        while let snapshot = badgeSnapshot, snapshot != uploadedBadge {
            do {
                _ = try await authenticated([String: Bool].self, body: [
                    "action": "updateBadge", "token": snapshot.token,
                    "sequence": String(snapshot.sequence), "unread": String(snapshot.unread),
                ])
                guard snapshot.user == session?.userId else { continue }
                uploadedBadge = snapshot
            } catch { return }
        }
    }

    var notificationPermissionLabel: String {
        switch notificationAuthorization {
        case .authorized: "Allowed"
        case .provisional: "Provisional"
        case .ephemeral: "Temporary"
        case .denied: "Denied"
        case .notDetermined: "Not requested"
        default: "Checking…"
        }
    }

    var notificationRegistrationLabel: String {
        if !pushEnabled { return "Unavailable in this build" }
        if waitingForAPNs || registeringDevice { return "Connecting…" }
        return registeredToken != nil ? "Registered" : "Not verified"
    }

    func dayBoard(_ date: String) async throws -> Board {
        try await authenticated(Board.self, query: [
            .init(name: "view", value: "day"), .init(name: "date", value: date),
            .init(name: "includeClosed", value: "1"),
        ])
    }

    var timeZone: TimeZone {
        board.flatMap { TimeZone(identifier: $0.timezone) } ?? localTimeZone
    }

    var syncStatus: String {
        if online == false { return "Offline" }
        if refreshingDepartures { return "Updating…" }
        if departuresError != nil { return "Refresh incomplete" }
        guard let lastSuccessfulSync else { return "Waiting to sync" }
        return "Updated " + lastSuccessfulSync.formatted(Date.FormatStyle(timeZone: timeZone).hour().minute())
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
            if selected != nil {
                let missingFromFeed = !events.contains(where: { $0.id == id })
                saveReadEvents(readEventIDs.union([id]))
                if missingFromFeed { Task { await sync(followUpIfBusy: true) } }
            }
            pendingEvent = nil
            if selected == nil {
                if let booking = events.first(where: { $0.id == id })?.booking_id {
                    events.removeAll { $0.booking_id == booking }
                    reconcileBadge()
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
            Operations.shared.finishAPNsRegistration()
            await Operations.shared.registerDevice()
        }
    }
    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        Task { @MainActor in Operations.shared.finishAPNsRegistration(message: "Apple could not register this iPhone for notifications. Try again.") }
    }
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        if let id = response.notification.request.content.userInfo["eventId"] as? String {
            await Operations.shared.openEvent(id)
        }
    }
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        if notification.request.identifier != "operations-tone-test" {
            Task { @MainActor in await Operations.shared.sync(followUpIfBusy: true) }
        }
        return [.banner,.sound,.list]
    }
}

@main struct OperationsApp: App {
    @UIApplicationDelegateAdaptor(PushDelegate.self) var delegate
    @Environment(\.scenePhase) private var phase
    @State private var model = Operations.shared
    @AppStorage("operations.appearance") private var appearance: OperationsAppearance = .system
    var body: some Scene {
        WindowGroup {
            OperationsView(model:model)
                .preferredColorScheme(appearance.colorScheme)
                .onChange(of: phase, initial: true) { _, phase in
                    if phase == .active {
                        Task { await model.refreshAlertsOnActivation() }
                        Task { await model.sync() }
                    }
                }
        }
    }
}

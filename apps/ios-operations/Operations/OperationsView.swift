import SwiftUI
import UIKit

struct OperationsView: View {
    @Bindable var model: Operations
    @AppStorage("operations.appearance") private var appearance: OperationsAppearance = .system
    @State private var email = ""
    @State private var password = ""
    @State private var showSettings = false
    @State private var showAvailability = false
    @State private var availabilityDeparture: Departure?
    @State private var availabilityDate = Date()
    @State private var calendarDate = Date()
    @State private var activityFilter: ActivityFilter = .all
    @State private var availabilityRevision = 0
    @State private var serviceDate: Date?
    @State private var departureNavigationID = UUID()

    private var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = model.timeZone
        calendar.firstWeekday = 2
        return calendar
    }

    var body: some View {
        Group {
            if model.session == nil { signIn }
            else {
                TabView(selection:$model.tab) {
                    NavigationStack {
                        today
                        .navigationTitle(serviceDate?.formatted(Date.FormatStyle(timeZone: model.timeZone).month(.abbreviated).day()) ?? "Today")
                        .navigationBarTitleDisplayMode(.inline)
                        .toolbar {
                            settings
                            ToolbarItem(placement: .topBarLeading) {
                                Button("Availability", systemImage: "calendar.badge.minus") {
                                    showAvailabilityFor(nil)
                                }
                            }
                        }
                    }
                    .id(departureNavigationID)
                    .tabItem { Label("Today", systemImage: "sun.max") }.tag(0)
                    NavigationStack {
                        MonthPicker(model: model, calendar: calendar, selected: $calendarDate,
                                    revision: availabilityRevision, manage: showAvailabilityFor)
                            .toolbar { settings }
                    }
                    .tabItem { Label("Calendar", systemImage: "calendar") }.tag(2)
                    NavigationStack { activity.navigationTitle("Activity").navigationBarTitleDisplayMode(.inline).toolbar { settings } }
                        .tabItem { Label("Activity",systemImage:"clock.arrow.circlepath") }
                        .badge(model.unreadEvents).tag(1)
                }
                .sheet(isPresented: $showAvailability) {
                    NavigationStack {
                        AvailabilityEditor(model: model, date: availabilityDate, target: availabilityDeparture) {
                            availabilityRevision += 1
                            Task { await model.sync(followUpIfBusy: true) }
                        }
                    }
                    .preferredColorScheme(appearance.colorScheme)
                }
                .sheet(item:$model.selected) { event in
                    NavigationStack { eventDetail(event).navigationTitle(event.title).navigationBarTitleDisplayMode(.inline)
                        .toolbar { Button("Done") { model.selected = nil } } }
                    .preferredColorScheme(appearance.colorScheme)
                }
                .sheet(isPresented:$showSettings) {
                    NavigationStack {
                        Form {
                            Section("Appearance") {
                                Picker("Appearance", selection: $appearance) {
                                    ForEach(OperationsAppearance.allCases) { option in
                                        Text(option.rawValue).tag(option)
                                    }
                                }
                                .pickerStyle(.segmented)
                            }
                            Section("Account") {
                                LabeledContent("Access", value: "Signed-in owner")
                            }
                            Section("Notifications") {
                                LabeledContent("iPhone permission", value: model.notificationPermissionLabel)
                                LabeledContent("Device registration", value: model.notificationRegistrationLabel)
                                if model.pushEnabled && model.notificationAuthorization == .denied {
                                    Button("Open iPhone Notification Settings") {
                                        Task { await model.openNotificationSettings() }
                                    }
                                } else if model.registeredToken == nil || !model.notificationsAllowed {
                                    Button("Enable notifications") { Task { await model.enableAlerts() } }
                                        .disabled(model.enablingAlerts || model.waitingForAPNs)
                                } else {
                                    Button("Open iPhone Notification Settings") {
                                        Task { await model.openNotificationSettings() }
                                    }
                                }
                                if let notice = model.pushMessage {
                                    Text(notice).font(.footnote).foregroundStyle(.secondary)
                                }
                                if model.notificationsAllowed && !model.notificationSoundEnabled {
                                    Text("Sounds are off in iPhone Notification Settings.")
                                        .font(.footnote).foregroundStyle(.secondary)
                                }
                            }
                            Section("Notification sound") {
                                LabeledContent("Tone", value: "iPhone Default Alerts")
                                    .accessibilityIdentifier("notification-tone-system")
                                Text("Choose a classic tone in iPhone Settings → Sounds & Haptics → Default Alerts → Classic. This choice applies to other apps that use Default Alerts.")
                                    .font(.footnote).foregroundStyle(.secondary)
                                Button("Play local test notification") { Task { await model.testNotification() } }
                                if let notice = model.toneMessage {
                                    Text(notice).font(.footnote).foregroundStyle(.secondary)
                                }
                            }
                            Section("Connection") {
                                LabeledContent("Status", value: model.syncStatus)
                                if let date = model.lastSuccessfulSync {
                                    LabeledContent("Last synchronized", value: date.formatted(.dateTime.month().day().hour().minute()))
                                }
                                Button("Refresh bookings and activity") { Task { await model.sync() } }
                                    .disabled(model.syncing)
                            }
                            Section("About") {
                                LabeledContent("Version", value: Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "—")
                                LabeledContent("Build", value: Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "—")
                            }
                            Section {
                                Button("Sign out", role: .destructive) {
                                    Task {
                                        await model.signOut()
                                        if model.session == nil { showSettings = false }
                                    }
                                }
                            }
                        }
                        .scrollContentBackground(.hidden)
                        .background(OperationsPalette.canvas)
                        .navigationTitle("Settings")
                        .toolbar { Button("Done") { showSettings = false } }
                        .task { await model.refreshNotificationSettings() }
                    }
                    .preferredColorScheme(appearance.colorScheme)
                }
            }
        }
        .tint(OperationsPalette.brand)
        .labeledContentStyle(OperationsValueStyle())
        .onChange(of: model.session?.userId) { _, _ in
            serviceDate = nil
            calendarDate = Date()
            activityFilter = .all
        }
    }

    private func showDepartures(for date: Date?) {
        serviceDate = date
        departureNavigationID = UUID()
        model.tab = 0
    }

    private func showAvailabilityFor(_ departure: Departure?) {
        showAvailabilityFor(departure, on: serviceDate ?? Date())
    }

    private func showAvailabilityFor(_ departure: Departure?, on date: Date) {
        availabilityDeparture = departure
        availabilityDate = date
        showAvailability = true
    }

    private var signIn: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Staff email",text:$email).textContentType(.username).keyboardType(.emailAddress)
                        .textInputAutocapitalization(.never).autocorrectionDisabled()
                    SecureField("Password",text:$password).textContentType(.password)
                    Button {
                        let submitted=password
                        password=""
                        Task { await model.signIn(email:email,password:submitted) }
                    } label: {
                        if model.signingIn { ProgressView() }
                        else { Text("Sign in") }
                    }.disabled(email.isEmpty || password.isEmpty || model.signingIn)
                } header: { Text("Owner sign-in") }
                if let notice=model.banner { Text(notice).foregroundStyle(.red) }
            }.navigationTitle("Shkodra Operations")
        }
    }

    private var today: some View {
        let selected = serviceDate ?? Date()
        return List {
            if let serviceDate {
                DateBoard(model: model, date: serviceDate, revision: availabilityRevision,
                          manage: showAvailabilityFor) { todayHeader(for: selected) }
            } else {
                BoardRows(board: model.board, busy: model.refreshingDepartures, unavailable: model.departuresError != nil || model.online == false,
                          model: model, manage: showAvailabilityFor, retry: { await model.pullToRefreshToday() }) {
                    todayHeader(for: selected)
                }
            }
        }
        .scrollContentBackground(.hidden)
        .background(OperationsPalette.canvas)
        .refreshable {
            if serviceDate == nil { await model.pullToRefreshToday() }
            else { availabilityRevision += 1 }
        }
    }

    private func todayHeader(for selected: Date) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 12) {
                    todayBrand.fixedSize(horizontal: true, vertical: false)
                    Spacer(minLength: 0)
                    todaySyncStatus.fixedSize(horizontal: true, vertical: false)
                }
                VStack(alignment: .leading, spacing: 4) {
                    todayBrand
                    todaySyncStatus
                }
            }
            .foregroundStyle(.secondary)
            HStack {
                Text(selected.formatted(Date.FormatStyle(timeZone: calendar.timeZone).weekday(.wide).day().month(.wide).year()))
                    .font(.subheadline.weight(.semibold)).foregroundStyle(OperationsPalette.ink)
                if !calendar.isDateInToday(selected) {
                    Spacer(minLength: 8)
                    Button("Today") { showDepartures(for: nil) }.buttonStyle(.borderless)
                        .font(.footnote.weight(.semibold)).frame(minWidth: 44, minHeight: 44)
                }
            }
            DateStrip(calendar: calendar, date: selected) { date in
                showDepartures(for: calendar.isDateInToday(date) ? nil : date)
            }
            if let notice = model.banner {
                Label(notice, systemImage: "exclamationmark.circle")
                    .labelStyle(OperationsIconLabelStyle()).font(.footnote)
                    .foregroundStyle(OperationsPalette.Accent.attention.ink)
            }
        }
    }

    private var todayBrand: some View {
        Text("SIGHTSEEING SHKODRA").font(.caption2.weight(.semibold)).tracking(1.4)
    }

    private var todaySyncStatus: some View {
        HStack(spacing: 5) {
            Image(systemName: model.online == false ? "wifi.slash" : "arrow.trianglehead.clockwise")
                .accessibilityHidden(true)
            Text(model.syncStatus).monospacedDigit()
        }
        .font(.caption)
    }

    private var activity: some View {
        let events = model.events.filter { activityFilter == .all || $0.kind == activityFilter.rawValue }
        let readEventIDs = model.readEventIDs
        let groups = Dictionary(grouping: events) { $0.date.map { serviceDateKey($0, in: calendar.timeZone) } ?? "" }
        return List {
            Picker("Activity filter", selection: $activityFilter) {
                ForEach(ActivityFilter.allCases) { Text($0.label).tag($0) }
            }
            .pickerStyle(.segmented)
            .listRowBackground(OperationsPalette.card)
            if model.unreadEvents > 0 {
                HStack {
                    Text("\(model.unreadEvents) unread").font(.subheadline.monospacedDigit())
                    Spacer()
                    Button("Mark all as read") { model.markAllEventsRead() }.buttonStyle(.plain).foregroundStyle(OperationsPalette.brand)
                }
                .listRowBackground(OperationsPalette.card)
            }
            if let notice = model.banner {
                Label(notice, systemImage: "exclamationmark.circle").font(.footnote)
                    .listRowBackground(OperationsPalette.card)
            }
            if events.isEmpty {
                if model.activityRefreshing && !model.activityLoaded { ProgressView("Loading activity…") }
                else if !model.activityLoaded {
                    OperationsEmpty(symbol: "wifi.slash", title: "Activity unavailable", message: "Reconnect or pull to refresh.")
                } else {
                    OperationsEmpty(symbol: "checkmark.circle", title: activityFilter == .all ? "You’re all caught up." : "No matching activity",
                                    message: activityFilter == .all ? "New bookings, changes and cancellations will appear here." : "Choose another filter to see more booking activity.")
                }
            }
            ForEach(groups.keys.sorted(by: >), id: \.self) { day in
                Section {
                    ForEach(groups[day, default: []]) { event in
                        Button {
                            Task { await model.openEvent(event.id) }
                        } label: {
                            ActivityCard(event: event, timeZone: calendar.timeZone, unread: !readEventIDs.contains(event.id))
                        }
                        .buttonStyle(.plain)
                        .accessibilityIdentifier("booking-event-\(event.kind)")
                        .listRowBackground(OperationsPalette.card)
                        .listRowSeparatorTint(OperationsPalette.separator)
                    }
                } header: {
                    Text(groups[day]?.first?.date?.formatted(Date.FormatStyle(timeZone: calendar.timeZone).weekday(.wide).month(.wide).day()) ?? "Date unavailable")
                }
            }
        }
        .scrollContentBackground(.hidden)
        .background(OperationsPalette.canvas)
        .refreshable { await model.pullToRefreshActivity() }
    }

    private func eventDetail(_ event: BookingEvent) -> some View {
        List {
            BookingContactSection(model: model, bookingID: event.booking_id, adminPath: event.adminPath,
                                  summary: (event.changes.after ?? event.changes.before ?? event.changes.items?.first)?.description)
                .listRowBackground(OperationsPalette.card)
            if let date=event.date { Text(date.formatted(Date.FormatStyle(date: .abbreviated, time: .shortened, timeZone: model.timeZone))) }
            if let before=event.changes.before { Section("Before") { Text(before.description) } }
            if let after=event.changes.after { Section("After") { Text(after.description) } }
            if let items=event.changes.items {
                Section("Departure and seats") {
                    ForEach(Array(items.enumerated()),id:\.offset) { _, item in Text(item.description) }
                }
            }
            if event.changes.contactUpdated == true { Text("Customer contact details updated.") }
        }
        .scrollContentBackground(.hidden)
        .background(OperationsPalette.canvas)
        .environment(\.timeZone, model.timeZone)
    }

    private var settings: some ToolbarContent {
        ToolbarItem(placement:.topBarTrailing) {
            Button("Settings",systemImage:"gearshape") { showSettings = true }
        }
    }
}

private enum OperationsPalette {
    static let brand = adaptive(light: 0x006C7C, dark: 0x35C6DC)
    static let canvas = adaptive(light: 0xF4F7FA, dark: 0x0B111A)
    static let card = adaptive(light: 0xFFFFFF, dark: 0x172330)
    static let elevated = adaptive(light: 0xEAF0F4, dark: 0x202D3B)
    static let ink = adaptive(light: 0x142436, dark: 0xF2F5F8)
    static let muted = adaptive(light: 0x53677A, dark: 0x94A3B8)
    static let separator = adaptive(light: 0xDFE7EE, dark: 0x2A3948)
    static let capacityEmpty = adaptive(light: 0xD9E3EA, dark: 0x344251)

    private static func adaptive(light: UInt32, dark: UInt32) -> Color {
        Color(uiColor: UIColor { traits in
            let value = traits.userInterfaceStyle == .dark ? dark : light
            return UIColor(red: CGFloat((value >> 16) & 255) / 255, green: CGFloat((value >> 8) & 255) / 255,
                           blue: CGFloat(value & 255) / 255, alpha: 1)
        })
    }

    enum Accent {
        case booked, open, attention, closed, neutral
        var surface: Color { ink.opacity(0.12) }
        var ink: Color {
            switch self {
            case .booked: OperationsPalette.brand
            case .open: adaptive(light: 0x126747, dark: 0x36C98F)
            case .attention: adaptive(light: 0x805000, dark: 0xF2AE54)
            case .closed: adaptive(light: 0xA42640, dark: 0xF06470)
            case .neutral: OperationsPalette.muted
            }
        }
    }
}

private enum ActivityFilter: String, CaseIterable, Identifiable {
    case all, confirmed, modified, cancelled
    var id: Self { self }
    var label: String {
        switch self {
        case .all: "All"
        case .confirmed: "New"
        case .modified: "Changes"
        case .cancelled: "Cancelled"
        }
    }
}

private struct OperationsEmpty: View {
    let symbol: String
    let title: String
    let message: String
    var body: some View {
        VStack(spacing: 8) {
            Image(systemName: symbol).font(.title2).foregroundStyle(OperationsPalette.brand).accessibilityHidden(true)
            Text(title).font(.headline)
            Text(message).font(.footnote).foregroundStyle(OperationsPalette.muted)
        }
        .multilineTextAlignment(.center).frame(maxWidth: .infinity).padding(16)
        .listRowBackground(OperationsPalette.card)
    }
}

private struct OperationsValueStyle: LabeledContentStyle {
    func makeBody(configuration: Configuration) -> some View {
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .firstTextBaseline, spacing: 12) {
                configuration.label.fixedSize(horizontal: true, vertical: false)
                Spacer(minLength: 0)
                configuration.content.foregroundStyle(.secondary).fixedSize(horizontal: true, vertical: false)
            }
            VStack(alignment: .leading, spacing: 4) {
                configuration.label
                configuration.content.foregroundStyle(.secondary)
            }
        }
        .accessibilityElement(children: .combine)
    }
}

private struct OperationsIconLabelStyle: LabelStyle {
    func makeBody(configuration: Configuration) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            configuration.icon.frame(width: 22).accessibilityHidden(true)
            configuration.title
        }
    }
}

private struct DateArrowButton: View {
    let label: String
    let symbol: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: symbol)
                .font(.body.weight(.semibold))
                .frame(width: 44, height: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.borderless)
        .accessibilityLabel(label)
    }
}

private struct DateStrip: View {
    let calendar: Calendar
    let date: Date
    let select: (Date) -> Void
    var body: some View {
        HStack(spacing: 4) {
            dayButton(-1, symbol: "chevron.left", label: "Previous day")
            DatePicker("Service date", selection: Binding(get: { date }, set: select), displayedComponents: .date)
                .labelsHidden().datePickerStyle(.compact).frame(maxWidth: .infinity)
            dayButton(1, symbol: "chevron.right", label: "Next day")
        }
        .environment(\.calendar, calendar).environment(\.timeZone, calendar.timeZone)
    }

    private func dayButton(_ offset: Int, symbol: String, label: String) -> some View {
        DateArrowButton(label: label, symbol: symbol) {
            if let next = calendar.date(byAdding: .day, value: offset, to: date) {
                UISelectionFeedbackGenerator().selectionChanged()
                select(next)
            }
        }
    }
}

private struct TodaySummary: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    let board: Board

    var body: some View {
        let manifests = board.departures.compactMap(\.parties)
        let complete = manifests.count == board.departures.count
        let parties = manifests.flatMap { $0 }
        let bookedSeats = board.departures.reduce(0) { $0 + $1.booked }
        let capacity = board.departures.allSatisfy { $0.capacity != nil }
            ? board.departures.compactMap(\.capacity).reduce(0, +) : nil
        let utilization = capacity.flatMap { $0 > 0 ? Double(bookedSeats) / Double($0) : nil }
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .top, spacing: 12) {
                metrics(complete: complete, parties: parties, bookedSeats: bookedSeats,
                        capacity: capacity, utilization: utilization)
            }
            VStack(alignment: .leading, spacing: 12) {
                metrics(complete: complete, parties: parties, bookedSeats: bookedSeats,
                        capacity: capacity, utilization: utilization)
            }
        }
        .animation(reduceMotion ? nil : .easeInOut(duration: 0.2), value: utilization)
    }

    @ViewBuilder private func metrics(complete: Bool, parties: [DepartureParty], bookedSeats: Int,
                                      capacity: Int?, utilization: Double?) -> some View {
        metric("Bookings") {
            Text(complete ? Set(parties.map(\.id)).count.formatted() : "—")
        }
        metric("Passengers") {
            Text(complete ? parties.reduce(0) { $0 + $1.guests }.formatted() : "—")
        }
        VStack(alignment: .leading, spacing: 3) {
            metric("Occupancy") {
                HStack(spacing: 6) {
                    Text(utilization?.formatted(.percent.precision(.fractionLength(0))) ?? "—")
                        .contentTransition(reduceMotion ? .identity : .numericText())
                    ZStack {
                        Circle().stroke(OperationsPalette.capacityEmpty, lineWidth: 3)
                        Circle().trim(from: 0, to: min(max(utilization ?? 0, 0), 1))
                            .stroke(OperationsPalette.brand, style: StrokeStyle(lineWidth: 3, lineCap: .round))
                            .rotationEffect(.degrees(-90))
                    }
                    .frame(width: 18, height: 18)
                    .accessibilityHidden(true)
                }
            }
            if let capacity {
                Text("\(bookedSeats)/\(capacity) seats")
                    .font(.caption.monospacedDigit()).foregroundStyle(OperationsPalette.muted)
            }
        }
        .accessibilityElement(children: .combine)
    }

    private func metric<Value: View>(_ label: String, @ViewBuilder value: () -> Value) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            value().font(.title3.monospacedDigit().weight(.bold))
            Text(label).font(.caption).foregroundStyle(OperationsPalette.muted)
        }
        .fixedSize(horizontal: true, vertical: false)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

private struct SeatCapacityIndicator: View {
    let booked: Int
    let capacity: Int

    var body: some View {
        if capacity > 0 {
            if capacity <= 12 {
                HStack(spacing: 3) {
                    ForEach(0..<capacity, id: \.self) { seat in
                        Capsule().fill(seat < booked ? OperationsPalette.brand : OperationsPalette.capacityEmpty)
                            .frame(width: 8, height: 6)
                    }
                }.accessibilityHidden(true)
            } else {
                ProgressView(value: Double(min(max(booked, 0), capacity)), total: Double(capacity))
                    .tint(OperationsPalette.brand).accessibilityHidden(true)
            }
        }
    }
}

private struct DepartureCard: View {
    let departure: Departure
    let date: String
    let model: Operations
    let manage: (Departure) -> Void

    var body: some View {
        NavigationLink {
            DepartureDetails(model: model, departure: departure, date: date, manage: manage)
        } label: {
            VStack(alignment: .leading, spacing: 6) {
                ViewThatFits(in: .horizontal) {
                    HStack {
                        Text(departure.time).font(.title3.monospacedDigit().weight(.semibold))
                        Spacer(minLength: 8)
                        DepartureStatus(departure: departure)
                    }
                    VStack(alignment: .leading, spacing: 5) {
                        Text(departure.time).font(.title3.monospacedDigit().weight(.semibold))
                        DepartureStatus(departure: departure)
                    }
                }
                if let capacity = departure.capacity, capacity > 0 {
                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: 12) {
                            seatCaption.fixedSize(horizontal: true, vertical: false)
                            if capacity <= 12 { Spacer(minLength: 0) }
                            SeatCapacityIndicator(booked: departure.booked, capacity: capacity)
                                .frame(minWidth: capacity > 12 ? 64 : nil)
                        }
                        VStack(alignment: .leading, spacing: 6) {
                            seatCaption
                            SeatCapacityIndicator(booked: departure.booked, capacity: capacity)
                        }
                    }
                } else {
                    seatCaption
                }
            }
            .frame(minHeight: 44, alignment: .leading)
            .padding(.vertical, 4)
        }
        .accessibilityIdentifier(departure.booked > 0 ? "departure-with-bookings" : "departure")
        .listRowBackground(OperationsPalette.card)
        .listRowSeparatorTint(OperationsPalette.separator)
    }

    private var seatCaption: some View {
        Text(departure.seatLabel)
            .font(.subheadline.monospacedDigit())
            .foregroundStyle(OperationsPalette.muted)
    }
}

private struct DepartureStatus: View {
    let departure: Departure
    var body: some View {
        let status: (String, OperationsPalette.Accent) = switch departure.status {
        case "completed": ("Completed", .booked)
        case "cancelled": ("Cancelled", .closed)
        case "in_progress": ("In progress", .booked)
        case "boarding": ("Boarding", .attention)
        default:
            if departure.salesClosed == true {
                ("Sales closed", .closed)
            } else if let capacity = departure.capacity, capacity > 0, departure.booked >= capacity {
                ("Sold out", .closed)
            } else if let available = departure.available {
                available == 0 ? ("No seats available", .attention) : available <= 2 ? ("Nearly full", .attention) : ("Open", .open)
            } else { ("Availability unknown", .booked) }
        }
        Text(status.0).font(.caption.weight(.semibold)).foregroundStyle(status.1.ink)
            .padding(.horizontal, 8).padding(.vertical, 4)
            .background(status.1.surface, in: Capsule())
    }
}

private extension Departure {
    var seatLabel: String {
        if let available, salesClosed != true { return "\(booked) booked · \(available) available" }
        return "\(booked) booked"
    }
}

private struct DepartureDetails: View {
    let model: Operations
    let departure: Departure
    let date: String
    let manage: (Departure) -> Void
    @State private var parties: [DepartureParty]?
    @State private var unavailable = false

    var body: some View {
        List {
            Section("Departure") {
                Text(departure.title).font(.headline)
                LabeledContent("Date", value: date)
                DepartureStatus(departure: departure)
                LabeledContent("Booked seats", value: departure.booked.formatted()).monospacedDigit()
                if let available = departure.available, departure.salesClosed != true {
                    LabeledContent("Remaining seats", value: available.formatted()).monospacedDigit()
                }
                if let capacity = departure.capacity {
                    VStack(alignment: .leading, spacing: 8) {
                        LabeledContent("Scheduled capacity", value: capacity.formatted()).monospacedDigit()
                        SeatCapacityIndicator(booked: departure.booked, capacity: capacity)
                    }
                }
                if let manifest = parties ?? departure.parties {
                    LabeledContent("Confirmed bookings", value: manifest.count.formatted()).monospacedDigit()
                    LabeledContent("Booked passengers", value: manifest.reduce(0) { $0 + $1.guests }.formatted()).monospacedDigit()
                }
            }.listRowBackground(OperationsPalette.card)
            Section("Bookings") {
                if let parties = parties ?? departure.parties {
                    if parties.isEmpty { Text("No confirmed bookings").foregroundStyle(.secondary) }
                    ForEach(parties) { party in
                        NavigationLink {
                            List {
                                BookingContactSection(model: model, bookingID: party.id, adminPath: party.adminPath,
                                                      summary: "\(date) · \(departure.time) · \(party.guests) guests")
                            }
                            .scrollContentBackground(.hidden)
                            .background(OperationsPalette.canvas)
                            .navigationTitle("Booking")
                        } label: {
                            VStack(alignment: .leading, spacing: 4) {
                                Text(party.name)
                                Text("\(party.guests) guests · \(party.seats) seats")
                                    .font(.subheadline).foregroundStyle(.secondary)
                            }
                        }
                    }
                } else if unavailable {
                    Button("Retry booking lookup") { Task { await load() } }
                } else {
                    ProgressView("Loading bookings…")
                }
            }
            if let scheduleId = departure.scheduleId, !scheduleId.isEmpty {
                Section("Sales management") {
                    Button {
                        manage(departure)
                    } label: {
                        Label("Manage departure sales", systemImage: "calendar.badge.minus")
                    }
                }.listRowBackground(OperationsPalette.card)
            }
        }
        .navigationTitle(departure.time)
        .scrollContentBackground(.hidden)
        .background(OperationsPalette.canvas)
        .task { if departure.parties == nil { await load() } }
        .refreshable { await load() }
    }

    private func load() async {
        do {
            let board = try await model.dayBoard(date)
            guard !Task.isCancelled else { return }
            parties = board.departures.first(where: { $0.id == departure.id })?.parties ?? []
            unavailable = false
        } catch {
            if !Task.isCancelled { unavailable = true }
        }
    }
}

private struct ActivityCard: View {
    let event: BookingEvent
    let timeZone: TimeZone
    let unread: Bool

    private var accent: OperationsPalette.Accent {
        switch event.kind {
        case "confirmed": .open
        case "modified": .attention
        case "cancelled": .closed
        default: .neutral
        }
    }

    private var icon: String {
        switch event.kind {
        case "confirmed": "checkmark.circle"
        case "modified": "arrow.left.arrow.right"
        case "cancelled": "xmark.circle"
        default: "clock"
        }
    }

    private var summary: String? {
        if let before = event.changes.before, let after = event.changes.after {
            var differences: [String] = []
            if let old = before.date, let new = after.date, old != new {
                differences.append("Date: \(old) → \(new)")
            }
            if let old = before.time?.prefix(5), let new = after.time?.prefix(5), old != new {
                differences.append("Departure: \(old) → \(new)")
            }
            if let old = before.counts?.values.reduce(0, +), let new = after.counts?.values.reduce(0, +), old != new {
                differences.append("Passengers: \(old) → \(new)")
            } else if let old = before.seats, let new = after.seats, old != new {
                differences.append("Seats: \(old) → \(new)")
            }
            return differences.isEmpty ? after.description : differences.joined(separator: "\n")
        }
        if event.changes.contactUpdated == true { return "Contact details updated" }
        return (event.changes.after ?? event.changes.before ?? event.changes.items?.first)?.description
    }

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: icon)
                .font(.title3.weight(.semibold))
                .foregroundStyle(accent.ink)
                .frame(width: 40, height: 40)
                .background(accent.surface, in: RoundedRectangle(cornerRadius: 11))
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 5) {
                Text(event.title).font(.headline)
                    .foregroundStyle(OperationsPalette.ink)
                if let summary, !summary.isEmpty {
                    Text(summary).font(.subheadline.monospacedDigit()).foregroundStyle(OperationsPalette.muted)
                }
                if let date = event.date {
                    Text(date.formatted(Date.FormatStyle(date: .abbreviated, time: .shortened, timeZone: timeZone)))
                        .font(.caption).foregroundStyle(.secondary)
                }
            }
            Spacer(minLength: 0)
            Circle().fill(unread ? OperationsPalette.brand : Color.clear)
                .frame(width: 7, height: 7)
                .accessibilityLabel("Unread").accessibilityHidden(!unread)
            Image(systemName: "chevron.right").font(.caption.weight(.semibold))
                .foregroundStyle(.secondary).accessibilityHidden(true)
        }
        .padding(.vertical, 4)
        .frame(minHeight: 44)
        .contentShape(Rectangle())
    }
}

private struct MonthPicker: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    let model: Operations
    let calendar: Calendar
    @Binding var selected: Date
    let revision: Int
    let manage: (Departure?, Date) -> Void
    @State private var visibleMonth: Date?
    @State private var cachedMonths: [String: MonthBookings] = [:]
    @State private var indicatorsUnavailable = false
    @State private var retry = 0

    private var bookingColor: Color { OperationsPalette.Accent.booked.ink }
    private var partialColor: Color { OperationsPalette.Accent.attention.ink }
    private var closedColor: Color { OperationsPalette.Accent.closed.ink }

    var body: some View {
        let month = calendar.dateInterval(of: .month, for: visibleMonth ?? selected)
        let monthKey = month.map { serviceDateKey($0.start, in: calendar.timeZone) } ?? ""
        let indicators = cachedMonths[monthKey]
        return List {
            if let month, let days = calendar.range(of: .day, in: .month, for: month.start) {
                let offset = (calendar.component(.weekday, from: month.start) - calendar.firstWeekday + 7) % 7
                let weekdays = calendar.veryShortStandaloneWeekdaySymbols
                VStack(alignment: .leading, spacing: 10) {
                    HStack {
                        DateArrowButton(label: "Previous month", symbol: "chevron.left") { moveMonth(-1, from: month.start) }
                        Text(month.start.formatted(Date.FormatStyle(timeZone: calendar.timeZone).month(.wide).year()))
                            .font(.headline).frame(maxWidth: .infinity)
                        DateArrowButton(label: "Next month", symbol: "chevron.right") { moveMonth(1, from: month.start) }
                    }
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible(minimum: 0), spacing: 0), count: 7), spacing: 4) {
                        ForEach(0..<7) { index in
                            Text(weekdays[(calendar.firstWeekday - 1 + index) % 7])
                                .font(.caption).foregroundStyle(.secondary)
                                .accessibilityHidden(true)
                        }
                        ForEach(0..<offset, id: \.self) { _ in Color.clear.accessibilityHidden(true) }
                        ForEach(days, id: \.self) { day in
                            if let date = calendar.date(byAdding: .day, value: day - 1, to: month.start) {
                                let active = calendar.isDate(date, inSameDayAs: selected)
                                let key = serviceDateKey(date, in: calendar.timeZone)
                                let hasBookings = indicators?.bookedDates.contains(key) == true
                                let closure = indicators?.closures?[key]
                                Button { selected = date; UISelectionFeedbackGenerator().selectionChanged() } label: {
                                    VStack(spacing: 3) {
                                        Text(day, format: .number)
                                            .fontWeight(active ? .semibold : .regular)
                                        HStack(spacing: 4) {
                                            Circle().fill(hasBookings ? bookingColor : Color.clear)
                                                .frame(width: 5, height: 5)
                                            Capsule().fill(closure == "closed" ? closedColor :
                                                           closure == "partial" ? partialColor : .clear)
                                                .frame(width: 9, height: 5)
                                        }.accessibilityHidden(true)
                                    }
                                    .frame(maxWidth: .infinity, minHeight: 44)
                                    .background(active ? OperationsPalette.Accent.booked.surface : Color.clear,
                                                in: RoundedRectangle(cornerRadius: 10))
                                    .overlay(RoundedRectangle(cornerRadius: 10)
                                        .strokeBorder(calendar.isDateInToday(date) ? OperationsPalette.brand : Color.clear))
                                    .contentShape(Rectangle())
                                    .animation(reduceMotion ? nil : .easeInOut(duration: 0.2), value: active)
                                }
                                .buttonStyle(.plain)
                                .accessibilityLabel(date.formatted(Date.FormatStyle(timeZone: calendar.timeZone).weekday(.wide).month(.wide).day()))
                                .accessibilityValue([
                                    hasBookings ? "Has confirmed bookings" : nil,
                                    closure == "closed" ? "Sales closed" : closure == "partial" ? "Some departures closed" : nil,
                                ].compactMap { $0 }.joined(separator: ", "))
                                .accessibilityAddTraits(active ? .isSelected : [])
                                .accessibilityIdentifier("calendar-day-\(key)")
                            }
                        }
                    }
                    if indicatorsUnavailable {
                        Button("Retry calendar indicators") { retry += 1 }.font(.footnote)
                    } else if indicators == nil {
                        ProgressView("Loading calendar indicators…").font(.footnote)
                    } else {
                        VStack(alignment: .leading, spacing: 6) {
                            Label("Confirmed bookings", systemImage: "circle.fill")
                                .symbolRenderingMode(.palette).foregroundStyle(bookingColor)
                            Label("Some departures closed", systemImage: "minus.circle")
                                .symbolRenderingMode(.palette).foregroundStyle(partialColor)
                            Label("Sales closed", systemImage: "minus.circle.fill")
                                .symbolRenderingMode(.palette).foregroundStyle(closedColor)
                        }
                        .font(.caption)
                        .labelStyle(OperationsIconLabelStyle())
                        .frame(maxWidth: .infinity, alignment: .leading)
                        if indicators?.closures == nil {
                            Text("Closure indicators unavailable").font(.caption).foregroundStyle(.secondary)
                        }
                    }
                }
                .padding(.vertical, 6)
                .listRowBackground(OperationsPalette.card)
            }
            DateBoard(model: model, date: selected, revision: revision + retry, manage: { manage($0, selected) }) {
                Text(selected.formatted(Date.FormatStyle(timeZone: calendar.timeZone).weekday(.wide).month(.wide).day()))
                    .font(.headline).accessibilityAddTraits(.isHeader)
            }
        }
        .navigationTitle("Calendar")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button("Today") { selected = Date(); visibleMonth = nil }
                    .accessibilityIdentifier("returnToToday")
            }
        }
        .scrollContentBackground(.hidden)
        .background(OperationsPalette.canvas)
        .task(id: "\(monthKey):\(revision):\(retry):\(model.lastSuccessfulSync?.timeIntervalSince1970 ?? 0)") {
            await loadIndicators(monthKey)
        }
        .refreshable {
            retry += 1
        }
    }

    private func moveMonth(_ offset: Int, from start: Date) {
        guard let month = calendar.date(byAdding: .month, value: offset, to: start) else { return }
        visibleMonth = month
        selected = month
    }

    private func loadIndicators(_ monthKey: String) async {
        guard !monthKey.isEmpty else { return }
        let user = model.session?.userId
        indicatorsUnavailable = false
        do {
            let result = try await model.authenticated(MonthBookings.self, query: [
                .init(name: "view", value: "month"), .init(name: "date", value: monthKey),
            ])
            guard !Task.isCancelled, user == model.session?.userId else { return }
            if cachedMonths.count >= 12, cachedMonths[monthKey] == nil { cachedMonths.removeAll(keepingCapacity: true) }
            cachedMonths[monthKey] = result
        } catch {
            if !Task.isCancelled, user == model.session?.userId { indicatorsUnavailable = true }
        }
    }

    private struct MonthBookings: Decodable {
        let bookedDates: [String]
        let closures: [String: String]?
    }
}

private func serviceDateKey(_ date: Date, in timeZone: TimeZone) -> String {
    let formatter = ISO8601DateFormatter()
    formatter.timeZone = timeZone
    formatter.formatOptions = [.withFullDate]
    return formatter.string(from: date)
}

private struct DateBoard<Header: View>: View {
    let model: Operations
    let date: Date
    let revision: Int
    let manage: (Departure) -> Void
    @ViewBuilder let header: () -> Header
    @State private var board: Board?
    @State private var unavailable = false
    @State private var loading = true

    private var dateKey: String { serviceDateKey(date, in: model.timeZone) }

    var body: some View {
        BoardRows(board: board?.date == dateKey ? board : nil, busy: loading, unavailable: unavailable,
                  model: model, manage: manage, retry: load, header: header)
            .task(id: "\(dateKey):\(revision):\(model.lastSuccessfulSync?.timeIntervalSince1970 ?? 0)") { await load() }
    }

    private func load() async {
        let day = dateKey
        let user = model.session?.userId
        loading = true
        unavailable = false
        do {
            let result = try await model.dayBoard(day)
            guard !Task.isCancelled, user == model.session?.userId, day == dateKey else { return }
            board = result
            loading = false
        } catch {
            guard !Task.isCancelled, user == model.session?.userId, day == dateKey else { return }
            unavailable = true
            loading = false
        }
    }
}

private struct BoardRows<Header: View>: View {
    let board: Board?
    let busy: Bool
    let unavailable: Bool
    let model: Operations
    let manage: (Departure) -> Void
    let retry: () async -> Void
    @ViewBuilder let header: () -> Header

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            header()
            if let board { TodaySummary(board: board) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.vertical, 6)
        .listRowBackground(OperationsPalette.card)
        .listRowSeparator(.hidden)
        if let board {
            if busy { ProgressView("Updating departures…").font(.footnote).listRowBackground(OperationsPalette.card) }
            if unavailable {
                Button("Showing last loaded data. Retry") { Task { await retry() } }
                    .font(.footnote).listRowBackground(OperationsPalette.card)
            }
            if board.departures.isEmpty {
                OperationsEmpty(symbol: "calendar", title: "No departures", message: "There are no scheduled departures for this date.")
            }
            let groups = Dictionary(grouping: board.departures, by: \.title)
            ForEach(groups.keys.sorted(), id: \.self) { title in
                let departures = groups[title, default: []]
                Section {
                    ForEach(departures) { departure in
                        DepartureCard(departure: departure, date: board.date, model: model, manage: manage)
                    }
                } header: {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(title.isEmpty ? "Departures" : title).font(.subheadline.weight(.semibold))
                        Text("\(departures.count) \(departures.count == 1 ? "departure" : "departures")").font(.caption.monospacedDigit())
                    }
                }
            }
        } else if unavailable {
            OperationsEmpty(symbol: "wifi.slash", title: "Departures unavailable", message: "Reconnect and try again.")
            Button("Try again") { Task { await retry() } }.listRowBackground(OperationsPalette.card)
        } else {
            ProgressView("Loading departures…").listRowBackground(OperationsPalette.card)
        }
    }
}

private struct AvailabilityEditor: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.colorScheme) private var colorScheme
    let model: Operations
    let date: Date
    let target: Departure?
    let changed: () -> Void
    @State private var calendar: ClosureCalendar?
    @State private var confirmation: ClosureChange?
    @State private var saving = false
    @State private var message: String?

    private var dateLabel: String {
        date.formatted(Date.FormatStyle(timeZone: model.timeZone).weekday(.wide).day().month(.wide))
    }

    private var closeColor: Color {
        OperationsPalette.Accent.closed.ink
    }

    private var openColor: Color {
        OperationsPalette.Accent.open.ink
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                Text(dateLabel).font(.title2.bold()).accessibilityAddTraits(.isHeader)
                if let message { Text(message).font(.subheadline).foregroundStyle(.secondary) }
                if saving { ProgressView("Updating availability…").font(.subheadline) }
                if let calendar {
                    if !calendar.editable {
                        Text("Past dates cannot be edited.")
                    } else if calendar.schedules.isEmpty {
                        Text("No operating schedules for this date.")
                    } else {
                        let schedules = calendar.schedules.filter { target == nil || $0.id == target?.scheduleId }
                        if schedules.isEmpty { Text("This departure is no longer available to edit.") }
                        ForEach(schedules) { schedule in scheduleCard(schedule) }
                    }
                } else if message != nil {
                    Button("Try again") {
                        message = nil
                        Task { await load() }
                    }
                } else {
                    ProgressView("Loading availability…")
                }
            }
            .frame(maxWidth: 600, alignment: .leading)
            .padding(.horizontal, 18)
            .padding(.vertical, 12)
            .frame(maxWidth: .infinity)
        }
        .background(OperationsPalette.canvas)
        .navigationTitle("Availability")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button("Done") { dismiss() }.disabled(saving)
            }
        }
        .sheet(item: $confirmation) { change in
            confirmationSheet(change)
        }
        .task { await load() }
        .interactiveDismissDisabled(saving)
    }

    private func scheduleCard(_ schedule: ClosureSchedule) -> some View {
        let openSlots = schedule.closed ? 0 : schedule.slots.filter { !$0.closed }.count
        let visibleSlots = schedule.slots.filter { target == nil || $0.time == target?.time }
        let status = schedule.closed ? "Entire day closed" : "\(openSlots) of \(schedule.slots.count) departures open"
        let dayAccent: OperationsPalette.Accent = openSlots == 0 ? .closed : openSlots == schedule.slots.count ? .open : .attention
        let statusColor = colorScheme == .light ? dayAccent.ink :
            openSlots == 0 ? closeColor : openSlots == schedule.slots.count ? openColor : .orange
        return VStack(alignment: .leading, spacing: 10) {
            Text(schedule.title).font(.headline).accessibilityAddTraits(.isHeader)
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 12) {
                    dayStatus(status, color: statusColor).fixedSize()
                    Spacer(minLength: 0)
                    if target == nil || schedule.closed { action(schedule: schedule, slot: nil).fixedSize() }
                }
                VStack(alignment: .leading, spacing: 10) {
                    dayStatus(status, color: statusColor)
                    if target == nil || schedule.closed { action(schedule: schedule, slot: nil) }
                }
            }
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(colorScheme == .light ? dayAccent.surface : OperationsPalette.card, in: RoundedRectangle(cornerRadius: 16))

            Text(target == nil ? "Departures" : "Departure").font(.headline).accessibilityAddTraits(.isHeader)
                .padding(.top, 5)
            if visibleSlots.isEmpty { Text("No departures available to edit.").foregroundStyle(.secondary) }
            ForEach(visibleSlots) { slot in
                departureCard(schedule: schedule, slot: slot)
            }
            if schedule.closed && !visibleSlots.isEmpty {
                Text("Reopen the day before changing individual departures.")
                    .font(.footnote).foregroundStyle(.secondary)
            }
        }
    }

    private func dayStatus(_ status: String, color: Color) -> some View {
        Label {
            Text(status).font(.subheadline.weight(.semibold))
        } icon: {
            Image(systemName: "circle.fill").font(.caption2).foregroundStyle(color).accessibilityHidden(true)
        }
    }

    private func departureCard(schedule: ClosureSchedule, slot: ClosureSlot) -> some View {
        let closed = schedule.closed || slot.closed
        return ViewThatFits(in: .horizontal) {
            HStack(spacing: 12) {
                departureStatus(slot, closed: closed).fixedSize()
                Spacer(minLength: 0)
                if !schedule.closed { action(schedule: schedule, slot: slot).fixedSize() }
            }
            VStack(alignment: .leading, spacing: 8) {
                departureStatus(slot, closed: closed)
                if !schedule.closed { action(schedule: schedule, slot: slot) }
            }
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            colorScheme == .light ? (closed ? OperationsPalette.Accent.closed.surface : OperationsPalette.Accent.open.surface) : OperationsPalette.card,
            in: RoundedRectangle(cornerRadius: 16)
        )
    }

    private func departureStatus(_ slot: ClosureSlot, closed: Bool) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(slot.time).font(.title3.monospacedDigit().bold())
            Text(closed ? "Closed" : "Open")
                .font(.subheadline.weight(.medium))
                .foregroundStyle(closed ? closeColor : openColor)
        }
        .accessibilityElement(children: .combine)
    }

    private func action(schedule: ClosureSchedule, slot: ClosureSlot?) -> some View {
        let closing = !(slot?.closed ?? schedule.closed)
        let label = if slot == nil { closing ? "Close entire day" : "Reopen day" }
                    else { closing ? "Close" : "Reopen" }
        let color = closing ? closeColor : openColor
        return Button {
            let change = ClosureChange(schedule: schedule, slot: slot, closed: closing)
            confirmation = change
        } label: {
            Text(label)
                .font(.subheadline.weight(.semibold))
                .padding(.horizontal, 12)
                .frame(minWidth: slot == nil ? 0 : 72, minHeight: 44)
                .foregroundStyle(color)
                .background(color.opacity(0.08), in: RoundedRectangle(cornerRadius: 10))
                .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(color.opacity(0.65)))
        }
        .buttonStyle(.plain)
        .disabled(saving)
        .accessibilityLabel(slot.map { "\(label) \($0.time)" } ?? label)
    }

    private func confirmationSheet(_ change: ClosureChange) -> some View {
        let verb = change.closed ? "Close" : "Reopen"
        let title = change.slot.map { "\(verb) \($0.time) departure?" } ?? (change.closed ? "Close the entire day?" : "Reopen the day?")
        let actionTitle = change.slot.map { "\(verb) \($0.time)" } ?? (change.closed ? "Close entire day" : "Reopen day")
        return ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                Text(title).font(.title2.bold()).accessibilityAddTraits(.isHeader)
                Text(dateLabel).font(.headline)
                Text(change.schedule.title).font(.subheadline).foregroundStyle(.secondary)
                Text(change.closed
                     ? "New bookings will stop. Existing bookings stay confirmed."
                     : "New bookings can resume when capacity and booking rules allow.")
                    .font(.subheadline)
                Button {
                    confirmation = nil
                    Task { await save(change) }
                } label: {
                    Text(actionTitle).fontWeight(.semibold).frame(maxWidth: .infinity, minHeight: 44)
                }
                .buttonStyle(.borderedProminent)
                .tint(OperationsPalette.brand)
                .accessibilityIdentifier(change.closed ? "availability-confirm-close" : "availability-confirm-reopen")
                Button {
                    confirmation = nil
                } label: {
                    Text("Cancel").frame(maxWidth: .infinity, minHeight: 44)
                }
                .buttonStyle(.bordered)
            }
            .padding(22)
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
    }

    private func load() async {
        do {
            let next = try await model.authenticated(ClosureCalendar.self, query: [
                .init(name: "view", value: "closures"),
                .init(name: "date", value: serviceDateKey(date, in: model.timeZone)),
            ])
            if !Task.isCancelled { calendar = next }
        } catch {
            if !Task.isCancelled { message = "Availability could not be loaded." }
        }
    }

    private func save(_ change: ClosureChange) async {
        guard !saving else { return }
        saving = true
        message = nil
        defer { saving = false }
        var body = [
            "action": "setClosure", "date": serviceDateKey(date, in: model.timeZone),
            "schedule": change.schedule.id, "stamp": change.schedule.stamp,
            "closed": String(change.closed), "confirmed": String(change.closed),
        ]
        body["time"] = change.slot?.time
        do {
            _ = try await model.authenticated([String: Bool].self, body: body)
            message = change.closed ? "Sales closed. Existing bookings remain confirmed." : "Sales reopened."
            changed()
            await load()
        } catch let error as APIError {
            if error.status == 409 { await load() }
            message = error.message
        } catch {
            await load()
            message = "The update could not be confirmed. Check the current availability before trying again."
        }
    }

    private struct ClosureCalendar: Decodable {
        let editable: Bool
        let schedules: [ClosureSchedule]
    }

    private struct ClosureSchedule: Decodable, Identifiable {
        let id, title, stamp: String
        let closed: Bool
        let slots: [ClosureSlot]
    }

    private struct ClosureSlot: Decodable, Identifiable {
        var id: String { time }
        let time: String
        let closed: Bool
    }

    private struct ClosureChange: Identifiable {
        var id: String { schedule.id + ":" + (slot?.time ?? "day") }
        let schedule: ClosureSchedule
        let slot: ClosureSlot?
        let closed: Bool
    }
}

private struct BookingContactSection: View {
    let model: Operations
    let bookingID: String
    let adminPath: String
    let summary: String?
    @State private var details: BookingDetails?
    @State private var unavailable = false
    @State private var request = 0

    var body: some View {
        Section("Current booking details") {
            if let details {
                if let name = details.contact?.name, !name.isEmpty {
                    Text(name).font(.title2.weight(.bold))
                }
                if let summary, !summary.isEmpty { Text(summary).monospacedDigit().foregroundStyle(OperationsPalette.muted) }
                LabeledContent("Reference", value: details.reference)
                LabeledContent("Status", value: details.status.capitalized)
                if let contact = details.contact {
                    if let phone = contact.phone, !phone.isEmpty {
                        if let whatsapp = whatsappURL(phone) {
                            Link(destination: whatsapp) { Label("Message on WhatsApp", systemImage: "message.fill") }
                                .buttonStyle(.borderedProminent)
                                .tint(Color(red: 0.06, green: 0.43, blue: 0.26))
                        }
                        Text(phone).textSelection(.enabled)
                        if let message = phoneURL(phone, scheme: "sms") {
                            Link(destination: message) { Label("Text customer", systemImage: "message") }
                        }
                    }
                    if let email = contact.email, !email.isEmpty {
                        Text(email).textSelection(.enabled)
                        if let url = emailURL(email) {
                            Link(destination: url) { Label("Email customer", systemImage: "envelope") }
                        }
                    }
                } else {
                    Text("Customer contact details are unavailable.").foregroundStyle(.secondary)
                }
            } else if unavailable {
                Text("Could not load booking details. You can also open this booking in Admin.")
                    .foregroundStyle(.secondary)
                Button("Try again") { request += 1 }
            } else {
                ProgressView("Loading booking details…")
            }
            if let url = URL(string: adminPath, relativeTo: model.origin) {
                Link(destination: url) { Label("Open in Admin", systemImage: "arrow.up.right.square") }
            }
        }
        .labelStyle(OperationsIconLabelStyle())
        .task(id: request) {
            unavailable = false
            let user = model.session?.userId
            do {
                let result = try await model.authenticated(
                    BookingDetails.self, query: [.init(name: "booking", value: bookingID)]
                )
                guard !Task.isCancelled, user == model.session?.userId else { return }
                details = result
            } catch {
                guard !Task.isCancelled else { return }
                unavailable = true
            }
        }
    }

    private func phoneURL(_ phone: String, scheme: String) -> URL? {
        let number = phone.filter { !" ().-".contains($0) }
        guard number.range(of: #"^\+?[0-9]{3,20}$"#, options: .regularExpression) != nil else { return nil }
        return URL(string: "\(scheme):\(number)")
    }

    private func whatsappURL(_ phone: String) -> URL? {
        let number = phone.filter { !$0.isWhitespace && !"().-".contains($0) }
        let digits: Substring
        if number.hasPrefix("+") {
            digits = number.dropFirst()
        } else if number.hasPrefix("00") {
            digits = number.dropFirst(2)
        } else {
            return nil
        }
        guard digits.range(of: #"^[1-9][0-9]{6,14}$"#, options: .regularExpression) != nil else { return nil }
        return URL(string: "https://wa.me/\(digits)")
    }

    private func emailURL(_ email: String) -> URL? {
        var components = URLComponents()
        components.scheme = "mailto"
        components.path = email
        return components.url
    }
}

#if DEBUG
private struct OperationsSummaryPreview: View {
    var body: some View {
        let party = DepartureParty(id: "sample", name: "Sample booking", adminPath: "", guests: 3, seats: 2)
        let departure = Departure(id: "sample", time: "09:00", title: "Panorama Tour", scheduleId: nil,
                                  booked: 2, available: 6, capacity: 8, status: "scheduled", salesClosed: false, parties: [party])
        List {
            TodaySummary(board: Board(date: "2030-12-07", timezone: "Europe/Tirane", departures: [departure]))
            SeatCapacityIndicator(booked: departure.booked, capacity: 8)
            DepartureStatus(departure: departure)
        }
        .scrollContentBackground(.hidden)
        .background(OperationsPalette.canvas)
        .tint(OperationsPalette.brand)
    }
}

#Preview("Midnight Lake · Light") {
    OperationsSummaryPreview().preferredColorScheme(.light)
}

#Preview("Midnight Lake · Dark") {
    OperationsSummaryPreview().preferredColorScheme(.dark)
}
#endif

import SwiftUI
import UIKit

struct OperationsView: View {
    @Bindable var model: Operations
    @AppStorage("operations.appearance") private var appearance: OperationsAppearance = .system
    @State private var email = ""
    @State private var password = ""
    @State private var showSettings = false
    @State private var showCalendar = false
    @State private var showAvailability = false
    @State private var availabilityDeparture: Departure?
    @State private var availabilityRevision = 0
    @State private var serviceDate: Date?
    @State private var departureNavigationID = UUID()

    private var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = model.localTimeZone
        calendar.firstWeekday = 2
        return calendar
    }

    var body: some View {
        Group {
            if model.session == nil { signIn }
            else {
                TabView(selection:$model.tab) {
                    NavigationStack {
                        Group {
                            if let serviceDate {
                                DatedDepartures(model: model, date: serviceDate, revision: availabilityRevision, manage: showAvailabilityFor)
                            } else {
                                today
                            }
                        }
                        .navigationTitle(serviceDate?.formatted(Date.FormatStyle(timeZone: model.localTimeZone).month(.abbreviated).day()) ?? "Today")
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
                    Color.clear.tabItem { Label("Calendar", systemImage: "calendar") }.tag(2)
                    NavigationStack { activity.navigationTitle("Activity").toolbar { settings } }
                        .tabItem { Label("Activity",systemImage:"clock.arrow.circlepath") }.tag(1)
                }
                .onChange(of: model.tab) { previous, tab in
                    if tab == 2 {
                        model.tab = previous
                        showCalendar = true
                    }
                }
                .sheet(isPresented: $showCalendar) {
                    NavigationStack {
                        MonthPicker(model: model, calendar: calendar, selected: serviceDate ?? Date()) { date in
                            showDepartures(for: date)
                        }
                        .toolbar {
                            ToolbarItem(placement: .cancellationAction) {
                                Button("Cancel") { showCalendar = false }
                            }
                            ToolbarItem(placement: .confirmationAction) {
                                Button("Today") {
                                    showDepartures(for: nil)
                                }
                                .accessibilityIdentifier("returnToToday")
                            }
                        }
                    }
                }
                .sheet(isPresented: $showAvailability) {
                    NavigationStack {
                        AvailabilityEditor(model: model, date: serviceDate ?? Date(), target: availabilityDeparture) {
                            availabilityRevision += 1
                            Task { await model.sync() }
                        }
                    }
                }
                .sheet(item:$model.selected) { event in
                    NavigationStack { eventDetail(event).navigationTitle(event.title).navigationBarTitleDisplayMode(.inline)
                        .toolbar { Button("Done") { model.selected = nil } } }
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
                            Section("Notifications") {
                                LabeledContent("Booking alerts", value: model.notificationStatus)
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
                                Picker("Tone", selection: Binding(
                                    get: { model.tone }, set: { model.selectTone($0) }
                                )) {
                                    ForEach(OperationsTone.allCases) { option in
                                        Text(option.rawValue).tag(option)
                                    }
                                }
                                .accessibilityIdentifier("notification-tone-picker")
                                Button("Send test notification") { Task { await model.testNotification() } }
                                if let notice = model.toneMessage {
                                    Text(notice).font(.footnote).foregroundStyle(.secondary)
                                }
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
                        .navigationTitle("Settings")
                        .toolbar { Button("Done") { showSettings = false } }
                        .task { await model.refreshNotificationSettings() }
                    }
                }
            }
        }
        .onChange(of: model.session?.userId) { _, _ in serviceDate = nil }
    }

    private func showDepartures(for date: Date?) {
        serviceDate = date
        departureNavigationID = UUID()
        model.tab = 0
        showCalendar = false
    }

    private func showAvailabilityFor(_ departure: Departure?) {
        availabilityDeparture = departure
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
        List {
            if let notice=model.banner { Text(notice).foregroundStyle(.secondary) }
            if let board=model.board {
                TodaySummary(board: board, calendar: calendar)
                    .listRowBackground(Color.clear)
                    .listRowSeparator(.hidden)
                Section("Departures") {
                    if board.departures.isEmpty {
                        Text("No departures today").foregroundStyle(.secondary)
                    }
                    ForEach(board.departures) { departure in
                        DepartureCard(departure: departure, date: board.date, model: model, manage: showAvailabilityFor)
                    }
                }
            } else if model.syncing { ProgressView() }
            else { Text("Departures unavailable") }
        }
        .scrollContentBackground(.hidden)
        .background(OperationsPalette.canvas)
        .refreshable { await model.sync() }
    }

    private var activity: some View {
        List {
            if let notice=model.banner { Text(notice).foregroundStyle(.secondary) }
            if model.events.isEmpty && model.syncing { ProgressView() }
            if model.events.isEmpty && !model.syncing { Text("No booking changes yet") }
            ForEach(model.events) { event in
                Button {
                    Task { await model.openEvent(event.id) }
                } label: {
                    ActivityCard(event: event, timeZone: model.localTimeZone)
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("booking-event-\(event.kind)")
                .listRowSeparator(.hidden)
                .listRowBackground(Color.clear)
            }
        }
        .scrollContentBackground(.hidden)
        .background(OperationsPalette.canvas)
        .environment(\.timeZone,model.localTimeZone).refreshable { await model.sync() }
    }

    private func eventDetail(_ event: BookingEvent) -> some View {
        List {
            BookingContactSection(model: model, bookingID: event.booking_id, adminPath: event.adminPath,
                                  summary: (event.changes.after ?? event.changes.before ?? event.changes.items?.first)?.description)
            if let date=event.date { Text(date.formatted(Date.FormatStyle(date: .abbreviated, time: .shortened, timeZone: model.localTimeZone))) }
            if let before=event.changes.before { Section("Before") { Text(before.description) } }
            if let after=event.changes.after { Section("After") { Text(after.description) } }
            if let items=event.changes.items {
                Section("Departure and seats") {
                    ForEach(Array(items.enumerated()),id:\.offset) { _, item in Text(item.description) }
                }
            }
            if event.changes.contactUpdated == true { Text("Customer contact details updated.") }
        }.environment(\.timeZone,model.localTimeZone)
    }

    private var settings: some ToolbarContent {
        ToolbarItem(placement:.topBarTrailing) {
            Button("Settings",systemImage:"gearshape") { showSettings = true }
        }
    }
}

private enum OperationsPalette {
    static let brand = Color(red: 0.77, green: 0.15, blue: 0.20)
    static let canvas = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 0.08, green: 0.09, blue: 0.11, alpha: 1)
            : UIColor(red: 1, green: 248.0 / 255, blue: 236.0 / 255, alpha: 1)
    })
    static let card = Color(uiColor: .secondarySystemGroupedBackground)

    static let ink = Color(hex: 0x19243A)

    enum Accent {
        case booked, open, attention, closed

        var surface: Color {
            switch self {
            case .booked: Color(hex: 0xDAEAFF)
            case .open: Color(hex: 0xD6F5E6)
            case .attention: Color(hex: 0xFFE69A)
            case .closed: Color(hex: 0xFFE0E2)
            }
        }

        var ink: Color {
            switch self {
            case .booked: Color(hex: 0x224EAE)
            case .open: Color(hex: 0x116249)
            case .attention: Color(hex: 0x704700)
            case .closed: Color(hex: 0xA8283F)
            }
        }
    }
}

private extension Color {
    init(hex: UInt32) {
        self.init(
            red: Double((hex >> 16) & 0xff) / 255,
            green: Double((hex >> 8) & 0xff) / 255,
            blue: Double(hex & 0xff) / 255
        )
    }
}

private struct TodaySummary: View {
    @Environment(\.colorScheme) private var colorScheme
    let board: Board
    let calendar: Calendar

    var body: some View {
        let now = calendar.dateComponents([.hour, .minute], from: Date())
        let time = String(format: "%02d:%02d", now.hour ?? 0, now.minute ?? 0)
        let next = board.departures.first { $0.time > time }
        VStack(alignment: .leading, spacing: 14) {
            Text("\(board.date) · Shkodër local time")
                .font(.subheadline).foregroundStyle(.secondary)
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 12) { metrics }
                VStack(spacing: 12) { metrics }
            }
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Label("Next departure", systemImage: colorScheme == .light ? "sun.max.fill" : "clock")
                    .font(.subheadline.weight(.medium))
                Spacer()
                Text(next?.time ?? "None today").font(.subheadline.monospacedDigit().weight(.semibold))
            }
            .padding(12)
            .foregroundStyle(colorScheme == .light ? OperationsPalette.Accent.attention.ink : .primary)
            .background(
                colorScheme == .light ? OperationsPalette.Accent.attention.surface : OperationsPalette.brand.opacity(0.10),
                in: RoundedRectangle(cornerRadius: 12)
            )
        }
        .padding(.vertical, 5)
    }

    @ViewBuilder private var metrics: some View {
        metric("Booked", value: board.departures.reduce(0) { $0 + $1.booked },
               icon: "person.2.fill", accent: .booked, darkTint: .blue)
        metric("Available", value: board.departures.compactMap(\.available).reduce(0, +),
               icon: "ticket.fill", accent: .open, darkTint: .green)
    }

    private func metric(_ label: String, value: Int, icon: String, accent: OperationsPalette.Accent, darkTint: Color) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            if colorScheme == .light {
                Image(systemName: icon).font(.subheadline.weight(.semibold)).accessibilityHidden(true)
            }
            Text(value, format: .number).font(.title.monospacedDigit().weight(.bold))
            Text(label).font(.subheadline.weight(.medium))
                .foregroundStyle(colorScheme == .light ? accent.ink : .secondary)
        }
        .foregroundStyle(colorScheme == .light ? accent.ink : .primary)
        .fixedSize(horizontal: true, vertical: false)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .background(colorScheme == .light ? accent.surface : darkTint.opacity(0.10),
                    in: RoundedRectangle(cornerRadius: 14))
        .accessibilityElement(children: .combine)
    }
}

private struct DepartureCard: View {
    @Environment(\.colorScheme) private var colorScheme
    let departure: Departure
    let date: String
    let model: Operations
    let manage: (Departure) -> Void

    var body: some View {
        NavigationLink {
            DepartureDetails(model: model, departure: departure, date: date, manage: manage)
        } label: {
            VStack(alignment: .leading, spacing: 8) {
                Text(departure.time).font(.title2.monospacedDigit().weight(.bold))
                    .foregroundStyle(.primary)
                Text(departure.title).font(.subheadline.weight(.medium))
                if let available = departure.available {
                    Text("\(departure.booked) booked · \(available) available").font(.subheadline)
                        .foregroundStyle(.secondary)
                    if departure.booked + available > 0 {
                        ProgressView(value: Double(departure.booked), total: Double(departure.booked + available))
                            .tint(available > 0 ? (colorScheme == .light ? OperationsPalette.Accent.booked.ink : .blue) : OperationsPalette.brand)
                            .accessibilityHidden(true)
                    }
                } else {
                    Label("Closed · \(departure.booked) booked", systemImage: "lock.fill")
                        .font(.subheadline).foregroundStyle(.secondary)
                }
            }
            .padding(.vertical, 6)
        }
        .accessibilityIdentifier(departure.booked > 0 ? "departure-with-bookings" : "departure")
        .listRowBackground(OperationsPalette.card)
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
            Section {
                Text(departure.title).font(.headline)
                LabeledContent("Date", value: date)
                LabeledContent("Booked seats", value: departure.booked.formatted())
                if let scheduleId = departure.scheduleId, !scheduleId.isEmpty {
                    Button {
                        manage(departure)
                    } label: {
                        Label("Manage departure sales", systemImage: "calendar.badge.minus")
                    }
                }
            }
            Section("Bookings") {
                if let parties = parties ?? departure.parties {
                    if parties.isEmpty { Text("No confirmed bookings").foregroundStyle(.secondary) }
                    ForEach(parties) { party in
                        NavigationLink {
                            List {
                                BookingContactSection(model: model, bookingID: party.id, adminPath: party.adminPath,
                                                      summary: "\(date) · \(departure.time) · \(party.guests) guests")
                            }.navigationTitle("Booking")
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
        }
        .navigationTitle(departure.time)
        .scrollContentBackground(.hidden)
        .background(OperationsPalette.canvas)
        .task { if departure.parties == nil { await load() } }
        .refreshable { await load() }
    }

    private func load() async {
        do {
            let board = try await model.authenticated(Board.self, query: [
                .init(name: "view", value: "day"), .init(name: "date", value: date),
            ])
            guard !Task.isCancelled else { return }
            parties = board.departures.first(where: { $0.id == departure.id })?.parties ?? []
            unavailable = false
        } catch {
            if !Task.isCancelled { unavailable = true }
        }
    }
}

private struct ActivityCard: View {
    @Environment(\.colorScheme) private var colorScheme
    let event: BookingEvent
    let timeZone: TimeZone

    private var accent: OperationsPalette.Accent {
        switch event.kind {
        case "confirmed": .open
        case "modified": .attention
        case "cancelled": .closed
        default: .booked
        }
    }

    private var tone: Color {
        switch event.kind {
        case "confirmed": .green
        case "modified": .orange
        case "cancelled": OperationsPalette.brand
        default: .blue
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
            if let oldTime = before.time, let newTime = after.time,
               oldTime != newTime || before.date != after.date {
                let old = String(oldTime.prefix(5)), new = String(newTime.prefix(5))
                if before.date != after.date, let oldDate = before.date, let newDate = after.date {
                    return "\(oldDate) \(old) → \(newDate) \(new)"
                }
                return "\(old) → \(new)"
            }
            if let oldSeats = before.seats, let newSeats = after.seats, oldSeats != newSeats {
                return "\(oldSeats) → \(newSeats) seats"
            }
            return after.description
        }
        if event.changes.contactUpdated == true { return "Contact details updated" }
        return event.changes.items?.first?.description
    }

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: icon)
                .font(.title3.weight(.semibold))
                .foregroundStyle(colorScheme == .light ? accent.ink : .primary)
                .frame(width: 40, height: 40)
                .background(colorScheme == .light ? Color.white.opacity(0.55) : tone.opacity(0.18), in: RoundedRectangle(cornerRadius: 11))
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 5) {
                Text(event.title).font(.headline)
                    .foregroundStyle(colorScheme == .light ? OperationsPalette.ink : .primary)
                if let summary, !summary.isEmpty {
                    Text(summary).font(.subheadline).foregroundStyle(.secondary)
                }
                if let date = event.date {
                    Text(date.formatted(Date.FormatStyle(date: .abbreviated, time: .shortened, timeZone: timeZone)))
                        .font(.caption).foregroundStyle(.secondary)
                }
            }
            Spacer(minLength: 0)
            Image(systemName: "chevron.right").font(.caption).foregroundStyle(.secondary)
        }
        .padding(12)
        .background(colorScheme == .light ? accent.surface : OperationsPalette.card, in: RoundedRectangle(cornerRadius: 14))
    }
}

private struct MonthPicker: View {
    @Environment(\.colorScheme) private var colorScheme

    private var bookingColor: Color { colorScheme == .light ? OperationsPalette.Accent.booked.ink : .blue }
    private var partialColor: Color { colorScheme == .light ? OperationsPalette.Accent.attention.ink : .orange }
    private var closedColor: Color { colorScheme == .light ? OperationsPalette.Accent.closed.ink : OperationsPalette.brand }
    let model: Operations
    let calendar: Calendar
    let selected: Date
    let select: (Date) -> Void
    @State private var bookedDates: Set<String>?
    @State private var closures: [String: String]?
    @State private var indicatorsUnavailable = false

    var body: some View {
        let month = calendar.dateInterval(of: .month, for: Date())
        ScrollView {
            if let month, let days = calendar.range(of: .day, in: .month, for: month.start) {
                let offset = (calendar.component(.weekday, from: month.start) - calendar.firstWeekday + 7) % 7
                let weekdays = calendar.veryShortStandaloneWeekdaySymbols
                LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 7), spacing: 8) {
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
                            let hasBookings = bookedDates?.contains(key) == true
                            let closure = closures?[key]
                            Button { select(date) } label: {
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
                                .background(active ? (colorScheme == .light ? OperationsPalette.Accent.booked.surface : Color.accentColor.opacity(0.15)) : Color.clear,
                                            in: RoundedRectangle(cornerRadius: 10))
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel(date.formatted(Date.FormatStyle(timeZone: calendar.timeZone).weekday(.wide).month(.wide).day()))
                            .accessibilityValue([
                                hasBookings ? "Has confirmed bookings" : nil,
                                closure == "closed" ? "Sales closed" : closure == "partial" ? "Some departures closed" : nil,
                            ].compactMap { $0 }.joined(separator: ", "))
                            .accessibilityAddTraits(active ? .isSelected : [])
                        }
                    }
                }
                .padding()
                .navigationTitle(month.start.formatted(Date.FormatStyle(timeZone: calendar.timeZone).month(.wide).year()))
                if indicatorsUnavailable {
                    Text("Booking indicators unavailable").font(.caption).foregroundStyle(.secondary)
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
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal)
                    if bookedDates != nil && closures == nil {
                        Text("Closure indicators unavailable").font(.caption).foregroundStyle(.secondary)
                    }
                }
            }
        }
        .task(id: month?.start) {
            guard let month else { return }
            indicatorsUnavailable = false
            bookedDates = nil
            closures = nil
            do {
                let result = try await model.authenticated(
                    MonthBookings.self,
                    query: [.init(name: "view", value: "month"),
                            .init(name: "date", value: serviceDateKey(month.start, in: calendar.timeZone))]
                )
                if !Task.isCancelled {
                    bookedDates = Set(result.bookedDates)
                    closures = result.closures
                }
            } catch {
                if !Task.isCancelled { indicatorsUnavailable = true }
            }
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

private struct DatedDepartures: View {
    let model: Operations
    let date: Date
    let revision: Int
    let manage: (Departure) -> Void
    @State private var board: Board?
    @State private var unavailable = false

    var body: some View {
        List {
            if let board {
                if board.departures.isEmpty { Text("No departures for this date") }
                ForEach(board.departures) { departure in
                    DepartureCard(departure: departure, date: board.date, model: model, manage: manage)
                }
            } else if unavailable {
                Text("Bookings for this date are unavailable.")
                Button("Try again") { Task { await load() } }
            } else {
                ProgressView("Loading departures…")
            }
        }
        .scrollContentBackground(.hidden)
        .background(OperationsPalette.canvas)
        .task(id: revision) { await load() }
        .refreshable { await load() }
    }

    private func load() async {
        unavailable = false
        let user = model.session?.userId
        let dateKey = serviceDateKey(date, in: model.localTimeZone)
        do {
            let result = try await model.authenticated(
                Board.self, query: [.init(name: "view", value: "day"), .init(name: "date", value: dateKey)]
            )
            guard !Task.isCancelled, user == model.session?.userId else { return }
            board = result
        } catch {
            guard !Task.isCancelled, user == model.session?.userId else { return }
            unavailable = true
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
        date.formatted(Date.FormatStyle(timeZone: model.localTimeZone).weekday(.wide).day().month(.wide))
    }

    private var closeColor: Color {
        colorScheme == .dark ? Color(red: 1, green: 0.48, blue: 0.54) : OperationsPalette.Accent.closed.ink
    }

    private var openColor: Color {
        colorScheme == .dark ? Color(red: 0.52, green: 0.86, blue: 0.66) : OperationsPalette.Accent.open.ink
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
            if closing { confirmation = change }
            else { Task { await save(change) } }
        } label: {
            Text(label)
                .font(.subheadline.weight(.semibold))
                .padding(.horizontal, 12)
                .frame(minHeight: 44)
                .foregroundStyle(color)
                .background(color.opacity(0.08), in: RoundedRectangle(cornerRadius: 10))
                .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(color.opacity(0.65)))
        }
        .buttonStyle(.plain)
        .disabled(saving)
        .accessibilityLabel(slot.map { "\(label) \($0.time)" } ?? label)
    }

    private func confirmationSheet(_ change: ClosureChange) -> some View {
        let title = change.slot.map { "Close \($0.time) departure?" } ?? "Close the entire day?"
        let actionTitle = change.slot.map { "Close \($0.time)" } ?? "Close entire day"
        return ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                Text(title).font(.title2.bold()).accessibilityAddTraits(.isHeader)
                Text(dateLabel).font(.headline)
                Text(change.schedule.title).font(.subheadline).foregroundStyle(.secondary)
                Text("New bookings will stop. Existing bookings stay confirmed.")
                    .font(.subheadline)
                Button {
                    confirmation = nil
                    Task { await save(change) }
                } label: {
                    Text(actionTitle).fontWeight(.semibold).frame(maxWidth: .infinity, minHeight: 44)
                }
                .buttonStyle(.borderedProminent)
                .tint(OperationsPalette.brand)
                .accessibilityIdentifier("availability-confirm-close")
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
                .init(name: "date", value: serviceDateKey(date, in: model.localTimeZone)),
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
            "action": "setClosure", "date": serviceDateKey(date, in: model.localTimeZone),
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
                if let summary, !summary.isEmpty { Text(summary).foregroundStyle(.secondary) }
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
                Link("Open in Admin", destination: url)
            }
        }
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

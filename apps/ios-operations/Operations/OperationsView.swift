import SwiftUI

struct OperationsView: View {
    @Bindable var model: Operations
    @State private var email = ""
    @State private var password = ""
    @State private var showSettings = false
    @State private var showCalendar = false
    @State private var showAvailability = false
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
                                DatedDepartures(model: model, date: serviceDate, revision: availabilityRevision)
                            } else {
                                today
                            }
                        }
                        .navigationTitle(serviceDate?.formatted(Date.FormatStyle(timeZone: model.localTimeZone).month(.abbreviated).day()) ?? "Today")
                        .toolbar {
                            settings
                            ToolbarItem(placement: .topBarLeading) {
                                Button("Availability", systemImage: "calendar.badge.minus") {
                                    showAvailability = true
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
                        AvailabilityEditor(model: model, date: serviceDate ?? Date()) {
                            availabilityRevision += 1
                            Task { await model.sync() }
                        }
                        .toolbar {
                            ToolbarItem(placement: .confirmationAction) {
                                Button("Done") { showAvailability = false }
                            }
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
                            if let notice=model.pushMessage { Text(notice) }
                            Button("Enable notifications") { Task { await model.enableAlerts() } }
                            Button("Sign out",role:.destructive) {
                                Task { await model.signOut(); showSettings = false }
                            }
                        }.navigationTitle("Settings").toolbar { Button("Done") { showSettings = false } }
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
                Section("\(board.date) · Shkodër local time") {
                    if board.departures.isEmpty { Text("No departures today") }
                    ForEach(board.departures) { departure in
                        VStack(alignment:.leading,spacing:6) {
                            Text(departure.time).font(.title2.monospacedDigit().weight(.semibold))
                            Text(departure.title)
                            if let available = departure.available {
                                Text("\(departure.booked) booked · \(available) available").foregroundStyle(.secondary)
                            }
                        }.padding(.vertical,4)
                    }
                }
            } else if model.syncing { ProgressView() }
            else { Text("Departures unavailable") }
        }.refreshable { await model.sync() }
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
                    VStack(alignment:.leading,spacing:5) {
                        Text(event.title).font(.headline)
                        if let date=event.date { Text(date.formatted(Date.FormatStyle(date: .abbreviated, time: .shortened, timeZone: model.localTimeZone))).foregroundStyle(.secondary) }
                    }.foregroundStyle(.primary)
                }
            }
        }.environment(\.timeZone,model.localTimeZone).refreshable { await model.sync() }
    }

    private func eventDetail(_ event: BookingEvent) -> some View {
        List {
            if let date=event.date { Text(date.formatted(Date.FormatStyle(date: .abbreviated, time: .shortened, timeZone: model.localTimeZone))) }
            if let before=event.changes.before { Section("Before") { Text(before.description) } }
            if let after=event.changes.after { Section("After") { Text(after.description) } }
            if let items=event.changes.items {
                Section("Departure and seats") {
                    ForEach(Array(items.enumerated()),id:\.offset) { _, item in Text(item.description) }
                }
            }
            if event.changes.contactUpdated == true { Text("Customer contact details updated.") }
            BookingContactSection(model: model, bookingID: event.booking_id)
            if let url=URL(string:event.adminPath,relativeTo:model.origin) {
                Link("Open in Admin", destination:url)
            }
        }.environment(\.timeZone,model.localTimeZone)
    }

    private var settings: some ToolbarContent {
        ToolbarItem(placement:.topBarTrailing) {
            Button("Settings",systemImage:"gearshape") { showSettings = true }
        }
    }
}

private struct MonthPicker: View {
    let model: Operations
    let calendar: Calendar
    let selected: Date
    let select: (Date) -> Void
    @State private var bookedDates: Set<String>?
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
                            let hasBookings = bookedDates?.contains(serviceDateKey(date, in: calendar.timeZone)) == true
                            Button { select(date) } label: {
                                VStack(spacing: 3) {
                                    Text(day, format: .number)
                                        .fontWeight(active ? .semibold : .regular)
                                    Circle()
                                        .fill(hasBookings ? Color.accentColor : Color.clear)
                                        .frame(width: 5, height: 5)
                                        .accessibilityHidden(true)
                                }
                                .frame(maxWidth: .infinity, minHeight: 44)
                                .background(active ? Color.accentColor.opacity(0.15) : Color.clear,
                                            in: RoundedRectangle(cornerRadius: 10))
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel(date.formatted(Date.FormatStyle(timeZone: calendar.timeZone).weekday(.wide).month(.wide).day()))
                            .accessibilityValue(hasBookings ? "Has confirmed bookings" : "")
                            .accessibilityAddTraits(active ? .isSelected : [])
                        }
                    }
                }
                .padding()
                .navigationTitle(month.start.formatted(Date.FormatStyle(timeZone: calendar.timeZone).month(.wide).year()))
                if indicatorsUnavailable {
                    Text("Booking indicators unavailable").font(.caption).foregroundStyle(.secondary)
                } else if bookedDates?.isEmpty == false {
                    Label("Confirmed bookings", systemImage: "circle.fill")
                        .font(.caption).foregroundStyle(Color.accentColor)
                }
            }
        }
        .task(id: month?.start) {
            guard let month else { return }
            indicatorsUnavailable = false
            bookedDates = nil
            do {
                let result = try await model.authenticated(
                    MonthBookings.self,
                    query: [.init(name: "view", value: "month"),
                            .init(name: "date", value: serviceDateKey(month.start, in: calendar.timeZone))]
                )
                if !Task.isCancelled { bookedDates = Set(result.bookedDates) }
            } catch {
                if !Task.isCancelled { indicatorsUnavailable = true }
            }
        }
    }

    private struct MonthBookings: Decodable {
        let bookedDates: [String]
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
    @State private var board: Board?
    @State private var unavailable = false

    var body: some View {
        List {
            if let board {
                if board.departures.isEmpty { Text("No departures for this date") }
                ForEach(board.departures) { departure in
                    Section {
                        if let available = departure.available {
                            Text("\(departure.booked) booked · \(available) available")
                                .foregroundStyle(.secondary)
                        } else {
                            Text("\(departure.booked) booked").foregroundStyle(.secondary)
                        }
                        if let parties = departure.parties, !parties.isEmpty {
                            ForEach(parties) { party in
                                NavigationLink {
                                    List {
                                        BookingContactSection(model: model, bookingID: party.id)
                                        if let url = URL(string: party.adminPath, relativeTo: model.origin) {
                                            Link("Open in Admin", destination: url)
                                        }
                                    }.navigationTitle("Booking")
                                } label: {
                                    VStack(alignment: .leading, spacing: 4) {
                                        Text(party.name)
                                        Text("\(party.guests) guests · \(party.seats) seats")
                                            .font(.subheadline).foregroundStyle(.secondary)
                                    }
                                }
                            }
                        } else {
                            Text("No confirmed bookings").foregroundStyle(.secondary)
                        }
                    } header: {
                        Text("\(departure.time) · \(departure.title)")
                    }
                }
            } else if unavailable {
                Text("Bookings for this date are unavailable.")
                Button("Try again") { Task { await load() } }
            } else {
                ProgressView("Loading departures…")
            }
        }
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
    let model: Operations
    let date: Date
    let changed: () -> Void
    @State private var calendar: ClosureCalendar?
    @State private var confirmation: ClosureChange?
    @State private var saving = false
    @State private var message: String?

    var body: some View {
        List {
            if let message { Text(message).foregroundStyle(.secondary) }
            if let calendar {
                if !calendar.editable {
                    Text("Past dates cannot be edited.")
                } else if calendar.schedules.isEmpty {
                    Text("No operating schedules for this date.")
                }
                ForEach(calendar.schedules) { schedule in
                    Section(schedule.title) {
                        LabeledContent("Day", value: schedule.closed ? "Closed" : "Open")
                        action(schedule: schedule, slot: nil)
                        if !schedule.closed {
                            ForEach(schedule.slots) { slot in
                                HStack {
                                    LabeledContent(slot.time, value: slot.closed ? "Closed" : "Open")
                                    action(schedule: schedule, slot: slot)
                                        .buttonStyle(.borderless)
                                }
                            }
                        }
                    }
                }
            } else if message != nil {
                Button("Try again") { Task { await load() } }
            } else {
                ProgressView("Loading availability…")
            }
        }
        .navigationTitle("Availability")
        .safeAreaInset(edge: .top) {
            Text(date.formatted(Date.FormatStyle(timeZone: model.localTimeZone).weekday(.wide).day().month(.wide)))
                .font(.subheadline).foregroundStyle(.secondary)
                .frame(maxWidth: .infinity)
                .padding(.bottom, 8)
                .background(.regularMaterial)
        }
        .alert("Close sales?", isPresented: Binding(
            get: { confirmation != nil },
            set: { if !$0 { confirmation = nil } }
        ), presenting: confirmation) { change in
            Button("Close sales", role: .destructive) { Task { await save(change) } }
            Button("Cancel", role: .cancel) {}
        } message: { change in
            Text("Stop new bookings for \(change.slot?.time ?? "the entire day") on \(change.schedule.title). Existing bookings stay confirmed.")
        }
        .task { await load() }
        .interactiveDismissDisabled(saving)
    }

    private func action(schedule: ClosureSchedule, slot: ClosureSlot?) -> some View {
        let closing = !(slot?.closed ?? schedule.closed)
        let label = if slot == nil { closing ? "Close day" : "Reopen day" }
                    else { closing ? "Close" : "Reopen" }
        return Button(label, role: closing ? .destructive : nil) {
            let change = ClosureChange(schedule: schedule, slot: slot, closed: closing)
            if closing { confirmation = change }
            else { Task { await save(change) } }
        }
        .disabled(saving)
        .accessibilityLabel(slot.map { "\(label) \($0.time)" } ?? label)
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

    private struct ClosureChange {
        let schedule: ClosureSchedule
        let slot: ClosureSlot?
        let closed: Bool
    }
}

private struct BookingContactSection: View {
    let model: Operations
    let bookingID: String
    @State private var details: BookingDetails?
    @State private var unavailable = false
    @State private var request = 0

    var body: some View {
        Section("Current booking details") {
            if let details {
                LabeledContent("Reference", value: details.reference)
                LabeledContent("Status", value: details.status.capitalized)
                if let contact = details.contact {
                    if let name = contact.name, !name.isEmpty {
                        LabeledContent("Booked by", value: name)
                    }
                    if let phone = contact.phone, !phone.isEmpty {
                        Text(phone).textSelection(.enabled)
                        if let whatsapp = whatsappURL(phone) {
                            Link(destination: whatsapp) { Label("Message on WhatsApp", systemImage: "message.fill") }
                        }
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

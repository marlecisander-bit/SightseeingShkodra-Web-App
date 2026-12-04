import SwiftUI

struct OperationsView: View {
    @Bindable var model: Operations
    @State private var email = ""
    @State private var password = ""
    @State private var showSettings = false

    var body: some View {
        Group {
            if model.session == nil { signIn }
            else {
                TabView(selection:$model.tab) {
                    NavigationStack { today.navigationTitle("Today").toolbar { settings } }
                        .tabItem { Label("Today",systemImage:"calendar") }.tag(0)
                    NavigationStack { activity.navigationTitle("Activity").toolbar { settings } }
                        .tabItem { Label("Activity",systemImage:"clock.arrow.circlepath") }.tag(1)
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
                            Text("\(departure.booked) booked · \(departure.available) available").foregroundStyle(.secondary)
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
                        if let call = phoneURL(phone, scheme: "tel"),
                           let message = phoneURL(phone, scheme: "sms") {
                            Link(destination: call) { Label("Call customer", systemImage: "phone") }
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

    private func emailURL(_ email: String) -> URL? {
        var components = URLComponents()
        components.scheme = "mailto"
        components.path = email
        return components.url
    }
}

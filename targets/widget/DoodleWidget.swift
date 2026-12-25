import AppIntents
import SwiftUI
import WidgetKit

struct Entry: TimelineEntry {
    let date = Date()
    let reply: Reply
    let image: UIImage?

    init(_ store: Store) {
        reply = store.saved
        image = reply.state == "drawing" ? store.file.flatMap { UIImage(contentsOfFile: $0.path) } : nil
    }
}

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Entry { Entry(Store()) }

    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) { completion(Entry(Store())) }

    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        Task {
            let store = Store()
            await store.refresh()
            // 48 checks a day, inside Apple's usual 40 to 70. iOS decides the exact moment.
            completion(Timeline(entries: [Entry(store)], policy: .after(Date().addingTimeInterval(30 * 60))))
        }
    }
}

/// iOS reloads the timeline after this runs, and that reload is free of the daily limit.
struct RefreshIntent: AppIntent {
    static let title: LocalizedStringResource = "Refresh drawing"
    static let isDiscoverable = false
    func perform() async throws -> some IntentResult { .result() }
}

struct DoodleView: View {
    let entry: Entry
    private let ink = Color(red: 0.13, green: 0.13, blue: 0.23)

    var body: some View {
        ZStack(alignment: .bottom) {
            if let image = entry.image {
                Image(uiImage: image).resizable().scaledToFit()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .accessibilityLabel("Drawing from your partner")
            } else {
                Text(entry.reply.state == "unpaired" ? "Pair to start" : "No drawing yet")
                    .font(.headline)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            HStack {
                if entry.image != nil, let sent = entry.reply.sent_at.map(Date.init(timeIntervalSince1970:)) {
                    Text(sent.formatted(date: Calendar.current.isDateInToday(sent) ? .omitted : .abbreviated, time: .shortened))
                        .font(.caption2)
                }
                Spacer()
                Button(intent: RefreshIntent()) {
                    Image(systemName: "arrow.clockwise").font(.caption).padding(10).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Refresh")
            }
            .padding(.leading, 12)
        }
        .foregroundStyle(ink)
        .containerBackground(Color(red: 1, green: 0.99, blue: 0.97), for: .widget)
        .widgetURL(URL(string: "doodlepair://"))
    }
}

@main
struct DoodleWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "DoodleWidget", provider: Provider()) { DoodleView(entry: $0) }
            .configurationDisplayName("Doodle Pair")
            .description("Your partner's latest drawing.")
            .supportedFamilies([.systemSmall, .systemLarge])
            .contentMarginsDisabled()
    }
}

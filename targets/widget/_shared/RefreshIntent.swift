import AppIntents
import WidgetKit

/// The widget's Refresh button. Shortcuts also offers it, so an automation can run it when a doodle's notification arrives.
struct RefreshIntent: AppIntent {
    static let title: LocalizedStringResource = "Refresh drawing"

    func perform() async throws -> some IntentResult {
        WidgetCenter.shared.reloadAllTimelines() // the button does this by itself, Shortcuts does not
        return .result()
    }
}

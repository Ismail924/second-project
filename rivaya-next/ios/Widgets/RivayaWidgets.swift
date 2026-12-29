import SwiftUI
import WidgetKit
import ImageIO
import UIKit

// All numbers are read from the existing App Group snapshot: no sample values.
private enum WidgetStyle {
    static let cyan = Color(red: 0.22, green: 0.80, blue: 1.00)
    static let violet = Color(red: 0.60, green: 0.43, blue: 1.00)
    static let muted = Color(red: 0.77, green: 0.75, blue: 0.87)
    static let soft = Color(red: 0.48, green: 0.45, blue: 0.68)
    static let green = Color(red: 0.22, green: 0.89, blue: 0.59)
    static let base = LinearGradient(
        colors: [Color(red: 0.20, green: 0.15, blue: 0.46),
                 Color(red: 0.11, green: 0.09, blue: 0.30),
                 Color(red: 0.07, green: 0.12, blue: 0.28)],
        startPoint: .topLeading, endPoint: .bottomTrailing
    )
    static let progress = LinearGradient(
        colors: [cyan, Color(red: 0.30, green: 0.52, blue: 1.00), violet],
        startPoint: .leading, endPoint: .trailing
    )
}

private struct TodayEntry: TimelineEntry {
    let date: Date
    let stored: Snapshot?
    var snapshot: Snapshot? { stored?.forDay(date) }
    var phase: CompanionDay.Phase {
        let data = snapshot
        return CompanionDay.phase(at: date, total: data?.total ?? 0, completed: data?.completed ?? 0)
    }

    func local(_ ru: String, _ en: String) -> String {
        switch stored?.language {
        case "ru": return ru
        case "en": return en
        default: return tr(ru, en)
        }
    }
}
private struct TodayProvider: TimelineProvider {
    func placeholder(in context: Context) -> TodayEntry {
        TodayEntry(date: .now, stored: nil)
    }
    func getSnapshot(in context: Context, completion: @escaping (TodayEntry) -> Void) {
        completion(TodayEntry(date: .now, stored: Snapshot.read()))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<TodayEntry>) -> Void) {
        let stored = Snapshot.read()
        let entries = CompanionDay.transitions(from: .now).map { TodayEntry(date: $0, stored: stored) }
        completion(Timeline(entries: entries, policy: .atEnd))
    }
}

private func tr(_ russian: String, _ english: String) -> String {
    Locale.preferredLanguages.first?.hasPrefix("ru") == true ? russian : english
}
private func remainingText(_ count: Int) -> String {
    if count == 0 { return tr("Всё выполнено", "All done today") }
    if Locale.preferredLanguages.first?.hasPrefix("ru") != true {
        return "\(count) " + (count == 1 ? "habit left" : "habits left")
    }
    let word: String
    if count % 10 == 1 && count % 100 != 11 { word = "привычка" }
    else if (2...4).contains(count % 10) && !(12...14).contains(count % 100) { word = "привычки" }
    else { word = "привычек" }
    return "\(count) \(word) " + (count == 1 ? "осталась" : "осталось")
}

private struct AmbientBackground: View {
    var body: some View {
        GeometryReader { proxy in
            ZStack(alignment: .topLeading) {
                Circle()
                    .fill(WidgetStyle.violet.opacity(0.27))
                    .frame(width: proxy.size.width * 0.9)
                    .blur(radius: 38)
                    .offset(x: -proxy.size.width * 0.3, y: -proxy.size.height * 0.5)
                Circle()
                    .fill(WidgetStyle.cyan.opacity(0.12))
                    .frame(width: proxy.size.width * 0.75)
                    .blur(radius: 42)
                    .offset(x: proxy.size.width * 0.55, y: proxy.size.height * 0.55)
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

@ViewBuilder
private func widgetSurface<Content: View>(@ViewBuilder content: () -> Content) -> some View {
    if #available(iOSApplicationExtension 17.0, *) {
        ZStack { AmbientBackground(); content() }
            .containerBackground(for: .widget) { WidgetStyle.base }
    } else {
        ZStack { WidgetStyle.base; AmbientBackground(); content() }
    }
}

private struct StreakBadge: View {
    let count: Int
    var body: some View {
        Text("🔥 \(max(0, count))")
            .font(.system(size: 12, weight: .semibold, design: .rounded))
            .foregroundStyle(.white)
            .lineLimit(1)
            .padding(.horizontal, 9)
            .padding(.vertical, 5)
            .background(Color.white.opacity(0.09), in: Capsule())
            .overlay(Capsule().strokeBorder(WidgetStyle.violet.opacity(0.24), lineWidth: 1))
            .accessibilityLabel(tr("Серия \(count) дней", "Streak \(count) days"))
    }
}

private struct Ring: View {
    let percent: Int
    var body: some View {
        ZStack {
            Circle()
                .stroke(Color.white.opacity(0.13), lineWidth: 10)
            Circle()
                .trim(from: 0, to: CGFloat(min(100, max(0, percent))) / 100)
                .stroke(AngularGradient(colors: [WidgetStyle.cyan, WidgetStyle.violet, WidgetStyle.cyan],
                                        center: .center),
                        style: StrokeStyle(lineWidth: 10, lineCap: .round))
                .rotationEffect(.degrees(-90))
                .shadow(color: WidgetStyle.cyan.opacity(0.25), radius: 5)
            Text("\(percent)%")
                .font(.system(size: 26, weight: .bold, design: .rounded))
                .monospacedDigit()
                .foregroundStyle(.white)
                .minimumScaleFactor(0.7)
                .lineLimit(1)
        }
        .frame(width: 91, height: 91)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(tr("Прогресс \(percent) процентов", "Progress \(percent) percent"))
    }
}

private struct CompactProgressWidget: View {
    let entry: TodayEntry
    var body: some View {
        widgetSurface {
            VStack(alignment: .leading, spacing: 3) {
                HStack(alignment: .center, spacing: 3) {
                    Text("RIVAYA")
                        .font(.system(size: 15, weight: .heavy, design: .rounded))
                        .tracking(0.4)
                        .lineLimit(1)
                        .minimumScaleFactor(0.78)
                        .foregroundStyle(.white)
                    Spacer(minLength: 2)
                    if let data = entry.snapshot {
                        StreakBadge(count: data.streak)
                    }
                }
                Spacer(minLength: 0)
                if let data = entry.snapshot {
                    HStack(spacing: 0) {
                        Spacer(minLength: 0)
                        Ring(percent: data.safePercent)
                        Spacer(minLength: 0)
                    }
                    Spacer(minLength: 0)
                    Text(data.total == 0
                         ? tr("Добавь привычку", "Add a habit")
                         : remainingText(data.remaining))
                        .font(.system(size: 12, weight: .medium))
                        .foregroundStyle(WidgetStyle.muted)
                        .lineLimit(2)
                        .minimumScaleFactor(0.8)
                        .frame(maxWidth: .infinity, alignment: .center)
                } else {
                    Spacer(minLength: 0)
                    Image(systemName: "arrow.clockwise.circle")
                        .font(.system(size: 25, weight: .medium))
                        .foregroundStyle(WidgetStyle.cyan)
                        .frame(maxWidth: .infinity)
                    Text(tr("Открой RIVAYA", "Open RIVAYA"))
                        .font(.system(size: 12, weight: .medium))
                        .foregroundStyle(WidgetStyle.muted)
                        .frame(maxWidth: .infinity)
                    Spacer(minLength: 0)
                }
            }
            .padding(1)
            .widgetURL(URL(string: "rivaya://today"))
        }
    }
}

private struct StatusCircle: View {
    let done: Bool
    let compact: Bool
    var body: some View {
        ZStack {
            if done {
                Circle().fill(WidgetStyle.green)
                Image(systemName: "checkmark")
                    .font(.system(size: compact ? 10 : 12, weight: .heavy))
                    .foregroundStyle(Color(red: 0.02, green: 0.18, blue: 0.13))
            } else {
                Circle().strokeBorder(Color(red: 0.73, green: 0.68, blue: 1.00),
                                      lineWidth: 1.7)
            }
        }
        .frame(width: compact ? 19 : 24, height: compact ? 19 : 24)
        .accessibilityLabel(done ? tr("Выполнено", "Completed")
                                 : tr("Не выполнено", "Not complete"))
    }
}

private struct HabitRow: View {
    let habit: Habit
    let compact: Bool
    var body: some View {
        HStack(spacing: compact ? 8 : 10) {
            ZStack {
                RoundedRectangle(cornerRadius: compact ? 7 : 10)
                    .fill(WidgetStyle.violet.opacity(compact ? 0.12 : 0.20))
                Text(habit.emoji.isEmpty ? "✦" : habit.emoji)
                    .font(.system(size: compact ? 14 : 18))
            }
            .frame(width: compact ? 23 : 35, height: compact ? 23 : 35)
            Text(habit.name)
                .font(.system(size: compact ? 12 : 14, weight: habit.done ? .regular : .semibold))
                .foregroundStyle(habit.done ? WidgetStyle.muted : .white)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                .strikethrough(habit.done, color: WidgetStyle.muted)
            Spacer(minLength: 2)
            if habit.numeric && !habit.done {
                Text("\(habit.value.formatted(.number.precision(.fractionLength(0...1))))/\(habit.target.formatted(.number.precision(.fractionLength(0...1))))")
                    .font(.system(size: compact ? 10 : 11, weight: .medium, design: .rounded))
                    .foregroundStyle(WidgetStyle.muted)
                    .lineLimit(1)
            }
            StatusCircle(done: habit.done, compact: compact)
        }
        .frame(height: compact ? 27 : 45)
        .accessibilityElement(children: .combine)
    }
}

private struct ProgressBar: View {
    let percent: Int
    var body: some View {
        GeometryReader { geo in
            Capsule()
                .fill(Color.white.opacity(0.13))
                .overlay(alignment: .leading) {
                    if percent > 0 {
                        Capsule()
                            .fill(WidgetStyle.progress)
                            .frame(width: geo.size.width * CGFloat(min(100, max(0, percent))) / 100)
                    }
                }
        }
        .frame(height: 5)
        .accessibilityHidden(true)
    }
}

private struct TodayListWidget: View {
    let entry: TodayEntry
    @Environment(\.widgetFamily) private var family
    private var compact: Bool { family == .systemMedium }
    var body: some View {
        widgetSurface {
            VStack(alignment: .leading, spacing: compact ? 5 : 11) {
                HStack(alignment: .center, spacing: 4) {
                    Text(tr("Сегодня", "Today"))
                        .font(.system(size: compact ? 20 : 26, weight: .bold, design: .rounded))
                        .foregroundStyle(.white)
                        .lineLimit(1)
                    Spacer(minLength: 2)
                    if let data = entry.snapshot {
                        Text("\(data.completed)/\(data.total)")
                            .font(.system(size: compact ? 12 : 14, weight: .semibold, design: .rounded))
                            .monospacedDigit()
                            .foregroundStyle(WidgetStyle.muted)
                        StreakBadge(count: data.streak)
                    }
                }
                if let data = entry.snapshot {
                    if data.habits.isEmpty {
                        Spacer(minLength: 0)
                        Text(tr("Добавь первую привычку в RIVAYA",
                                "Add your first habit in RIVAYA"))
                            .font(.system(size: 13))
                            .foregroundStyle(WidgetStyle.muted)
                        Spacer(minLength: 0)
                    } else {
                        let displayLimit = compact ? 3 : 6
                        let display = Array(data.orderedHabits.prefix(displayLimit))
                        VStack(spacing: 0) {
                            ForEach(Array(display.enumerated()), id: \.element.id) { index, item in
                                HabitRow(habit: item, compact: compact)
                                if index != display.count - 1 {
                                    Rectangle().fill(Color.white.opacity(0.08))
                                        .frame(height: 0.5)
                                }
                            }
                        }
                        Spacer(minLength: 0)
                        HStack(spacing: 9) {
                            Text(compact ? "\(data.safePercent)%" :
                                 tr("Выполнено", "Completed"))
                                .font(.system(size: compact ? 10 : 12, weight: .medium))
                                .foregroundStyle(WidgetStyle.muted)
                                .fixedSize()
                            ProgressBar(percent: data.safePercent)
                            if !compact {
                                Text("\(data.safePercent)%")
                                    .font(.system(size: 12, weight: .semibold, design: .rounded))
                                    .monospacedDigit()
                                    .foregroundStyle(.white)
                            }
                        }
                        .frame(height: compact ? 9 : 15)
                    }
                } else {
                    Spacer(minLength: 0)
                    Text(tr("Открой RIVAYA, чтобы обновить привычки",
                            "Open RIVAYA to update your habits"))
                        .font(.system(size: 13, weight: .medium))
                        .foregroundStyle(WidgetStyle.muted)
                    Spacer(minLength: 0)
                }
            }
            .padding(.horizontal, compact ? 1 : 2)
            .padding(.vertical, 1)
            .widgetURL(URL(string: "rivaya://today"))
        }
    }
}

struct RivayaProgressWidget: Widget {
    let kind = "RivayaProgressWidget"
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: TodayProvider()) {
            CompactProgressWidget(entry: $0)
        }
        .configurationDisplayName("RIVAYA · Прогресс")
        .description("Круг прогресса, сколько осталось и серия")
        .supportedFamilies([.systemSmall])
    }
}

struct RivayaTodayWidget: Widget {
    let kind = "RivayaTodayWidget"
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: TodayProvider()) {
            TodayListWidget(entry: $0)
        }
        .configurationDisplayName("RIVAYA · Сегодня")
        .description("Привычки на сегодня в компактном или большом виджете")
        .supportedFamilies([.systemMedium, .systemLarge])
    }
}

// Decode at widget resolution instead of loading the app's full-size illustrations.
private enum CompanionArtwork {
    static func image(for entry: TodayEntry) -> UIImage? {
        let id = entry.stored?.companionID ?? 0
        let name = id == 0 ? "iskra-\(entry.phase.rawValue)" : "hero\(id)"
        let fileType = id == 0 ? "jpg" : "webp"
        let folder = id == 0 ? "Art" : "iskra"
        guard let url = Bundle.main.url(forResource: name, withExtension: fileType)
                ?? Bundle.main.url(forResource: name, withExtension: fileType, subdirectory: folder),
              let imageSource = CGImageSourceCreateWithURL(url as CFURL, nil)
        else { return nil }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 960
        ]
        guard let bitmap = CGImageSourceCreateThumbnailAtIndex(imageSource, 0, options as CFDictionary)
        else { return nil }
        return UIImage(cgImage: bitmap)
    }
}

private struct CompanionScene: View {
    let entry: TodayEntry
    let small: Bool
    private let ink = Color(red: 0.02, green: 0.03, blue: 0.13)

    private var light: Color {
        switch entry.phase {
        case .morning: return Color.orange.opacity(0.12)
        case .day: return .clear
        case .night: return Color.indigo.opacity(0.22)
        }
    }

    var body: some View {
        GeometryReader { geo in
            ZStack {
                WidgetStyle.base
                if let picture = CompanionArtwork.image(for: entry) {
                    Image(uiImage: picture)
                        .resizable()
                        .scaledToFill()
                        .frame(width: geo.size.width, height: geo.size.height, alignment: .trailing)
                        .clipped()
                } else {
                    Image(systemName: "pawprint.fill")
                        .font(.system(size: 50))
                        .foregroundStyle(WidgetStyle.cyan.opacity(0.6))
                        .frame(maxWidth: .infinity, alignment: .trailing)
                        .padding(.trailing, 24)
                }
                // The six other companions use their regular home portraits.
                // Ambient light follows local time even with those portraits.
                if (entry.stored?.companionID ?? 0) != 0 { light }
                if small {
                    LinearGradient(colors: [.clear, ink.opacity(0.16), ink.opacity(0.96)],
                                   startPoint: .center, endPoint: .bottom)
                } else {
                    LinearGradient(stops: [
                        .init(color: ink.opacity(0.94), location: 0),
                        .init(color: ink.opacity(0.75), location: 0.32),
                        .init(color: .clear, location: 0.70)
                    ], startPoint: .leading, endPoint: .trailing)
                }
            }
        }
        .accessibilityHidden(true)
    }
}

private struct CompanionCard: View {
    let entry: TodayEntry
    @Environment(\.widgetFamily) private var family
    private var small: Bool { family == .systemSmall }
    private let mint = Color(red: 0.36, green: 0.97, blue: 0.83)
    private var completedAll: Bool {
        guard let snapshot = entry.snapshot else { return false }
        return snapshot.total > 0 && snapshot.completed == snapshot.total
    }
    private var symbol: String {
        if completedAll { return "star.fill" }
        switch entry.phase {
        case .morning: return "sunrise.fill"
        case .day: return "sun.max.fill"
        case .night: return "moon.stars.fill"
        }
    }
    private var title: String {
        let ru = ["Искра", "Север", "Луна", "Бамбу", "Феникс", "Снежок", "Ори"]
        let en = ["Iskra", "Sever", "Luna", "Bambu", "Phoenix", "Snowball", "Ori"]
        let id = entry.stored?.companionID ?? 0
        return entry.local(ru[id], en[id])
    }
    private var statusText: String {
        guard let summary = entry.snapshot else { return entry.local("Открой RIVAYA", "Open RIVAYA") }
        guard summary.total > 0 else { return entry.local("Нет на сегодня", "None today") }
        return entry.local("\(summary.completed) из \(summary.total)", "\(summary.completed) of \(summary.total)")
    }

    @ViewBuilder
    private func meter(_ summary: Snapshot) -> some View {
        if summary.total <= 5 {
            HStack(spacing: 6) {
                ForEach(0..<summary.total, id: \.self) { i in
                    if i < summary.completed {
                        Circle()
                            .fill(mint)
                            .overlay(Image(systemName: "checkmark")
                                .font(.system(size: 10, weight: .heavy))
                                .foregroundStyle(Color(red: 0.02, green: 0.12, blue: 0.18)))
                            .frame(width: 19, height: 19)
                    } else {
                        Circle().strokeBorder(.white.opacity(0.72), lineWidth: 1.6)
                            .frame(width: 19, height: 19)
                    }
                }
            }
        } else {
            ProgressBar(percent: summary.safePercent)
                .frame(maxWidth: 135)
        }
    }

    @ViewBuilder
    private var caption: some View {
        HStack(spacing: 5) {
            Image(systemName: symbol)
                .font(.system(size: small ? 12 : 14, weight: .semibold))
                .foregroundStyle(completedAll ? mint : Color(red: 1, green: 0.83, blue: 0.43))
            Text(small ? title : entry.local("Привычки", "Habits"))
                .font(.system(size: small ? 12 : 15, weight: .semibold, design: .rounded))
                .lineLimit(1)
                .minimumScaleFactor(0.8)
        }
    }

    private var copy: some View {
        GeometryReader { geo in
            VStack(alignment: .leading, spacing: small ? 4 : 9) {
                if small {
                    caption
                        .padding(.horizontal, 8)
                        .padding(.vertical, 5)
                        .background(Color.black.opacity(0.47), in: Capsule())
                    Spacer(minLength: 0)
                } else {
                    caption
                }
                let hasPlan = (entry.snapshot?.total ?? 0) > 0
                Text(statusText)
                    .font(.system(size: hasPlan ? (small ? 24 : 36) : (small ? 15 : 21),
                                  weight: .bold, design: .rounded))
                    .monospacedDigit()
                    .lineLimit(hasPlan || small ? 1 : 2)
                    .minimumScaleFactor(0.65)
                    .shadow(color: .black.opacity(0.4), radius: 3)
                if !small, let summary = entry.snapshot, summary.total > 0 {
                    meter(summary)
                }
            }
            .foregroundStyle(.white)
            .padding(small ? 14 : 18)
            .frame(width: small ? geo.size.width : geo.size.width * 0.55,
                   height: geo.size.height, alignment: .leading)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(title + ". " + entry.local("Привычки", "Habits") + ". " + statusText)
            .privacySensitive()
        }
        .widgetURL(URL(string: "rivaya://today"))
    }

    var body: some View {
        if #available(iOSApplicationExtension 17.0, *) {
            copy.containerBackground(for: .widget) { CompanionScene(entry: entry, small: small) }
        } else {
            copy.background { CompanionScene(entry: entry, small: small) }
        }
    }
}

struct RivayaCompanionWidget: Widget {
    let kind = "RivayaCompanionWidget"
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: TodayProvider()) {
            CompanionCard(entry: $0)
        }
        .configurationDisplayName(tr("RIVAYA · Спутник", "RIVAYA · Companion"))
        .description(tr("Твой спутник и привычки от утра до вечера.",
                        "Your companion and daily habits from morning to night."))
        .supportedFamilies([.systemSmall, .systemMedium])
        .contentMarginsDisabled()
        .containerBackgroundRemovable(false)
    }
}

@main struct RivayaWidgetsBundle: WidgetBundle {
    var body: some Widget {
        RivayaProgressWidget()
        RivayaTodayWidget()
        RivayaCompanionWidget()
    }
}

import Foundation

// Kept independent of SwiftUI so the timezone and old-snapshot behavior can be
// tested on the build host, including on days shorter or longer than 24 hours.
enum CompanionDay {
    enum Phase: String {
        case morning, day, night
    }

    static var localCalendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = .current
        return calendar
    }

    static func dateKey(_ date: Date, calendar: Calendar = localCalendar) -> String {
        let c = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }

    static func phase(at date: Date, total: Int, completed: Int,
                      calendar: Calendar = localCalendar) -> Phase {
        let hour = calendar.component(.hour, from: date)
        if hour < 6 || hour >= 21 || (hour >= 18 && total > 0 && completed == total) {
            return .night
        }
        if hour < 11 && completed == 0 { return .morning }
        return .day
    }

    // Always include an actual entry at the next local midnight. Never leave
    // yesterday's completion on display while waiting for a timeline refresh.
    static func transitions(from now: Date, calendar: Calendar = localCalendar) -> [Date] {
        let nextDay = calendar.dateInterval(of: .day, for: now)?.end
            ?? calendar.startOfDay(for: now.addingTimeInterval(36 * 3600))
        var dates = [now]
        for hour in [6, 11, 18, 21] {
            if let time = calendar.date(bySettingHour: hour, minute: 0, second: 0, of: now),
               time > now, time < nextDay {
                dates.append(time)
            }
        }
        dates.append(nextDay)
        return dates
    }
}

struct Habit: Decodable, Identifiable {
    let id: String
    let name: String
    let emoji: String
    let done: Bool
    let numeric: Bool
    let value: Double
    let target: Double
    let unit: String
}

struct Snapshot: Decodable {
    let schema: Int
    let date: String
    let total: Int
    let completed: Int
    let percent: Int
    let streak: Int
    let habits: [Habit]
    let updatedAt: String
    // Optional so an existing v1 snapshot still works immediately after upgrade.
    let companion: Int?
    let language: String?

    static func decode(_ data: Data) -> Snapshot? {
        guard data.count <= 40_000,
              let value = try? JSONDecoder().decode(Snapshot.self, from: data),
              value.schema == 1, value.total >= 0, value.completed >= 0,
              value.completed <= value.total, value.habits.count <= 30
        else { return nil }
        return value
    }

    static func read() -> Snapshot? {
        guard let data = UserDefaults(suiteName: "group.app.rivaya.smart01")?
            .data(forKey: "rivaya.widget.snapshot.v1") else { return nil }
        return decode(data)
    }

    func forDay(_ day: Date, calendar: Calendar = CompanionDay.localCalendar) -> Snapshot? {
        return date == CompanionDay.dateKey(day, calendar: calendar) ? self : nil
    }

    var companionID: Int {
        guard let companion, (0...6).contains(companion) else { return 0 }
        return companion
    }
    var safePercent: Int { min(100, max(0, percent)) }
    var remaining: Int { max(0, total - completed) }
    var orderedHabits: [Habit] {
        habits.filter { !$0.done } + habits.filter { $0.done }
    }
}

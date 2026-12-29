// Executed by widget-snapshot-check.cjs with the extension's real CompanionDay model.
let old = Snapshot.decode(Data(base64Encoded: samples[0])!)!
let newSnapshot = Snapshot.decode(Data(base64Encoded: samples[1])!)!
precondition(old.companionID == 0 && old.language == nil)
precondition(newSnapshot.companionID == 5 && newSnapshot.language == "en")
precondition(old.total == newSnapshot.total && old.completed == newSnapshot.completed)
precondition(old.remaining == 1 && old.safePercent == 81)
precondition(Snapshot.decode(Data(repeating: 0, count: 40_001)) == nil)
precondition(Snapshot.decode(Data("{}".utf8)) == nil)
let fixed = ISO8601DateFormatter()
var calendar = Calendar(identifier: .gregorian)
calendar.timeZone = TimeZone(identifier: "Europe/Moscow")!
let start = fixed.date(from: "2026-12-29T21:00:00Z")!
let local = CompanionDay.transitions(from: start, calendar: calendar)
precondition(local.map { calendar.component(.hour, from: $0) } == [0, 6, 11, 18, 21, 0])
precondition(CompanionDay.dateKey(local[0], calendar: calendar) == "2026-12-30")
precondition(CompanionDay.dateKey(local[5], calendar: calendar) == "2026-12-31")
precondition(CompanionDay.transitions(from: local[4], calendar: calendar) == [local[4], local[5]])
precondition(CompanionDay.phase(at: local[1], total: 3, completed: 0, calendar: calendar) == .morning)
precondition(CompanionDay.phase(at: local[1], total: 3, completed: 1, calendar: calendar) == .day)
precondition(CompanionDay.phase(at: local[3], total: 3, completed: 2, calendar: calendar) == .day)
precondition(CompanionDay.phase(at: local[3], total: 3, completed: 3, calendar: calendar) == .night)
precondition(CompanionDay.phase(at: local[3], total: 0, completed: 0, calendar: calendar) == .day)
precondition(CompanionDay.phase(at: local[4], total: 3, completed: 0, calendar: calendar) == .night)
let sampleDay = fixed.date(from: old.date + "T12:00:00Z")!
precondition(old.forDay(sampleDay, calendar: calendar) != nil)
precondition(old.forDay(sampleDay.addingTimeInterval(86400), calendar: calendar) == nil)
calendar.timeZone = TimeZone(identifier: "America/New_York")!
for (instant, expectedHours) in [("2026-03-08T05:00:00Z", 23), ("2026-11-01T04:00:00Z", 25)] {
    let midnight = fixed.date(from: instant)!
    let dates = CompanionDay.transitions(from: midnight, calendar: calendar)
    precondition(dates.last!.timeIntervalSince(midnight) == Double(expectedHours * 3600))
    precondition(dates.map { calendar.component(.hour, from: $0) } == [0, 6, 11, 18, 21, 0])
}
print("PASS WidgetKit model, migration, local phases, next midnight and daylight saving time")

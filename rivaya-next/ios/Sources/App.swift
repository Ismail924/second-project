import UIKit
import WebKit
import HealthKit
import PhotosUI

/// Native strings follow the device language: Russian on Russian devices, English elsewhere.
func rvL(_ ru: String, _ en: String) -> String {
    (Locale.preferredLanguages.first ?? "en").hasPrefix("ru") ? ru : en
}
import UniformTypeIdentifiers
import UserNotifications
import StoreKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        let window = UIWindow(frame: UIScreen.main.bounds)
        window.rootViewController = RivayaController()
        window.makeKeyAndVisible()
        self.window = window
        window.overrideUserInterfaceStyle = .dark
        if let url = options?[.url] as? URL {
            _ = (window.rootViewController as? RivayaController)?.openInvitation(url)
        }
        return true
    }
    func application(_ application: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        if (window?.rootViewController as? RivayaController)?.openInvitation(url) == true { return true }
        guard url.scheme == "rivaya", url.host == "today" else { return false }
        (window?.rootViewController as? RivayaController)?.showTodayFromWidget()
        return true
    }
}

final class RivayaController: UIViewController, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate, PHPickerViewControllerDelegate, UIDocumentPickerDelegate, UNUserNotificationCenterDelegate {
    private var web: WKWebView!
    private var widgetNavigationPending = false
    // Keep an incoming single-use invitation in memory only, until the bundled page is ready.
    private var pendingInvitation: String?
    private var invitePageReady = false
    func openInvitation(_ url: URL) -> Bool {
        let raw = url.absoluteString
        // These links never mutate state without confirmation in the bundled page.
        if raw.hasPrefix("rivaya://walk/") {
            guard raw.utf8.count <= 1200, raw.utf8.count > 145,
                  raw.dropFirst(14).utf8.allSatisfy({ (48...57).contains($0) || (65...90).contains($0) || (97...122).contains($0) || [45,46,95].contains($0) }) else { return false }
            pendingInvitation = raw
            deliverPendingInvitation()
            return true
        }
        let prefix = "rivaya://join/"
        guard raw.utf8.count == prefix.utf8.count + 64, raw.lowercased().hasPrefix(prefix) else { return false }
        let code = raw.dropFirst(prefix.count)
        guard code.utf8.count == 64, code.utf8.allSatisfy({ (48...57).contains($0) || (65...70).contains($0) || (97...102).contains($0) }) else { return false }
        pendingInvitation = prefix + code.lowercased()
        deliverPendingInvitation()
        return true
    }
    private func deliverPendingInvitation() {
        guard invitePageReady, let link = pendingInvitation, let page = web, !page.isLoading,
              let source = page.url, source.isFileURL,
              let local = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "assets"),
              source.standardizedFileURL.path == local.standardizedFileURL.path else { return }
        pendingInvitation = nil
        callback(link.hasPrefix("rivaya://walk/") ? "rivayaOnWalk" : "rivayaOnInvite", link)
    }
    func showTodayFromWidget() {
        widgetNavigationPending = true
        if web != nil { navigateToWidget() }
    }
    private func navigateToWidget() {
        guard web != nil, widgetNavigationPending, !web.isLoading else { return }
        widgetNavigationPending = false
        web.evaluateJavaScript("currentView='today';render();window.rivayaPublishWidget?.()", completionHandler:nil)
    }
    private let health = HKHealthStore()
    private var stepQuery: HKQuery?
    private var stepAuthorizationInFlight = false
    private let reminders = ReminderService()
    private let appleSignIn = AppleSignIn()
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0.03, green: 0.04, blue: 0.08, alpha: 1)
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.userContentController.add(self, name: "rivaya")
        UNUserNotificationCenter.current().delegate = self
        reminders.report = { [weak self] text in self?.callback("rivayaOnNotificationStatus", text) }
        // Expose only implemented operations. Never pretend unavailable features succeeded.
        let bridge = """
        window.RIVAYA_IOS = true;
        window.VektorNative = {
          friendsVault: text => window.webkit.messageHandlers.rivaya.postMessage({action:'friendsVault',text}),
          shareText: text => window.webkit.messageHandlers.rivaya.postMessage({action:'shareText',text}),
          publishWidgetSnapshot: text => window.webkit.messageHandlers.rivaya.postMessage({action:'publishWidgetSnapshot',text}),
          backendRequest: text => window.webkit.messageHandlers.rivaya.postMessage({action:'backendRequest',text}),
          secureSession: text => window.webkit.messageHandlers.rivaya.postMessage({action:'secureSession',text}),
          signInWithApple: text => window.webkit.messageHandlers.rivaya.postMessage({action:'signInWithApple',text}),
          clearNativeData: () => window.webkit.messageHandlers.rivaya.postMessage({action:'clearNativeData'}),
          pickAvatar: () => window.webkit.messageHandlers.rivaya.postMessage({action:'pickAvatar'}),
          exportBackupFile: text => window.webkit.messageHandlers.rivaya.postMessage({action:'exportBackupFile',text}),
          importBackupFile: () => window.webkit.messageHandlers.rivaya.postMessage({action:'importBackupFile'}),
          requestNotificationPermission: () => window.webkit.messageHandlers.rivaya.postMessage({action:'requestNotificationPermission'}),
          configureItemReminders: text => window.webkit.messageHandlers.rivaya.postMessage({action:'configureItemReminders',text}),
          testNotification: () => window.webkit.messageHandlers.rivaya.postMessage({action:'testNotification'}),
          showPrivacy: () => window.webkit.messageHandlers.rivaya.postMessage({action:'showPrivacy'}),
          refreshSteps: (requestID,journeyStart) => window.webkit.messageHandlers.rivaya.postMessage({action:'refreshSteps',requestID,journeyStart}),
          requestStepAccess: (requestID,journeyStart) => window.webkit.messageHandlers.rivaya.postMessage({action:'requestStepAccess',requestID,journeyStart}),
          openHealthSettings: () => window.webkit.messageHandlers.rivaya.postMessage({action:'openHealthSettings'}),
          openExternal: url => window.webkit.messageHandlers.rivaya.postMessage({action:'openExternal',url}),
          haptic: style => window.webkit.messageHandlers.rivaya.postMessage({action:'haptic',style:String(style||'light')}),
          shareImage: data => window.webkit.messageHandlers.rivaya.postMessage({action:'shareImage',data}),
          shareVideo: data => window.webkit.messageHandlers.rivaya.postMessage({action:'shareVideo',data}),
          requestReview: () => window.webkit.messageHandlers.rivaya.postMessage({action:'requestReview'})
        };
        """
        configuration.userContentController.addUserScript(WKUserScript(source: bridge, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        #if DEBUG
        let diagnostics = """
        window.addEventListener('error', e => window.webkit.messageHandlers.rivaya.postMessage({action:'debug',text:'JS error: '+e.message+' at '+e.lineno}));
        document.addEventListener('click', e => {
          const b=e.target.closest('button');
          if(b?.id==='finishOnboardingBtn') {
            window.webkit.messageHandlers.rivaya.postMessage({action:'debug',text:'Onboarding click received'});
            setTimeout(()=>window.webkit.messageHandlers.rivaya.postMessage({action:'debug',text:'Onboarding open after click: '+document.getElementById('onboardingModal').classList.contains('open')}),0);
          }
        },true);
        """
        configuration.userContentController.addUserScript(WKUserScript(source: diagnostics, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        #endif
        web = WKWebView(frame: .zero, configuration: configuration)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isOpaque = false
        web.backgroundColor = view.backgroundColor
        web.scrollView.backgroundColor = view.backgroundColor
        // Stop at the last content block instead of exposing empty WebView space.
        web.scrollView.bounces = false
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            web.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: view.trailingAnchor)
        ])
        guard let page = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "assets") else { return }
        web.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent())
        NotificationCenter.default.addObserver(self, selector: #selector(becameActive), name: UIApplication.didBecomeActiveNotification, object: nil)
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard webView === web else { return }
        web.evaluateJavaScript("window.rivayaHealthForeground?.()", completionHandler: nil)
        webView.evaluateJavaScript("window.rivayaPublishWidget?.()", completionHandler: nil)
        navigateToWidget()
        invitePageReady = true
        deliverPendingInvitation()
    }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.isFileURL == true,
              let body = message.body as? [String: Any], let action = body["action"] as? String else { return }
        switch action {
        case "friendsVault":
            guard let text = body["text"] as? String,
                  let local = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "assets"),
                  message.frameInfo.request.url?.standardizedFileURL.path == local.standardizedFileURL.path else { return }
            callback("rivayaOnFriendsVault", FriendsVault.request(text))
        case "publishWidgetSnapshot":
            if let text = body["text"] as? String { RivayaWidgetBridge.publish(text) }
        case "shareText":
            if let text=body["text"] as? String, text.count<=4000, presentedViewController == nil {
                let controller=UIActivityViewController(activityItems:[text],applicationActivities:nil)
                controller.popoverPresentationController?.sourceView=view
                controller.popoverPresentationController?.sourceRect=CGRect(x:view.bounds.midX,y:view.bounds.midY,width:1,height:1)
                present(controller,animated:true)
            }
        case "backendRequest":
            if let text = body["text"] as? String { BackendTransport.request(text) { [weak self] result in self?.callback("rivayaOnBackendResponse",result) } }
        case "secureSession":
            if let text = body["text"] as? String { callback("rivayaOnSecureSession", SessionVault.request(text)) }
        case "signInWithApple":
            if let text = body["text"] as? String {
                appleSignIn.start(text, window: view.window) { [weak self] result in
                    self?.callback("rivayaOnAppleSignIn", result)
                }
            }
        case "debug":
            #if DEBUG
            if let text = body["text"] as? String { NSLog("RIVAYA diagnostic: %@", text) }
            #endif
        case "clearNativeData":
            try? FileManager.default.removeItem(at: FileManager.default.temporaryDirectory.appendingPathComponent("rivaya-backup.json"))
            UNUserNotificationCenter.current().removeAllDeliveredNotifications()
            reminders.configure("[]")
        case "pickAvatar":
            guard presentedViewController == nil else { return }
            var config = PHPickerConfiguration(); config.filter = .images; config.selectionLimit = 1
            let picker = PHPickerViewController(configuration: config); picker.delegate = self
            present(picker, animated: true)
        case "exportBackupFile": if let text = body["text"] as? String { exportBackup(text) }
        case "importBackupFile":
            guard presentedViewController == nil else { return }
            let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.json, .plainText], asCopy: true)
            picker.delegate = self; present(picker, animated: true)
        case "requestNotificationPermission": reminders.requestPermission()
        case "configureItemReminders": if let text = body["text"] as? String { reminders.configure(text) }
        case "testNotification": reminders.test()
        case "showPrivacy": showPrivacy()
        case "refreshSteps", "requestStepAccess":
            guard let requestID = body["requestID"] as? String, !requestID.isEmpty, requestID.utf8.count <= 80 else { return }
            refreshSteps(requestID: requestID, allowPrompt: action == "requestStepAccess", journeyStart: body["journeyStart"] as? String)
        case "openHealthSettings":
            showHealthHelp()
        case "openExternal": if let text = body["url"] as? String { openExternal(text) }
        case "haptic":
            switch (body["style"] as? String) ?? "light" {
            case "success": UINotificationFeedbackGenerator().notificationOccurred(.success)
            case "soft": UIImpactFeedbackGenerator(style: .soft).impactOccurred()
            default: UIImpactFeedbackGenerator(style: .light).impactOccurred()
            }
        case "shareImage":
            // A generated 1080x1920 story card (data:image/jpeg;base64,...). Size-capped and decoded locally.
            if let text = body["data"] as? String, text.count <= 15_000_000, presentedViewController == nil,
               text.hasPrefix("data:image/jpeg;base64,") || text.hasPrefix("data:image/png;base64,"),
               let comma = text.firstIndex(of: ","),
               let data = Data(base64Encoded: String(text[text.index(after: comma)...])),
               let image = UIImage(data: data) {
                let controller = UIActivityViewController(activityItems: [image], applicationActivities: nil)
                controller.popoverPresentationController?.sourceView = view
                controller.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
                present(controller, animated: true)
            }
        case "shareVideo":
            // A generated ~5 s story video (data:video/mp4;base64,...), written to a temporary file for the share sheet.
            if let text = body["data"] as? String, text.count <= 40_000_000, presentedViewController == nil,
               text.hasPrefix("data:video/mp4") || text.hasPrefix("data:video/quicktime"),
               let comma = text.firstIndex(of: ","),
               let data = Data(base64Encoded: String(text[text.index(after: comma)...])), !data.isEmpty {
                let url = FileManager.default.temporaryDirectory.appendingPathComponent("RIVAYA-streak.mp4")
                do {
                    try? FileManager.default.removeItem(at: url)
                    try data.write(to: url, options: .atomic)
                    let controller = UIActivityViewController(activityItems: [url], applicationActivities: nil)
                    controller.popoverPresentationController?.sourceView = view
                    controller.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
                    present(controller, animated: true)
                } catch { callback("rivayaOnNativeMessage", "Не удалось подготовить видео") }
            }
        case "requestReview":
            // Apple decides whether the prompt is actually shown (max 3 times a year).
            if let scene = view.window?.windowScene { AppStore.requestReview(in: scene) }
        default: break
        }
    }
    @objc private func becameActive() {
        web?.evaluateJavaScript("window.rivayaHealthForeground?.()", completionHandler: nil)
        navigateToWidget()
        web?.evaluateJavaScript("window.rivayaPublishWidget?.()", completionHandler: nil)
        web?.evaluateJavaScript("rvLastReminderFingerprint='';syncSmartReminders(false)", completionHandler: nil)
    }
    private func showHealthHelp() {
        let alert = UIAlertController(title: rvL("Доступ к шагам", "Step access"), message: rvL("Откройте «Здоровье» → профиль → Приложения → RIVAYA и разрешите чтение шагов. Если доступ уже разрешён, пройдите несколько шагов и вернитесь в RIVAYA. Apple не сообщает приложению, был ли доступ отклонён.", "Open Health → your profile → Apps → RIVAYA and allow reading steps. If access is already allowed, walk a few steps and return to RIVAYA. Apple does not tell apps whether access was denied."), preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: rvL("Понятно", "Got it"), style: .default))
        if presentedViewController == nil { present(alert, animated: true) }
    }
    private func callback(_ name: String, _ value: String) {
        guard let data = try? JSONSerialization.data(withJSONObject: [value]), let json = String(data: data, encoding: .utf8) else { return }
        web.evaluateJavaScript("window.\(name)?.(...\(json))", completionHandler: nil)
    }
    private func showPrivacy() {
        guard let url = Bundle.main.url(forResource: "privacy", withExtension: "html", subdirectory: "assets"), presentedViewController == nil else { return }
        let controller = UIViewController(); controller.title = rvL("Конфиденциальность", "Privacy")
        let page = WKWebView(); page.navigationDelegate = self
        controller.view = page; page.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
        let nav = UINavigationController(rootViewController: controller)
        controller.navigationItem.rightBarButtonItem = UIBarButtonItem(title: rvL("Готово", "Done"), style: .done, target: self, action: #selector(closePresented))
        present(nav, animated: true)
    }
    @objc private func closePresented() { dismiss(animated: true) }
    private func exportBackup(_ text: String) {
        guard text.utf8.count <= 8_388_608, presentedViewController == nil else { return }
        do {
            let url = FileManager.default.temporaryDirectory.appendingPathComponent("rivaya-backup.json")
            try text.write(to: url, atomically: true, encoding: .utf8)
            let picker = UIDocumentPickerViewController(forExporting: [url], asCopy: true)
            present(picker, animated: true)
        } catch { callback("rivayaOnNativeMessage", "Не удалось сохранить файл") }
    }
    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let url = urls.first else { return }
        let access = url.startAccessingSecurityScopedResource()
        defer { if access { url.stopAccessingSecurityScopedResource() } }
        do {
            let data = try Data(contentsOf: url, options: .mappedIfSafe)
            guard data.count <= 8_388_608, let text = String(data: data, encoding: .utf8) else { throw CocoaError(.fileReadCorruptFile) }
            callback("rivayaOnBackupImport", text)
        } catch { callback("rivayaOnNativeMessage", "Не удалось прочитать резервную копию") }
    }
    func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        picker.dismiss(animated: true)
        guard let provider = results.first?.itemProvider, provider.canLoadObject(ofClass: UIImage.self) else { return }
        provider.loadObject(ofClass: UIImage.self) { [weak self] object, _ in
            guard let image = object as? UIImage, image.size.width > 0, image.size.height > 0 else { return }
            let format = UIGraphicsImageRendererFormat(); format.scale = 1; format.opaque = true
            let thumb = UIGraphicsImageRenderer(size: CGSize(width: 360, height: 360), format: format).image { context in
                UIColor.black.setFill(); context.fill(CGRect(x: 0, y: 0, width: 360, height: 360))
                let scale = max(360 / image.size.width, 360 / image.size.height)
                let size = CGSize(width: image.size.width * scale, height: image.size.height * scale)
                image.draw(in: CGRect(x: (360-size.width)/2, y: (360-size.height)/2, width: size.width, height: size.height))
            }
            guard let data = thumb.jpegData(compressionQuality: 0.82) else { return }
            DispatchQueue.main.async { self?.callback("rivayaOnAvatar", "data:image/jpeg;base64," + data.base64EncodedString()) }
        }
    }
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .sound])
    }
    private func openExternal(_ text: String) {
        guard let url = URL(string: text), ["https", "mailto"].contains(url.scheme?.lowercased() ?? "") else { return }
        UIApplication.shared.open(url)
    }
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { decisionHandler(.cancel); return }
        if url.isFileURL, let root = Bundle.main.resourceURL,
           url.standardizedFileURL.path.hasPrefix(root.standardizedFileURL.path + "/") {
            decisionHandler(.allow)
        } else {
            if navigationAction.navigationType == .linkActivated { openExternal(url.absoluteString) }
            decisionHandler(.cancel)
        }
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: "RIVAYA", message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: rvL("Отмена", "Cancel"), style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: rvL("Подтвердить", "Confirm"), style: .default) { _ in completionHandler(true) })
        present(alert, animated: true)
    }
    private func sendSteps(_ requestID: String, _ reading: [String: Any]) {
        guard let page = web.url, page.isFileURL,
              let source = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "assets"),
              source.standardizedFileURL.path == page.standardizedFileURL.path else { return }
        var payload = reading
        payload["requestID"] = requestID
        guard let data = try? JSONSerialization.data(withJSONObject: payload), let json = String(data: data, encoding: .utf8) else { return }
        web.evaluateJavaScript("window.vektorOnNativeSteps?.(\(json))", completionHandler: nil)
    }

    private func refreshSteps(requestID: String, allowPrompt: Bool, journeyStart: String?) {
        guard HKHealthStore.isHealthDataAvailable(), let type = HKObjectType.quantityType(forIdentifier: .stepCount) else {
            sendSteps(requestID, ["status": "unsupported"]); return
        }
        // iOS reports completion of the sheet, never whether reading was allowed.
        guard UserDefaults.standard.bool(forKey: "rivaya.health.requested") else {
            guard allowPrompt, !stepAuthorizationInFlight, presentedViewController == nil,
                  UIApplication.shared.applicationState == .active else {
                sendSteps(requestID, ["status": "prompt"]); return
            }
            stepAuthorizationInFlight = true
            health.requestAuthorization(toShare: [], read: [type]) { [weak self] completed, _ in
                DispatchQueue.main.async {
                    guard let self = self else { return }
                    self.stepAuthorizationInFlight = false
                    guard completed else {
                        self.sendSteps(requestID, ["status": "error"]); return
                    }
                    UserDefaults.standard.set(true, forKey: "rivaya.health.requested")
                    self.refreshSteps(requestID: requestID, allowPrompt: false, journeyStart: journeyStart)
                }
            }
            return
        }

        // Match the web layer's Gregorian local YYYY-MM-DD keys, including on
        // devices with a different preferred calendar and across DST changes.
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = .current
        let now = Date()
        // Include seven days for finalising a 30-day challenge after its last day.
        guard let start = calendar.date(byAdding: .day, value: -36, to: calendar.startOfDay(for: now)) else {
            sendSteps(requestID, ["status": "error"]); return
        }
        if let prior = stepQuery { health.stop(prior) }
        let predicate = HKQuery.predicateForSamples(withStart: start, end: now)
        let query = HKStatisticsCollectionQuery(quantityType: type, quantitySamplePredicate: predicate, options: .cumulativeSum, anchorDate: start, intervalComponents: DateComponents(day: 1))
        stepQuery = query
        query.initialResultsHandler = { [weak self] finished, result, error in
            DispatchQueue.main.async {
                guard let self = self, self.stepQuery === finished else { return }
                self.stepQuery = nil
                guard error == nil, let result = result else {
                    let empty = (error as? HKError)?.code == .errorNoData
                    self.sendSteps(requestID, ["status": empty ? "unknown" : "error"]); return
                }
                let formatter = DateFormatter()
                formatter.locale = Locale(identifier: "en_US_POSIX")
                formatter.calendar = calendar
                formatter.timeZone = calendar.timeZone
                formatter.dateFormat = "yyyy-MM-dd"
                var days: [String: Int] = [:]
                // Do not convert a missing sample (including a denied read) to
                // zero. A real sample whose sum is zero must still be reported.
                result.enumerateStatistics(from: start, to: now) { statistics, _ in
                    guard let quantity = statistics.sumQuantity() else { return }
                    let value = quantity.doubleValue(for: .count())
                    guard value.isFinite, value >= 0, value <= 9_007_199_254_740_991 else { return }
                    days[formatter.string(from: statistics.startDate)] = Int(value)
                }
                let today = formatter.string(from: now)
                var reading: [String: Any] = [
                    "status": days.isEmpty ? "unknown" : "granted",
                    "day": today, "dailySteps": days
                ]
                if let steps = days[today] { reading["steps"] = steps }
                if !days.isEmpty, let key = journeyStart, key.utf8.count == 10,
                   let first = formatter.date(from: key), formatter.string(from: first) == key, first <= now {
                    if first < start {
                        self.fetchJourney(requestID, reading: reading, type: type, key: key, first: first, now: now)
                        return
                    }
                    reading["journeyStart"] = key
                    reading["journeyTotal"] = days.reduce(0) { sum, entry in
                        sum + (entry.key >= key ? entry.value : 0)
                    }
                }
                self.sendSteps(requestID, reading)
            }
        }
        health.execute(query)
    }

    // Request just the cumulative total for older journeys. Keep historical
    // quantities in HealthKit, where corrections can be reflected on refresh.
    private func fetchJourney(_ requestID: String, reading: [String: Any], type: HKQuantityType, key: String, first: Date, now: Date) {
        let predicate = HKQuery.predicateForSamples(withStart: first, end: now)
        let query = HKStatisticsQuery(quantityType: type, quantitySamplePredicate: predicate, options: .cumulativeSum) { [weak self] finished, statistics, error in
            DispatchQueue.main.async {
                guard let self = self, self.stepQuery === finished else { return }
                self.stepQuery = nil
                var response = reading
                if error == nil, let quantity = statistics?.sumQuantity() {
                    let value = quantity.doubleValue(for: .count())
                    if value.isFinite, value >= 0, value <= 9_007_199_254_740_991 {
                        response["journeyStart"] = key
                        response["journeyTotal"] = Int(value)
                    }
                }
                self.sendSteps(requestID, response)
            }
        }
        stepQuery = query
        health.execute(query)
    }
}

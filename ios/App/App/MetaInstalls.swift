import AppTrackingTransparency
import FBSDKCoreKit
import UIKit

/// Start only after consent. Never pass a launch URL, Apple account or game data to Meta.
@MainActor
enum MetaInstalls {
    private static var requesting = false
    private static var attempts = 0
    private static var pending: DispatchWorkItem?
    private static var initialized = false
    private static var activated = false

    static func sceneDidBecomeActive() {
        // The scene delegate may run before UIApplication finishes becoming active.
        // Wait until the UI has settled, including any overlapping system permission sheet.
        guard !activated, !requesting else { return }
        pending?.cancel()
        let work = DispatchWorkItem { checkAuthorization() }
        pending = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.75, execute: work)
    }

    private static func checkAuthorization() {
        pending = nil
        guard let id = Bundle.main.object(forInfoDictionaryKey: "FacebookAppID") as? String, !id.isEmpty,
              let token = Bundle.main.object(forInfoDictionaryKey: "FacebookClientToken") as? String, !token.isEmpty,
              UIApplication.shared.applicationState == .active else { return }

        switch ATTrackingManager.trackingAuthorizationStatus {
        case .notDetermined:
            // Retry once only if iOS could not present a prompt. A decision is final.
            guard attempts < 2, !requesting else { return }
            attempts += 1
            requesting = true
            ATTrackingManager.requestTrackingAuthorization { status in
                DispatchQueue.main.async {
                    requesting = false
                    if status == .authorized || (status == .notDetermined && attempts < 2) {
                        sceneDidBecomeActive()
                    }
                }
            }
        case .authorized:
            guard !activated else { return }
            activated = true
            if !initialized {
                initialized = true
                // Info.plist opts out at startup. Only touch Settings after the SDK has configured its dependencies.
                ApplicationDelegate.shared.application(UIApplication.shared, didFinishLaunchingWithOptions: nil)
                Settings.shared.isAdvertiserIDCollectionEnabled = false
                Settings.shared.isAutoLogAppEventsEnabled = false
                Settings.shared.isMetaDataCollectionEnabled = false
                Settings.shared.isAutoLogProductImprovementEnabled = false
            }
            // The SDK deduplicates installs. Do not enable automatic purchase or UI logging.
            AppEvents.shared.activateApp()
        default:
            return
        }
    }

    static func sceneDidEnterBackground() {
        pending?.cancel()
        pending = nil
        attempts = 0
        activated = false
    }
}

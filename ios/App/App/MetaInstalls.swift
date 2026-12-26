import AppTrackingTransparency
import FBSDKCoreKit
import UIKit

/// Start only after consent. Never pass a launch URL, Apple account or game data to Meta.
@MainActor
enum MetaInstalls {
    private static var requested = false
    private static var initialized = false
    private static var activated = false

    static func sceneDidBecomeActive() {
        guard let id = Bundle.main.object(forInfoDictionaryKey: "FacebookAppID") as? String, !id.isEmpty,
              let token = Bundle.main.object(forInfoDictionaryKey: "FacebookClientToken") as? String, !token.isEmpty,
              UIApplication.shared.applicationState == .active else { return }

        switch ATTrackingManager.trackingAuthorizationStatus {
        case .notDetermined:
            guard !requested else { return }
            requested = true
            ATTrackingManager.requestTrackingAuthorization { status in
                guard status == .authorized else { return }
                // If the permission sheet is still dismissing, the next scene activation handles it.
                DispatchQueue.main.async { sceneDidBecomeActive() }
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
        activated = false
    }
}

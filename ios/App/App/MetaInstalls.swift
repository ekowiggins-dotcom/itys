import UIKit
import FBSDKCoreKit

/// Tells Meta when the app is installed and opened, so its ad campaigns can aim at people who install
/// (without this, Meta can only aim at people who tap the ad). Nothing else is sent: no account, names,
/// groups, calls or picks, no advertising identifier (collection is off in Info.plist and here), and the app
/// never asks for permission to track. Off entirely when the build has no Meta app id.
enum MetaInstalls {
    static func start(_ application: UIApplication, _ options: [UIApplication.LaunchOptionsKey: Any]?) {
        guard let id = Bundle.main.object(forInfoDictionaryKey: "FacebookAppID") as? String, !id.isEmpty,
              let token = Bundle.main.object(forInfoDictionaryKey: "FacebookClientToken") as? String, !token.isEmpty
        else { return }
        Settings.shared.isAdvertiserIDCollectionEnabled = false
        ApplicationDelegate.shared.application(application, didFinishLaunchingWithOptions: options)
    }
}

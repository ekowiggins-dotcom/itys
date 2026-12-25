import Capacitor
import UIKit
import WebKit

/// Only UIKit's explicit paste action can provide text. Never read the general pasteboard.
@available(iOS 16.0, *)
private final class InvitePasteView: UIView {
    // The default frame initializer can render an unlabeled rectangle. Configure both colors
    // and the system-provided, localized label explicitly so the action is visible.
    private let control: UIPasteControl = {
        let config = UIPasteControl.Configuration()
        config.displayMode = .iconAndLabel
        config.baseBackgroundColor = .black
        config.baseForegroundColor = .white
        return UIPasteControl(configuration: config)
    }()
    var onInvite: ((String?) -> Void)?

    init() {
        super.init(frame: .zero)
        pasteConfiguration = UIPasteConfiguration(forAccepting: NSString.self)
        control.target = self
        control.accessibilityLabel = "Paste Who’ll invite"
        addSubview(control)
    }

    required init?(coder: NSCoder) { nil }

    override func layoutSubviews() {
        super.layoutSubviews()
        control.frame = bounds
    }

    override func paste(itemProviders: [NSItemProvider]) {
        guard let item = itemProviders.first(where: { $0.canLoadObject(ofClass: NSString.self) }) else {
            onInvite?(nil)
            return
        }
        item.loadObject(ofClass: NSString.self) { [weak self] object, _ in
            let text = object as? String
            DispatchQueue.main.async { self?.onInvite?(text) }
        }
    }
}

/// The control sits inside the web view's scroll view at the reserved spot in the login form.
/// Only a valid invite path leaves native code. Unrelated clipboard contents never enter JS.
@objc(InvitePastePlugin)
public class InvitePastePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "InvitePastePlugin"
    public let jsName = "InvitePaste"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "place", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise)
    ]
    private var slot: String?
    private var pasteView: UIView?

    // A full web navigation does not run React's unmount handler. Remove overlays before it loads.
    public override func shouldOverrideLoad(_ navigationAction: WKNavigationAction) -> NSNumber? {
        if navigationAction.targetFrame?.isMainFrame == true { clearControl() }
        return nil
    }

    private func clearControl() {
        pasteView?.removeFromSuperview()
        pasteView = nil
        slot = nil
    }

    @objc func place(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            guard #available(iOS 16.0, *), let bridge = self.bridge, let web = bridge.webView,
                  let slot = call.getString("slot"), let x = call.getDouble("x"), let y = call.getDouble("y"),
                  let width = call.getDouble("width"), let height = call.getDouble("height"),
                  let pageWidth = call.getDouble("pageWidth"), pageWidth > 0,
                  width > 0, height > 0, height <= 80, width <= pageWidth, web.bounds.width > 0,
                  web.url?.host == bridge.config.serverURL.host else {
                call.reject("Use the invite field.")
                return
            }
            let view: InvitePasteView
            if self.slot == slot, let current = self.pasteView as? InvitePasteView {
                view = current
            } else {
                self.pasteView?.removeFromSuperview()
                self.slot = slot
                view = InvitePasteView()
                self.pasteView = view
                view.onInvite = { [weak self] value in
                    guard let self, self.slot == slot, let bridge = self.bridge,
                          bridge.webView?.url?.host == bridge.config.serverURL.host else { return }
                    let path = InviteURL.path(value, origin: bridge.config.serverURL)
                    if path != nil { self.clearControl() }
                    self.notifyListeners("pasted", data: ["slot": slot, "path": path ?? ""])
                }
            }
            let scale = web.bounds.width / CGFloat(pageWidth)
            view.frame = CGRect(x: CGFloat(x) * scale, y: CGFloat(y) * scale,
                                width: CGFloat(width) * scale, height: CGFloat(height) * scale).integral
            if view.superview == nil { web.scrollView.addSubview(view) }
            web.scrollView.bringSubviewToFront(view)
            call.resolve()
        }
    }

    @objc func remove(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if self.slot == call.getString("slot") {
                self.clearControl()
            }
            call.resolve()
        }
    }
}

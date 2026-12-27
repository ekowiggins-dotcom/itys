"""Keep app capabilities across an unsigned archive and verify the signed IPA before upload."""
import os
from pathlib import Path
import plistlib
import subprocess
import sys
import tempfile
from urllib.parse import urlparse


def main(action, app_path):
    app = Path(app_path)
    bundle = os.environ["BUNDLE_ID"]
    team = os.environ["TEAM"]
    domain = urlparse(os.environ["APP_ORIGIN"]).netloc
    if not domain or not team or not bundle:
        sys.exit("Missing signing configuration")
    targets = [
        (app / "PlugIns/WhollWidget.appex", "WhollWidget/WhollWidget", bundle + ".widget"),
        (app, "App/App", bundle),
    ]
    for target, template, identifier in targets:
        source = Path("ios/App", template + ".entitlements").read_text()
        source = source.replace("$(WHOLL_LINK_DOMAIN)", domain).replace("$(WHOLL_APP_GROUP)", "group." + bundle)
        expected = plistlib.loads(source.encode())
        if action == "prepare":
            # Ad hoc signatures carry capabilities to Xcode. Only Xcode's distribution export can ship.
            with tempfile.NamedTemporaryFile(suffix=".plist") as entitlements:
                plistlib.dump(expected, entitlements)
                entitlements.flush()
                subprocess.run(["codesign", "--force", "--sign", "-", "--entitlements",
                                entitlements.name, target], check=True)
        elif action == "verify":
            subprocess.run(["codesign", "--verify", "--strict", target], check=True)
            actual = plistlib.loads(subprocess.check_output(
                ["codesign", "-d", "--entitlements", "-", "--xml", target]))
            if "aps-environment" in expected:
                expected["aps-environment"] = "production"
            expected["com.apple.developer.team-identifier"] = team
            if not actual.get("application-identifier", "").endswith("." + identifier) or actual.get("get-task-allow"):
                sys.exit(f"Invalid distribution identity for {identifier}")
            for name, value in expected.items():
                if actual.get(name) != value:
                    sys.exit(f"Incorrect distribution entitlement for {identifier}: {name}")
            print(f"Verified distribution entitlements for {identifier}")
        else:
            sys.exit("Expected prepare or verify")


if __name__ == "__main__":
    main(*sys.argv[1:])

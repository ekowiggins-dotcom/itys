"""Check release configuration before signing, then check the archived Info.plist."""
import os
import plistlib
import re
import sys


def check(condition, message):
    if not condition:
        raise SystemExit("::error::" + message)


app_id = os.getenv("META_APP_ID", "")
token = os.getenv("META_CLIENT_TOKEN", "")
check(re.fullmatch(r"[1-9][0-9]+", app_id), "Set META_APP_ID to Who’ll’s numeric Meta app ID.")
check(re.fullmatch(r"[0-9a-fA-F]{32}", token), "Set META_CLIENT_TOKEN to the Meta iOS client token.")

if len(sys.argv) > 1:
    with open(sys.argv[1], "rb") as file:
        info = plistlib.load(file)
    check(info.get("FacebookAppID") == app_id, "Wrong Meta app ID in archive.")
    check(info.get("FacebookClientToken") == token, "Wrong Meta client token in archive.")
    check(info.get("NSUserTrackingUsageDescription", "").strip(), "Missing tracking purpose string.")
    for key in ("FacebookAdvertiserIDCollectionEnabled", "FacebookAutoLogAppEventsEnabled",
                "FBSDKAutoLogMetaDataEnabled", "FBSDKAutoLogProductImprovementEnabled"):
        check(info.get(key) is False, f"Archive must disable {key}.")
    print("Verified Meta configuration and privacy settings in the archive.")
else:
    print("Meta release values are present and well formed.")

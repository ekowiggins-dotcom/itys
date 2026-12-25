// Adds the app's own native files and the WhollWidget extension to the Capacitor Xcode project.
// Safe to run again (it only adds what's missing). Run after `npx cap add ios`, then commit the project file.
//   IOS_BUNDLE_ID=app.wholl.ios APP_ORIGIN=https://wholl.app node scripts/ios-setup.mjs
import xcode from "xcode";
import { writeFileSync } from "node:fs";

const FILE = "ios/App/App.xcodeproj/project.pbxproj";
const bundle = process.env.IOS_BUNDLE_ID || "app.wholl.ios";
const domain = new URL(process.env.APP_ORIGIN || "https://wholl.example").host;
const appGroup = `group.${bundle}`;
const WIDGET = "WhollWidget";

const proj = xcode.project(FILE);
proj.parseSync();
const objects = proj.hash.project.objects;
const unquote = (v) => (typeof v === "string" ? v.replace(/^"|"$/g, "") : v);
const entries = (section) => Object.entries(section || {}).filter(([k]) => !k.endsWith("_comment"));
const targets = () => entries(proj.pbxNativeTargetSection());
const fileRefs = () => entries(proj.pbxFileReferenceSection()).map(([, f]) => f);
const hasFile = (name) => fileRefs().some((f) => unquote(f.path) === name);

const app = targets().find(([, t]) => unquote(t.name) === "App");
if (!app) throw new Error("App target not found. Run `npx cap add ios` first.");
const appGroupKey = proj.findPBXGroupKey({ name: "App" }) || proj.findPBXGroupKey({ path: "App" });

// 1. The app's own Swift files and entitlements.
for (const f of ["AppViewController.swift", "WidgetBridgePlugin.swift", "AppleSignInPlugin.swift", "InvitePastePlugin.swift", "InviteURL.swift", "SubscriptionsPlugin.swift", "MetaInstalls.swift"]) {
  if (!hasFile(f)) proj.addSourceFile(f, { target: app[0] }, appGroupKey);
}
if (!hasFile("App.entitlements")) proj.addFile("App.entitlements", appGroupKey);

// 2. The widget extension target (also embeds it in the app and adds the target dependency).
let widget = targets().find(([, t]) => unquote(t.name) === WIDGET);
if (!widget) {
  const t = proj.addTarget(WIDGET, "app_extension", WIDGET, `${bundle}.widget`);
  const group = proj.addPbxGroup([`${WIDGET}.swift`, "Info.plist", `${WIDGET}.entitlements`], WIDGET, WIDGET);
  proj.addToPbxGroup(group.uuid, proj.getFirstProject().firstProject.mainGroup);
  proj.addBuildPhase([`${WIDGET}/${WIDGET}.swift`], "PBXSourcesBuildPhase", "Sources", t.uuid);
  proj.addBuildPhase([], "PBXResourcesBuildPhase", "Resources", t.uuid);
  proj.addBuildPhase([], "PBXFrameworksBuildPhase", "Frameworks", t.uuid);
  widget = [t.uuid, t.pbxNativeTarget];

  // The library creates a second file reference for the Swift file; point the build file at the one in
  // the widget's group and drop the duplicate, so the file appears once in Xcode.
  const refs = objects.PBXFileReference;
  const [groupKey] = entries(objects.PBXGroup).find(([, g]) => unquote(g.name) === WIDGET);
  const inGroup = Object.fromEntries(objects.PBXGroup[groupKey].children.map((c) => [unquote(refs[c.value].path), c.value]));
  for (const [, bf] of entries(objects.PBXBuildFile)) {
    const p = unquote(refs[bf.fileRef]?.path);
    if (p?.startsWith(`${WIDGET}/`) && inGroup[p.slice(WIDGET.length + 1)]) {
      delete refs[bf.fileRef];
      delete refs[`${bf.fileRef}_comment`];
      bf.fileRef = inGroup[p.slice(WIDGET.length + 1)];
    }
  }
}

// The library reuses the app's "Info.plist" file reference in the widget group (same file name), which puts
// one reference in two groups. Drop it from the widget group: the widget finds its own Info.plist through the
// INFOPLIST_FILE build setting below.
{
  const refs = objects.PBXFileReference;
  const appKids = new Set(objects.PBXGroup[appGroupKey].children.map((c) => c.value));
  const [wKey] = entries(objects.PBXGroup).find(([, g]) => unquote(g.name) === WIDGET);
  objects.PBXGroup[wKey].children = objects.PBXGroup[wKey].children.filter(
    (c) => !(appKids.has(c.value) && unquote(refs[c.value]?.path) === "Info.plist"),
  );
}

// The app must build the widget before embedding it.
// (The library only adds to these sections when they already exist.)
objects.PBXTargetDependency ??= {};
objects.PBXContainerItemProxy ??= {};
if (!(objects.PBXNativeTarget[app[0]].dependencies || []).length) proj.addTargetDependency(app[0], [widget[0]]);

// Meta's SDK (core only), so ad campaigns can count installs. See ios/App/App/MetaInstalls.swift.
// Capacitor owns CapApp-SPM/Package.swift, so the package is linked to the app target here instead.
{
  // Fixed ids (24 hex characters, like Xcode's own), so running this again changes nothing.
  const [pkg, dep, build] = ["5A0000000000000000E7A001", "5A0000000000000000E7A002", "5A0000000000000000E7A003"];
  objects.XCRemoteSwiftPackageReference ??= {};
  if (!objects.XCRemoteSwiftPackageReference[pkg]) {
    const pkgName = 'XCRemoteSwiftPackageReference "facebook-ios-sdk"';
    objects.XCRemoteSwiftPackageReference[pkg] = {
      isa: "XCRemoteSwiftPackageReference",
      repositoryURL: '"https://github.com/facebook/facebook-ios-sdk"',
      requirement: { kind: "exactVersion", version: "19.1.0" },
    };
    objects.XCRemoteSwiftPackageReference[`${pkg}_comment`] = pkgName;
    objects.XCSwiftPackageProductDependency[dep] = { isa: "XCSwiftPackageProductDependency", package: pkg, package_comment: pkgName, productName: "FacebookCore" };
    objects.XCSwiftPackageProductDependency[`${dep}_comment`] = "FacebookCore";
    objects.PBXBuildFile[build] = { isa: "PBXBuildFile", productRef: dep, productRef_comment: "FacebookCore" };
    objects.PBXBuildFile[`${build}_comment`] = "FacebookCore in Frameworks";
    const target = objects.PBXNativeTarget[app[0]];
    const phase = target.buildPhases.map((b) => objects.PBXFrameworksBuildPhase[b.value]).find(Boolean);
    phase.files.push({ value: build, comment: "FacebookCore in Frameworks" });
    target.packageProductDependencies.push({ value: dep, comment: "FacebookCore" });
    proj.getFirstProject().firstProject.packageReferences.push({ value: pkg, comment: pkgName });
  }
}

// 3. Build settings. WHOLL_* settings feed the entitlements and Info.plist files.
const configs = (key) =>
  objects.XCConfigurationList[objects.PBXNativeTarget[key].buildConfigurationList].buildConfigurations.map(
    (c) => objects.XCBuildConfiguration[c.value],
  );
for (const c of configs(app[0])) {
  Object.assign(c.buildSettings, {
    CODE_SIGN_ENTITLEMENTS: "App/App.entitlements",
    PRODUCT_BUNDLE_IDENTIFIER: bundle,
    WHOLL_APP_GROUP: `"${appGroup}"`,
    WHOLL_LINK_DOMAIN: `"${domain}"`,
    // Meta app id and client token (both are public values that ship inside the app). Empty: the SDK stays off.
    WHOLL_META_APP_ID: `"${process.env.META_APP_ID || ""}"`,
    WHOLL_META_CLIENT_TOKEN: `"${process.env.META_CLIENT_TOKEN || ""}"`,
  });
}
const appSettings = configs(app[0])[0].buildSettings;
for (const c of configs(widget[0])) {
  Object.assign(c.buildSettings, {
    INFOPLIST_FILE: `${WIDGET}/Info.plist`,
    PRODUCT_BUNDLE_IDENTIFIER: `${bundle}.widget`,
    PRODUCT_NAME: '"$(TARGET_NAME)"',
    CODE_SIGN_ENTITLEMENTS: `${WIDGET}/${WIDGET}.entitlements`,
    WHOLL_APP_GROUP: `"${appGroup}"`,
    SWIFT_VERSION: "5.0",
    IPHONEOS_DEPLOYMENT_TARGET: "16.0",
    TARGETED_DEVICE_FAMILY: '"1,2"',
    SKIP_INSTALL: "YES",
    APPLICATION_EXTENSION_API_ONLY: "YES",
    GENERATE_INFOPLIST_FILE: "NO",
    MARKETING_VERSION: appSettings.MARKETING_VERSION || "1.0",
    CURRENT_PROJECT_VERSION: appSettings.CURRENT_PROJECT_VERSION || "1",
    LD_RUNPATH_SEARCH_PATHS: '"$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks"',
    SDKROOT: "iphoneos",
  });
}

writeFileSync(FILE, proj.writeSync());
console.log(`iOS project ready: App + ${WIDGET} (${bundle}.widget), app group ${appGroup}, links for ${domain}`);

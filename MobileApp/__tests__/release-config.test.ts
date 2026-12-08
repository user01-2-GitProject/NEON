// Guards the Play release setup: signing plugin, store pin, permissions, version.
/* eslint-disable @typescript-eslint/no-require-imports */
const appJson = require("../app.json");
const { addReleaseSigning } = require("../plugins/with-release-signing");

const EXPO_GRADLE = `android {
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
        }
    }
    buildTypes {
        debug {
            signingConfig = signingConfigs.debug
        }
        release {
            signingConfig signingConfigs.debug
            minifyEnabled enableMinifyInReleaseBuilds
        }
    }
}`;

test("release builds sign with the upload key when the machine has it, debug otherwise", () => {
  const out = addReleaseSigning(EXPO_GRADLE);
  expect(out).toContain("storeFile file(NEON_UPLOAD_STORE_FILE)");
  expect(out).toContain("signingConfig project.hasProperty('NEON_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug");
  // debug build type untouched
  expect(out).toContain("signingConfig = signingConfigs.debug");
  // idempotent across repeated prebuilds
  expect(addReleaseSigning(out)).toBe(out);
});

test("app.json: Play billing pinned, risky permissions blocked, versionCode set", () => {
  const expo = appJson.expo;
  expect(expo.android.package).toBe("com.needlesslyengineeredonlinenetwork.neon");
  expect(Number.isInteger(expo.android.versionCode) && expo.android.versionCode >= 1).toBe(true);
  expect(expo.plugins).toContainEqual(["expo-iap", { android: { store: "play" } }]);
  expect(expo.plugins).toContain("./plugins/with-release-signing");
  for (const p of ["android.permission.RECORD_AUDIO", "android.permission.SYSTEM_ALERT_WINDOW"]) {
    expect(expo.android.blockedPermissions).toContain(p);
  }
});

test("no signing secrets in the repo config", () => {
  const text = JSON.stringify(appJson) + JSON.stringify(require("../eas.json"));
  expect(text).not.toMatch(/NEON_UPLOAD_(STORE|KEY)_PASSWORD=/);
  expect(text).not.toMatch(/\.jks/);
});

test("every .png under assets is really a PNG (Android's resource compiler rejects disguised JPEGs)", () => {
  const fs = require("fs");
  const path = require("path");
  const walk = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e: { name: string; isDirectory: () => boolean }) =>
      e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)],
    );
  const pngs = walk(path.join(__dirname, "..", "assets")).filter((f: string) => f.toLowerCase().endsWith(".png"));
  expect(pngs.length).toBeGreaterThan(0);
  for (const f of pngs) {
    const head = fs.readFileSync(f).subarray(0, 8).toString("hex");
    expect([f, head]).toEqual([f, "89504e470d0a1a0a"]);
  }
});

test("the release script keeps Sentry's source-map upload off for Gradle too", () => {
  const script: string = require("../package.json").scripts["android:release"];
  expect(script).toMatch(/^export [^&]*SENTRY_DISABLE_AUTO_UPLOAD=true/);
});

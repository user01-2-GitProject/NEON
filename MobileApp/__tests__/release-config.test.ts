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

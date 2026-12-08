// Signs Android release builds with NEON's Play upload key.
//
// The key and its passwords never live in this repo. They come from Gradle
// properties on the machine that builds (normally ~/.gradle/gradle.properties,
// written by scripts/make-upload-key.sh):
//   NEON_UPLOAD_STORE_FILE, NEON_UPLOAD_STORE_PASSWORD,
//   NEON_UPLOAD_KEY_ALIAS, NEON_UPLOAD_KEY_PASSWORD
// Without them a release build falls back to the debug key (fine for local
// testing; Play rejects it, which is the point).
const { withAppBuildGradle } = require("expo/config-plugins");

const MARK = "// neon-release-signing";

const RELEASE_CONFIG = `
        release { ${MARK}
            if (project.hasProperty('NEON_UPLOAD_STORE_FILE')) {
                storeFile file(NEON_UPLOAD_STORE_FILE)
                storePassword NEON_UPLOAD_STORE_PASSWORD
                keyAlias NEON_UPLOAD_KEY_ALIAS
                keyPassword NEON_UPLOAD_KEY_PASSWORD
            }
        }`;

function addReleaseSigning(gradle) {
  if (gradle.includes(MARK)) return gradle;
  const sc = gradle.indexOf("signingConfigs {");
  if (sc === -1) throw new Error("with-release-signing: no signingConfigs block in app/build.gradle");
  const afterOpen = sc + "signingConfigs {".length;
  gradle = gradle.slice(0, afterOpen) + RELEASE_CONFIG + gradle.slice(afterOpen);

  const bt = gradle.indexOf("buildTypes {");
  const rel = gradle.indexOf("release {", bt);
  const use = gradle.indexOf("signingConfig signingConfigs.debug", rel);
  if (bt === -1 || rel === -1 || use === -1) throw new Error("with-release-signing: release build type not found");
  const swap =
    "signingConfig project.hasProperty('NEON_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug";
  return gradle.slice(0, use) + swap + gradle.slice(use + "signingConfig signingConfigs.debug".length);
}

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    cfg.modResults.contents = addReleaseSigning(cfg.modResults.contents);
    return cfg;
  });
};
module.exports.addReleaseSigning = addReleaseSigning;

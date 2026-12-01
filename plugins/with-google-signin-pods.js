/**
 * Config plugin for iOS: lets CocoaPods build Google sign-in's iOS SDK as static libraries.
 *
 * react-native-nitro-google-signin is always linked, and its GoogleSignIn pod pulls in
 * AppCheckCore, which needs modular headers for GoogleUtilities and RecaptchaInterop; without
 * them `pod install` fails. The library's own config plugin adds these lines, but app.config.ts
 * only uses it when an iOS Google client ID is set (it needs the URL scheme). This plugin adds
 * the same lines under the same tag in every build, so the two never duplicate each other.
 *
 * Plain CommonJS because Expo's config loader does not compile TypeScript files imported by
 * app.config.ts. Types live in the sibling .d.ts file.
 */
const { withPodfile } = require('expo/config-plugins');
const { mergeContents } = require('@expo/config-plugins/build/utils/generateCode');

/** The tag and lines used by react-native-nitro-google-signin's plugin (v2.3). */
const TAG = 'react-native-nitro-google-signin-google-pods';
const PODS = `  pod 'AppCheckCore', :modular_headers => true
  pod 'GoogleUtilities', :modular_headers => true
  pod 'RecaptchaInterop', :modular_headers => true`;

/** @param {string} podfile */
function addGoogleSignInPods(podfile) {
  const result = mergeContents({
    tag: TAG,
    src: podfile,
    newSrc: PODS,
    anchor: /use_native_modules/,
    offset: 0,
    comment: '#',
  });
  return result.contents;
}

function withGoogleSignInPods(config) {
  return withPodfile(config, (mod) => {
    mod.modResults.contents = addGoogleSignInPods(mod.modResults.contents);
    return mod;
  });
}

module.exports = withGoogleSignInPods;
module.exports.default = withGoogleSignInPods;
module.exports.addGoogleSignInPods = addGoogleSignInPods;

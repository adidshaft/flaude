// Test environment setup for Expo/React Native mock compatibility.
// Uses `any` casts intentionally to avoid fighting with the DOM typings
// that TypeScript infers for globalThis in jsdom environments.

/* eslint-disable @typescript-eslint/no-explicit-any */
const testGlobal = globalThis as any;

if (typeof testGlobal.__DEV__ === "undefined") {
  testGlobal.__DEV__ = false;
}

if (typeof testGlobal.IS_REACT_ACT_ENVIRONMENT === "undefined") {
  testGlobal.IS_REACT_ACT_ENVIRONMENT = true;
}

// Ensure navigator.product = "ReactNative" so React Native internals
// detect a non-DOM environment in the test harness.
if (!testGlobal.navigator) {
  testGlobal.navigator = {};
}
if (typeof testGlobal.navigator.product === "undefined") {
  testGlobal.navigator.product = "ReactNative";
}

// Stub the Expo global EventEmitter that expo-modules-core expects to be
// present on globalThis.expo.EventEmitter. Using a minimal class here
// because the full EventEmitter shape pulls in too many platform APIs.
if (!testGlobal.expo?.EventEmitter) {
  class ExpoEventEmitter {
    addListener() {
      return { remove() {} };
    }
    removeAllListeners() {}
    removeSubscription() {}
    emit() {}
  }

  testGlobal.expo = {
    ...testGlobal.expo,
    EventEmitter: ExpoEventEmitter,
  };
}

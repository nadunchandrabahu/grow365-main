/* eslint-disable -- a plain CommonJS module loaded by jest.mock() (jest.setup.js), outside the
   TypeScript project: it uses `jest` and `module.exports`, which the app lint rules forbid. */
// expo-camera is a native module (task 6.1d). This stand-in keeps the camera permission and the
// answer to the prompt, and renders CameraView as a View that keeps its props, so a test can
// "scan" a code by calling its onBarcodeScanned. Tests drive it through `__mock`;
// jest.afterEnv.js resets it before every test.
const React = require('react');
const { View } = require('react-native');

const state = {
  status: 'undetermined',
  canAskAgain: true,
  answer: 'granted',
  listeners: new Set(),
};

function response() {
  return {
    status: state.status,
    granted: state.status === 'granted',
    canAskAgain: state.canAskAgain,
    expires: 'never',
  };
}

function notify() {
  state.listeners.forEach((listener) => listener());
}

const requestCameraPermissionsAsync = jest.fn(async () => {
  if (state.status === 'undetermined' || (state.status === 'denied' && state.canAskAgain)) {
    state.status = state.answer;
    if (state.answer === 'denied') state.canAskAgain = state.canAskAgainAfterDeny ?? true;
  }
  notify();
  return response();
});

function useCameraPermissions() {
  const [, setTick] = React.useState(0);
  React.useEffect(() => {
    const listener = () => setTick((n) => n + 1);
    state.listeners.add(listener);
    return () => state.listeners.delete(listener);
  }, []);
  return [response(), requestCameraPermissionsAsync, async () => response()];
}

function CameraView(props) {
  return React.createElement(View, props);
}

module.exports = {
  __esModule: true,
  CameraView,
  useCameraPermissions,
  __mock: {
    request: requestCameraPermissionsAsync,
    reset() {
      state.status = 'undetermined';
      state.canAskAgain = true;
      state.answer = 'granted';
      state.canAskAgainAfterDeny = undefined;
      requestCameraPermissionsAsync.mockClear();
    },
    /** The permission as it stands before the screen opens. */
    setPermission(status, canAskAgain = true) {
      state.status = status;
      state.canAskAgain = canAskAgain;
    },
    /** What the person picks in the prompt, and whether the phone will ask again after "deny". */
    setAnswer(answer, canAskAgainAfterDeny) {
      state.answer = answer;
      state.canAskAgainAfterDeny = canAskAgainAfterDeny;
    },
  },
};

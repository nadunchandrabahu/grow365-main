/* eslint-disable -- a plain CommonJS module loaded by jest.mock() (jest.setup.js), outside the
   TypeScript project: it uses `jest` and `module.exports`, which the app lint rules forbid. */
// expo-notifications is a native module (task 5.3). This stand-in keeps the state the app reads
// back: the permission, Android channels and scheduled notifications, plus the tap listeners.
// Tests drive it through `__mock` (reset, set the permission and the answer to the prompt, tap a
// notification) and read the jest.fn calls.

const SchedulableTriggerInputTypes = {
  CALENDAR: 'calendar',
  DAILY: 'daily',
  WEEKLY: 'weekly',
  MONTHLY: 'monthly',
  YEARLY: 'yearly',
  DATE: 'date',
  TIME_INTERVAL: 'timeInterval',
};
const AndroidImportance = { MIN: 1, LOW: 2, DEFAULT: 3, HIGH: 4, MAX: 5 };
const IosAuthorizationStatus = {
  NOT_DETERMINED: 0,
  DENIED: 1,
  AUTHORIZED: 2,
  PROVISIONAL: 3,
  EPHEMERAL: 4,
};
const PermissionStatus = { GRANTED: 'granted', DENIED: 'denied', UNDETERMINED: 'undetermined' };

const state = {
  permission: 'undetermined',
  canAskAgain: true,
  answer: 'granted',
  scheduled: [],
  channels: {},
  listeners: [],
  lastResponse: null,
  pushToken: 'ExponentPushToken[test-phone-token-1]',
  deviceToken: 'device-token-1',
  tokenListeners: [],
};

// Like the real module (expo-notifications' PushTokenModule on Android and iOS): fetching the
// token asks the OS for the device token, and the module then also reports it to every
// addPushTokenListener listener, a moment later. Missing this let a fetch → listener → fetch loop
// through the tests (found on cloud dev, 2026-12-15).
function emitDeviceToken() {
  const token = { type: 'ios', data: state.deviceToken };
  setTimeout(() => {
    for (const listener of [...state.tokenListeners]) listener(token);
  }, 0);
}

function permissionResponse() {
  return {
    status: state.permission,
    granted: state.permission === 'granted',
    canAskAgain: state.canAskAgain,
    expires: 'never',
  };
}

const mock = {
  __esModule: true,
  SchedulableTriggerInputTypes,
  AndroidImportance,
  IosAuthorizationStatus,
  PermissionStatus,
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async (id, channel) => {
    state.channels[id] = { id, ...channel };
    return state.channels[id];
  }),
  getNotificationChannelsAsync: jest.fn(async () => Object.values(state.channels)),
  getPermissionsAsync: jest.fn(async () => permissionResponse()),
  requestPermissionsAsync: jest.fn(async () => {
    if (state.permission === 'undetermined' && state.canAskAgain) {
      state.permission = state.answer;
      state.canAskAgain = state.answer !== 'denied';
    }
    return permissionResponse();
  }),
  scheduleNotificationAsync: jest.fn(async ({ identifier, content, trigger }) => {
    const id = identifier ?? `n${state.scheduled.length + 1}`;
    state.scheduled = state.scheduled.filter((r) => r.identifier !== id);
    state.scheduled.push({ identifier: id, content, trigger });
    return id;
  }),
  cancelScheduledNotificationAsync: jest.fn(async (identifier) => {
    state.scheduled = state.scheduled.filter((r) => r.identifier !== identifier);
  }),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => {
    state.scheduled = [];
  }),
  getAllScheduledNotificationsAsync: jest.fn(async () => state.scheduled.map((r) => ({ ...r }))),
  addNotificationResponseReceivedListener: jest.fn((listener) => {
    state.listeners.push(listener);
    return {
      remove: () => {
        state.listeners = state.listeners.filter((l) => l !== listener);
      },
    };
  }),
  addNotificationReceivedListener: jest.fn(() => ({ remove: () => undefined })),
  // Push tokens (task 5.4): the phone's Expo token, and a listener for a renewed one.
  getExpoPushTokenAsync: jest.fn(async () => {
    emitDeviceToken();
    return { type: 'expo', data: state.pushToken };
  }),
  getDevicePushTokenAsync: jest.fn(async () => {
    emitDeviceToken();
    return { type: 'ios', data: state.deviceToken };
  }),
  addPushTokenListener: jest.fn((listener) => {
    state.tokenListeners.push(listener);
    return {
      remove: () => {
        state.tokenListeners = state.tokenListeners.filter((l) => l !== listener);
      },
    };
  }),
  getLastNotificationResponse: jest.fn(() => state.lastResponse),
  getLastNotificationResponseAsync: jest.fn(async () => state.lastResponse),
  clearLastNotificationResponse: jest.fn(() => {
    state.lastResponse = null;
  }),
  clearLastNotificationResponseAsync: jest.fn(async () => {
    state.lastResponse = null;
  }),
  __mock: {
    reset() {
      for (const value of Object.values(mock)) {
        if (typeof value === 'function' && typeof value.mockClear === 'function') value.mockClear();
      }
      state.permission = 'undetermined';
      state.canAskAgain = true;
      state.answer = 'granted';
      state.scheduled = [];
      state.channels = {};
      state.listeners = [];
      state.lastResponse = null;
      state.pushToken = 'ExponentPushToken[test-phone-token-1]';
      state.deviceToken = 'device-token-1';
      state.tokenListeners = [];
    },
    /** The push service issues this phone a new token (task 5.4): listeners get the device's. */
    renewToken(token) {
      state.pushToken = token;
      state.deviceToken = `device-${token}`;
      for (const listener of [...state.tokenListeners]) {
        listener({ type: 'ios', data: state.deviceToken });
      }
    },
    /** The permission the phone has now, and whether it may still ask. */
    setPermission(permission, canAskAgain = permission === 'undetermined') {
      state.permission = permission;
      state.canAskAgain = canAskAgain;
    },
    /** What the person answers when the system prompt appears. */
    answerPromptWith(answer) {
      state.answer = answer;
    },
    scheduled: () => state.scheduled.map((r) => ({ ...r })),
    channels: () => ({ ...state.channels }),
    /** A tap on a notification while the app runs (listeners), or one that opened the app. */
    tap(data, { launched = false } = {}) {
      const response = {
        actionIdentifier: 'expo.modules.notifications.actions.DEFAULT',
        notification: {
          date: 0,
          request: { identifier: 'tapped', content: { title: '', body: '', data }, trigger: null },
        },
      };
      if (launched) {
        state.lastResponse = response;
        return;
      }
      for (const listener of [...state.listeners]) listener(response);
    },
  },
};

module.exports = mock;

// A small stand-in for react-native-reanimated in Jest (native-module boundary).
//
// Reanimated 4.7's own `react-native-reanimated/mock` throws under jest-expo 58 ("setCSSEventHandler
// is not available in JSReanimated"), so this covers just what the app uses. Animated components
// render as plain views with their end state; layout animations (FadeIn…) are chainable no-ops.
// Add to it as the app uses more of the API.
const { View, Text, ScrollView, Image, FlatList } = require('react-native');

function layoutAnimation() {
  const chain = {};
  for (const method of [
    'duration',
    'delay',
    'springify',
    'damping',
    'stiffness',
    'easing',
    'reduceMotion',
    'withCallback',
  ]) {
    chain[method] = () => chain;
  }
  return chain;
}

const Animated = {
  View,
  Text,
  ScrollView,
  Image,
  FlatList,
  createAnimatedComponent: (component) => component,
};

module.exports = {
  __esModule: true,
  default: Animated,
  ...Animated,
  FadeIn: layoutAnimation(),
  FadeOut: layoutAnimation(),
  FadeInDown: layoutAnimation(),
  // Lou's updates' rolling count (2026-12-15).
  FadeInUp: layoutAnimation(),
  FadeOutUp: layoutAnimation(),
  FadeOutDown: layoutAnimation(),
  LayoutAnimationConfig: ({ children }) => children,
  LinearTransition: layoutAnimation(),
  ReduceMotion: { System: 'system', Always: 'always', Never: 'never' },
  // CSS-transition helpers (task 2.4): values are irrelevant in tests.
  cubicBezier: () => 'cubic-bezier',
  Easing: { bezier: () => (t) => t, linear: (t) => t },
  useReducedMotion: () => false,
  // Shared values (task 2.6): animations jump to their end value; styles are computed once.
  useSharedValue: (initial) => {
    const { useRef } = require('react');
    const ref = useRef(null);
    if (ref.current === null) {
      let value = initial;
      ref.current = {
        get: () => value,
        set: (next) => {
          value = next;
        },
        value,
      };
    }
    return ref.current;
  },
  useAnimatedStyle: (factory) => factory(),
  withTiming: (toValue) => toValue,
  withSpring: (toValue) => toValue,
  withDelay: (_delay, animation) => animation,
  withSequence: (...animations) => animations[animations.length - 1],
  // Looping indicators (the reader's opening line, 2026-12-03): one pass, then still.
  withRepeat: (animation) => animation,
  cancelAnimation: () => undefined,
  // Custom entering animations: a chainable no-op, like FadeIn.
  Keyframe: function Keyframe() {
    return layoutAnimation();
  },
  // Scroll-driven styles (home carousel, 2026-12-01): the scroll handler is a plain function, so
  // tests can fire `scroll`; interpolate is the real piecewise-linear maths, clamped.
  Extrapolation: { CLAMP: 'clamp', EXTEND: 'extend', IDENTITY: 'identity' },
  interpolate: (value, input, output) => {
    if (value <= input[0]) return output[0];
    for (let i = 1; i < input.length; i += 1) {
      if (value <= input[i]) {
        const t = (value - input[i - 1]) / (input[i] - input[i - 1]);
        return output[i - 1] + t * (output[i] - output[i - 1]);
      }
    }
    return output[output.length - 1];
  },
  useAnimatedScrollHandler: (handlers) => (event) => handlers.onScroll?.(event.nativeEvent),
};

import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useSignIn } from '@/features/auth/api/useSignIn';
import { authErrorMessage } from '@/lib/errors';
import { useTheme } from '@/theme';

/**
 * The signed-out entry point (SPEC §2). For now it holds a plain sign-in form so the guards and
 * the encrypted session can be checked end to end. Task 1.3 adds sign-up, email codes, forgot
 * password and full validation, and may move sign-in to its own screen.
 */
export function WelcomeScreen() {
  const { colors, spacing, radii, typography, minTouchTarget } = useTheme();
  const signIn = useSignIn();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [missing, setMissing] = useState(false);

  const submit = () => {
    if (email.trim() === '' || password === '') {
      setMissing(true);
      return;
    }
    setMissing(false);
    signIn.mutate({ email, password });
  };

  const message = missing
    ? 'Enter your email and password.'
    : signIn.isError
      ? authErrorMessage(signIn.error)
      : null;

  const inputStyle = [
    styles.input,
    typography.body,
    {
      minHeight: minTouchTarget,
      paddingHorizontal: spacing.md,
      borderRadius: radii.md,
      borderColor: colors.outline,
      backgroundColor: colors.surface,
      color: colors.text,
    },
  ];

  return (
    <SafeAreaView
      testID="welcome-screen"
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[styles.content, { padding: spacing.xl }]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={[styles.header, { gap: spacing.sm, marginBottom: spacing.xxl }]}>
            <Text
              accessibilityRole="header"
              style={[typography.display, { color: colors.heading }]}
            >
              Grow365
            </Text>
            <Text style={[typography.body, styles.centered, { color: colors.textMuted }]}>
              Following Jesus Every Day
            </Text>
            <View
              style={[styles.accentBar, { backgroundColor: colors.accent, marginTop: spacing.sm }]}
            />
          </View>

          <View style={{ gap: spacing.md }}>
            <Text style={[typography.heading, { color: colors.text }]}>Sign in</Text>
            <View style={{ gap: spacing.xs }}>
              <Text style={[typography.label, { color: colors.text }]}>Email</Text>
              <TextInput
                testID="sign-in-email"
                accessibilityLabel="Email"
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                keyboardType="email-address"
                textContentType="username"
                inputMode="email"
                returnKeyType="next"
                editable={!signIn.isPending}
                style={inputStyle}
              />
            </View>
            <View style={{ gap: spacing.xs }}>
              <Text style={[typography.label, { color: colors.text }]}>Password</Text>
              <TextInput
                testID="sign-in-password"
                accessibilityLabel="Password"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="current-password"
                textContentType="password"
                returnKeyType="go"
                onSubmitEditing={submit}
                editable={!signIn.isPending}
                style={inputStyle}
              />
            </View>

            {message !== null ? (
              <Text
                testID="sign-in-error"
                accessibilityRole="alert"
                accessibilityLiveRegion="polite"
                style={[typography.caption, { color: colors.textDanger }]}
              >
                {message}
              </Text>
            ) : null}

            <Pressable
              testID="sign-in-submit"
              accessibilityRole="button"
              accessibilityLabel="Sign in"
              accessibilityState={{ disabled: signIn.isPending, busy: signIn.isPending }}
              disabled={signIn.isPending}
              onPress={submit}
              style={({ pressed }) => [
                styles.button,
                {
                  minHeight: minTouchTarget,
                  borderRadius: radii.pill,
                  backgroundColor: colors.primary,
                  marginTop: spacing.sm,
                  opacity: pressed || signIn.isPending ? 0.8 : 1,
                },
              ]}
            >
              {signIn.isPending ? (
                <ActivityIndicator color={colors.onPrimary} />
              ) : (
                <Text style={[typography.label, { color: colors.onPrimary }]}>Sign in</Text>
              )}
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  header: {
    alignItems: 'center',
  },
  centered: {
    textAlign: 'center',
  },
  // Decorative brand accent under the tagline.
  accentBar: {
    width: 48,
    height: 4,
    borderRadius: 2,
  },
  input: {
    borderWidth: 1,
  },
  button: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

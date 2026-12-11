import * as AppleAuthentication from 'expo-apple-authentication';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { FormMessage } from '@/components/form/FormMessage';
import {
  appleSignInKind,
  isGoogleAvailable,
  useSocialSignIn,
  type SocialProvider,
} from '@/features/auth/api/socialSignIn';
import { requireEnv } from '@/lib/env';
import { socialSignInMessage } from '@/lib/errors';
import { fontFamilies, useTheme } from '@/theme';

const GOOGLE_LOGO = require('../../../../assets/images/brands/google-g.svg') as number;
const FACEBOOK_LOGO = require('../../../../assets/images/brands/facebook-white.svg') as number;
const APPLE_LOGO_WHITE = require('../../../../assets/images/brands/apple-white.svg') as number;
const APPLE_LOGO_BLACK = require('../../../../assets/images/brands/apple-black.svg') as number;

const LABELS: Record<SocialProvider, string> = {
  apple: 'Continue with Apple',
  google: 'Continue with Google',
  facebook: 'Continue with Facebook',
};

const LOGO_SIZE = 20;

/**
 * Continue with Apple, Google and Facebook (task 6.1), on Welcome and Sign in. Apple comes first:
 * Apple's own button on iPhones, and on Android a button drawn to Apple's rules (black on light
 * themes, white on dark) that opens Apple's page in the browser sheet. Google shows only when this
 * build has its client IDs. One sign-in at a time; closing a provider's sheet is not an error. The
 * route guards take over once Supabase reports the session.
 */
export function SocialSignInButtons({ testID }: { testID: string }) {
  const { colors, spacing, radii, typography, minTouchTarget, scheme } = useTheme();
  const signIn = useSocialSignIn();
  const [apple, setApple] = useState<'native' | 'browser' | null>(null);
  const google = isGoogleAvailable(requireEnv(), Platform.OS);

  useEffect(() => {
    let live = true;
    void appleSignInKind(Platform.OS).then((kind) => {
      if (live) setApple(kind);
    });
    return () => {
      live = false;
    };
  }, []);

  const pending = signIn.isPending ? signIn.variables : null;
  const start = (provider: SocialProvider) => {
    if (!signIn.isPending) signIn.mutate(provider);
  };
  const failed = signIn.isError && signIn.variables ? signIn.variables : null;

  const providerButton = (
    provider: SocialProvider,
    fill: string,
    ink: string,
    logo: number,
    outline?: string,
  ) => (
    <Pressable
      testID={`${testID}-${provider}`}
      accessibilityRole="button"
      accessibilityLabel={LABELS[provider]}
      accessibilityState={{ disabled: signIn.isPending, busy: pending === provider }}
      disabled={signIn.isPending}
      onPress={() => start(provider)}
      style={({ pressed }) => [
        styles.button,
        {
          minHeight: minTouchTarget + spacing.xxs,
          borderRadius: radii.lg - spacing.xxs,
          paddingHorizontal: spacing.xl,
          backgroundColor: fill,
          opacity: pressed ? 0.85 : signIn.isPending && pending !== provider ? 0.55 : 1,
        },
        outline ? { borderWidth: 1, borderColor: outline } : null,
      ]}
    >
      <Image
        source={logo}
        style={[styles.logo, { left: spacing.xl }]}
        contentFit="contain"
        accessible={false}
      />
      {pending === provider ? (
        <ActivityIndicator color={ink} />
      ) : (
        <Text
          style={[
            typography.label,
            styles.label,
            { fontFamily: fontFamilies.semiBold, letterSpacing: 0.2 },
            { color: ink, marginHorizontal: LOGO_SIZE + spacing.sm },
          ]}
        >
          {LABELS[provider]}
        </Text>
      )}
    </Pressable>
  );

  return (
    <View style={{ gap: spacing.md }}>
      {apple === 'browser'
        ? providerButton(
            'apple',
            colors.appleButton,
            colors.onAppleButton,
            scheme === 'dark' ? APPLE_LOGO_BLACK : APPLE_LOGO_WHITE,
          )
        : null}
      {apple === 'native' ? (
        <AppleAuthentication.AppleAuthenticationButton
          testID={`${testID}-apple`}
          accessibilityLabel={LABELS.apple}
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={
            scheme === 'dark'
              ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
              : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
          }
          cornerRadius={radii.lg - spacing.xxs}
          style={{ height: minTouchTarget + spacing.xxs, opacity: signIn.isPending ? 0.55 : 1 }}
          onPress={() => start('apple')}
        />
      ) : null}
      {google
        ? providerButton(
            'google',
            colors.googleButton,
            colors.onGoogleButton,
            GOOGLE_LOGO,
            colors.googleButtonOutline,
          )
        : null}
      {providerButton('facebook', colors.facebookButton, colors.onFacebookButton, FACEBOOK_LOGO)}
      <FormMessage
        testID={`${testID}-error`}
        message={failed ? socialSignInMessage(failed, signIn.error) : null}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  logo: {
    position: 'absolute',
    width: LOGO_SIZE,
    height: LOGO_SIZE,
  },
  label: {
    textAlign: 'center',
  },
});

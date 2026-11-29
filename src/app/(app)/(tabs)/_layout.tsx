import { NativeTabs } from 'expo-router/native-tabs';

import { fontFamilies, useTheme } from '@/theme';

/**
 * The signed-in tabs (SPEC §2): Home, Journal, Profile. Groups joins in Phase 4 (4.2); no tab
 * shows before it does something. The platform's own tab bar (decided with the human,
 * 2026-11-29): Material 3 on Android, the system bar on iOS (Liquid Glass on iOS 26, which
 * draws its own background). Brand colours and Lexend where the platform allows them.
 */
export default function TabsLayout() {
  const { colors } = useTheme();
  const contentStyle = { backgroundColor: colors.background };
  return (
    <NativeTabs
      backgroundColor={colors.background}
      tintColor={colors.link}
      iconColor={{ default: colors.textMuted, selected: colors.link }}
      indicatorColor={colors.surface}
      labelStyle={{
        default: { fontFamily: fontFamilies.regular, color: colors.textMuted },
        selected: { fontFamily: fontFamilies.medium, color: colors.link },
      }}
    >
      <NativeTabs.Trigger name="index" contentStyle={contentStyle}>
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md="home" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="journal" contentStyle={contentStyle}>
        <NativeTabs.Trigger.Label>Journal</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'book', selected: 'book.fill' }} md="menu_book" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="profile" contentStyle={contentStyle}>
        <NativeTabs.Trigger.Label>Profile</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }}
          md="account_circle"
        />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}

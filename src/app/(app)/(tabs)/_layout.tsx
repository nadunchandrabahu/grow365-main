import { NativeTabs } from 'expo-router/native-tabs';

import { InviteOpener } from '@/features/groups/components/InviteOpener';
import { fontFamilies, useTheme } from '@/theme';

/**
 * The signed-in tabs (SPEC §2): Home, Journal, Groups (task 4.2), Profile. The platform's own tab bar (decided with the human,
 * 2026-11-29): Material 3 on Android, the system bar on iOS (Liquid Glass on iOS 26, which
 * draws its own background). Brand colours and Lexend where the platform allows them.
 * InviteOpener (task 6.1d) opens a group invite link once the tabs are up.
 */
export default function TabsLayout() {
  const { colors } = useTheme();
  const contentStyle = { backgroundColor: colors.background };
  return (
    <>
      <InviteOpener />
      <NativeTabs
        backgroundColor={colors.background}
        tintColor={colors.link}
        iconColor={{ default: colors.textMuted, selected: colors.link }}
        indicatorColor={colors.surface}
        // Four tabs: Material would otherwise label only the selected one (Android).
        labelVisibilityMode="labeled"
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
        <NativeTabs.Trigger name="groups" contentStyle={contentStyle}>
          <NativeTabs.Trigger.Label>Groups</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            sf={{ default: 'person.3', selected: 'person.3.fill' }}
            md="groups"
          />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="profile" contentStyle={contentStyle}>
          <NativeTabs.Trigger.Label>Profile</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }}
            md="account_circle"
          />
        </NativeTabs.Trigger>
      </NativeTabs>
    </>
  );
}

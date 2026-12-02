import { useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/form/Button';
import { FormMessage } from '@/components/form/FormMessage';
import { managesGroup, useGroup, useMyGroups, type Group } from '@/features/groups/api/groups';
import { GroupThumb } from '@/features/groups/components/GroupPicture';
import { groupIdParam } from '@/features/groups/components/GroupScreen';
import { ICONS } from '@/features/groups/components/InfoList';
import { QrCode } from '@/features/groups/components/QrCode';
import { appScheme, inviteUrl } from '@/features/groups/lib/invite';
import { isOfflineError } from '@/lib/errors';
import { useTheme } from '@/theme';

/** The code's card fades in once, so it doesn't pop; instant with Reduce Motion. */
const CARD_IN = FadeIn.duration(220).reduceMotion(ReduceMotion.System);

/** Big enough to scan from arm's length, small enough to leave room for the words. */
const QR_MAX = 280;

/** The text people see in the share sheet, ending with the link. */
export function inviteMessage(groupName: string, url: string): string {
  return `Join “${groupName}” on Grow365. Open this link on a phone with the Grow365 app: ${url}`;
}

/**
 * Invite people (task 6.1d): the group's QR code and its link, for the owner and admins. Someone
 * with Grow365 scans the code from Groups → Scan QR code, or opens the shared link; both open the
 * group's page, where Join still asks for the password on locked groups. Links are app-only
 * (`<scheme>://invite/<id>`) for now: they open in Grow365, not in a web browser.
 */
export function InviteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = groupIdParam(id);
  const { colors, spacing } = useTheme();
  const group = useGroup(groupId ?? '', groupId !== null);
  const mine = useMyGroups();
  const role = mine.data?.find((g) => g.id === groupId)?.role ?? null;

  if (groupId === null || group.data === null) {
    return <Notice text="This group no longer exists." />;
  }
  if (group.isError || mine.isError) {
    const error = group.error ?? mine.error;
    return (
      <Notice
        text={
          isOfflineError(error)
            ? 'You’re offline. Connect to the internet to invite people.'
            : 'We couldn’t load this group. Go back and try again.'
        }
      />
    );
  }
  if (!group.data || !mine.data) {
    return (
      <SafeAreaView
        testID="group-invite-screen"
        edges={['bottom', 'left', 'right']}
        style={[styles.fill, styles.centered, { backgroundColor: colors.background }]}
      >
        <ActivityIndicator accessibilityLabel="Loading the invite" color={colors.primary} />
      </SafeAreaView>
    );
  }
  if (!managesGroup(role)) {
    return <Notice text="Only the group’s owner and admins can invite people." />;
  }
  const scheme = appScheme();
  if (scheme === null) {
    return <Notice text="Invites aren’t available in this version of the app." />;
  }
  return (
    <SafeAreaView
      testID="group-invite-screen"
      edges={['bottom', 'left', 'right']}
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      <ScrollView
        contentContainerStyle={{
          padding: spacing.xl,
          paddingTop: spacing.md,
          gap: spacing.xl,
        }}
      >
        <Invite group={group.data} url={inviteUrl(scheme, group.data.id)} />
      </ScrollView>
    </SafeAreaView>
  );
}

function Invite({ group, url }: { group: Group; url: string }) {
  const { colors, spacing, radii, typography } = useTheme();
  const { width } = useWindowDimensions();
  const [shareFailed, setShareFailed] = useState(false);
  const cardPadding = spacing.xl;
  const qrSize = Math.min(QR_MAX, width - spacing.xl * 2 - cardPadding * 2);

  const share = async () => {
    setShareFailed(false);
    try {
      await Share.share({ message: inviteMessage(group.name, url) });
    } catch {
      setShareFailed(true);
    }
  };

  return (
    <>
      <View style={{ gap: spacing.xs }}>
        <Text accessibilityRole="header" style={[typography.title, { color: colors.heading }]}>
          Invite people
        </Text>
        <Text style={[typography.body, { color: colors.textMuted }]}>
          Show this code to someone with Grow365, or send them the link.
        </Text>
      </View>

      <Animated.View
        entering={CARD_IN}
        style={[
          styles.card,
          {
            padding: cardPadding,
            gap: spacing.lg,
            borderRadius: radii.xl,
            backgroundColor: colors.surface,
            borderColor: colors.border,
          },
        ]}
      >
        <View style={[styles.qrFrame, { borderRadius: radii.md }]}>
          <QrCode
            testID="group-invite-qr"
            value={url}
            size={qrSize}
            accessibilityLabel={`QR code to open ${group.name} in Grow365`}
          />
        </View>
        <View style={[styles.groupLine, { gap: spacing.sm }]}>
          <GroupThumb name={group.name} url={group.imageUrl} size={32} />
          <Text
            numberOfLines={2}
            style={[typography.heading, styles.shrink, { color: colors.heading }]}
          >
            {group.name}
          </Text>
        </View>
      </Animated.View>

      <View style={{ gap: spacing.md }}>
        <Fact icon={ICONS.scan}>On their phone: Groups, then Scan QR code.</Fact>
        <Fact icon={group.hasPassword ? ICONS.lock : ICONS.openGroup} testID="group-invite-access">
          {group.hasPassword
            ? 'They’ll still need the group’s password to join.'
            : 'Your group is open, so anyone with the code or link can join.'}
        </Fact>
        <Fact icon={ICONS.share}>
          The link opens in the Grow365 app, so they need the app on their phone.
        </Fact>
      </View>

      <Button
        testID="group-invite-share"
        label="Share invite link"
        accessibilityLabel={`Share an invite link to ${group.name}`}
        onPress={() => void share()}
      />
      <FormMessage
        testID="group-invite-error"
        message={shareFailed ? 'The share sheet didn’t open. Try again.' : null}
      />
    </>
  );
}

function Fact({
  icon,
  children,
  testID,
}: {
  icon: (typeof ICONS)[keyof typeof ICONS];
  children: string;
  testID?: string;
}) {
  const { colors, spacing, typography } = useTheme();
  return (
    <View style={[styles.fact, { gap: spacing.md }]}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{ paddingTop: spacing.xxs }}
      >
        <SymbolView name={icon} size={18} tintColor={colors.icon} />
      </View>
      <Text testID={testID} style={[typography.body, styles.shrink, { color: colors.text }]}>
        {children}
      </Text>
    </View>
  );
}

function Notice({ text }: { text: string }) {
  const { colors, spacing, typography } = useTheme();
  return (
    <SafeAreaView
      testID="group-invite-screen"
      edges={['bottom', 'left', 'right']}
      style={[styles.fill, { backgroundColor: colors.background, padding: spacing.xl }]}
    >
      <Text accessibilityRole="alert" style={[typography.body, { color: colors.text }]}>
        {text}
      </Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  centered: { alignItems: 'center', justifyContent: 'center' },
  card: { alignItems: 'center', borderWidth: StyleSheet.hairlineWidth },
  qrFrame: { overflow: 'hidden' },
  groupLine: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    justifyContent: 'center',
  },
  fact: { flexDirection: 'row', alignItems: 'flex-start' },
  shrink: { flexShrink: 1 },
});

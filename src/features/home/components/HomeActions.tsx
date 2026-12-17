import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { JOURNAL_HREF, useJournalView } from '@/features/journal/lib/journalView';
import { PracticeChip } from '@/features/practice/components/PracticeChip';
import { PROFILE_HREF } from '@/features/profile/routes';
import { STREAK_HREF } from '@/features/streak/routes';
import { StreakChip } from '@/features/streak/components/StreakChip';
import { useTheme, withAlpha } from '@/theme';

/** How far the photo sits inside the bar's round end. */
const PHOTO_INSET = 4;

/**
 * Home's header bar (6.1ai, the human's request, 2026-12-17): the "I did it" count, the streak
 * and the person's photo as one rounded body, as tall as a touch target, with a faint line
 * between the parts so each reads as its own button. The count opens the journal's "Did it"s, as
 * Profile's count does (6.1al; it opened Lou's updates until then), the streak opens the streak
 * page, the photo opens Profile. A long press on the count or the streak says
 * what the number means (`onTip`).
 */
export function HomeActions({
  name,
  loadingName,
  avatarUrl,
  onTip,
}: {
  /** The person's name, for the initial when there's no photo ('' while it loads). */
  name: string;
  loadingName: boolean;
  avatarUrl: string | null;
  onTip: (text: string) => void;
}) {
  const { colors, scheme, minTouchTarget } = useTheme();
  const router = useRouter();
  const showDidIts = useJournalView((view) => view.showDidIts);
  return (
    <View
      testID="home-actions"
      style={[
        styles.bar,
        {
          height: minTouchTarget,
          borderRadius: minTouchTarget / 2,
          backgroundColor: colors.surface,
          borderColor: colors.border,
          // A soft lift on light themes; on dark ones the edge does it.
          boxShadow:
            scheme === 'dark' ? undefined : `0px 2px 10px ${withAlpha(colors.scrim, 0.08)}`,
        },
      ]}
    >
      <PracticeChip
        onPress={() => {
          showDidIts();
          router.navigate(JOURNAL_HREF);
        }}
        onTip={onTip}
      />
      <Divider />
      <StreakChip onPress={() => router.push(STREAK_HREF)} onTip={onTip} />
      <Divider />
      <ProfilePhoto name={name} loadingName={loadingName} avatarUrl={avatarUrl} />
    </View>
  );
}

/** The faint line between two parts of the bar. */
function Divider() {
  const { colors } = useTheme();
  return <View style={[styles.divider, { backgroundColor: colors.border }]} />;
}

/** The bar's round end: the person's photo (task 5.1), or their initial until they choose one. */
function ProfilePhoto({
  name,
  loadingName,
  avatarUrl,
}: {
  name: string;
  loadingName: boolean;
  avatarUrl: string | null;
}) {
  const { colors, typography, minTouchTarget } = useTheme();
  const router = useRouter();
  // Inside the bar's 1 pt edge, with a little room all round.
  const size = minTouchTarget - 2 - PHOTO_INSET * 2;
  return (
    <Pressable
      testID="home-profile-link"
      accessibilityRole="link"
      accessibilityLabel="Profile"
      onPress={() => router.push(PROFILE_HREF)}
      style={[styles.photoSegment, { paddingHorizontal: PHOTO_INSET }]}
    >
      {({ pressed }) => (
        <View
          style={[
            styles.photo,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: withAlpha(colors.primary, 0.12),
              opacity: pressed ? 0.7 : 1,
            },
          ]}
        >
          {avatarUrl ? (
            <Image
              testID="home-profile-photo"
              source={{ uri: avatarUrl }}
              style={styles.fill}
              contentFit="cover"
              accessibilityElementsHidden
              importantForAccessibility="no"
            />
          ) : loadingName ? null : (
            <Text maxFontSizeMultiplier={1.2} style={[typography.label, { color: colors.heading }]}>
              {(name[0] ?? 'G').toUpperCase()}
            </Text>
          )}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { width: '100%', height: '100%' },
  bar: { flexDirection: 'row', alignItems: 'center', borderWidth: 1 },
  divider: { width: 1, height: '46%', borderRadius: 1 },
  photoSegment: { alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  photo: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});

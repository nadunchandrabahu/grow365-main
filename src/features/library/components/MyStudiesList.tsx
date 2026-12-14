import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Icon } from '@/components/Icon';
import { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Button } from '@/components/form/Button';
import { type RowIcon } from '@/components/InfoList';
import { Notice } from '@/components/Notice';
import { useMyLibrary, type LibraryStudy } from '@/features/library/api/library';
import { formatStudyDate } from '@/lib/dates';
import { specialName } from '@/lib/specials';
import { isOfflineError } from '@/lib/errors';
import { EMPTY_ICONS, EmptyMark } from '@/components/EmptyMark';
import { useTheme } from '@/theme';

type Reason = { text: string; icon: RowIcon };

/** Why the study is kept, each with its icon (redesign, 2026-12-03: shown as small chips). */
export function keptReasons(study: LibraryStudy): Reason[] {
  const reasons: Reason[] = [];
  if (study.bookmarked) {
    reasons.push({ text: 'Bookmarked', icon: { ios: 'bookmark.fill', android: 'bookmark' } });
  }
  if (study.journalCount > 0) {
    reasons.push({
      text: `${study.journalCount} journal ${study.journalCount === 1 ? 'entry' : 'entries'}`,
      icon: { ios: 'square.and.pencil', android: 'edit_note' },
    });
  }
  if (study.postCount > 0) {
    reasons.push({
      text: `${study.postCount} group ${study.postCount === 1 ? 'post' : 'posts'}`,
      icon: { ios: 'bubble.left.and.bubble.right', android: 'forum' },
    });
  }
  return reasons;
}

/** "Bookmarked", "2 journal entries": why the study is kept, in plain words. */
export function keptBecause(study: LibraryStudy): string[] {
  const reasons: string[] = [];
  if (study.bookmarked) reasons.push('Bookmarked');
  if (study.journalCount > 0) {
    reasons.push(`${study.journalCount} journal ${study.journalCount === 1 ? 'entry' : 'entries'}`);
  }
  if (study.postCount > 0) {
    reasons.push(`${study.postCount} group ${study.postCount === 1 ? 'post' : 'posts'}`);
  }
  return reasons;
}

/**
 * My Studies (task 3.3, R2): the Journal tab's second segment. Every study the person bookmarked
 * or wrote about, newest first, so it can be opened again after it leaves Home. The server
 * decides what opens (`accessible`); a study it doesn't open shows a lock instead (only once the
 * paywall exists, Phase 7). Loading, empty, error and offline states; pull to refresh.
 */
export function MyStudiesList() {
  const { colors, spacing, typography } = useTheme();
  const router = useRouter();
  const library = useMyLibrary();
  const [refreshing, setRefreshing] = useState(false);
  const offline = library.isError && isOfflineError(library.error);

  const refresh = async () => {
    setRefreshing(true);
    await library.refetch();
    setRefreshing(false);
  };

  if (!library.data) {
    if (library.isPending) {
      return (
        <View
          accessible
          accessibilityLabel="Loading your studies"
          style={[styles.fill, styles.centered]}
        >
          <ActivityIndicator color={colors.primary} />
        </View>
      );
    }
    return (
      <View style={[styles.fill, styles.centered, { padding: spacing.xl, gap: spacing.lg }]}>
        <Text
          accessibilityRole="alert"
          style={[typography.body, styles.centeredText, { color: colors.text }]}
        >
          {offline
            ? 'You’re offline. Connect to the internet to see your studies.'
            : 'We couldn’t load your studies.'}
        </Text>
        <Button
          testID="library-retry"
          variant="secondary"
          label="Try again"
          onPress={() => void library.refetch()}
        />
      </View>
    );
  }

  return (
    <FlatList
      testID="library-list"
      data={library.data}
      keyExtractor={(study) => study.id}
      contentContainerStyle={[
        styles.grow,
        { paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: spacing.xxl },
      ]}
      ListHeaderComponent={
        library.isError ? (
          <Notice
            style={{ marginBottom: spacing.md }}
            text={
              offline
                ? 'You’re offline. Showing the studies loaded earlier.'
                : 'We couldn’t refresh. Showing the studies loaded earlier.'
            }
          />
        ) : undefined
      }
      ItemSeparatorComponent={() => (
        <View style={[styles.separator, { backgroundColor: colors.border }]} />
      )}
      renderItem={({ item, index }) => (
        <StudyRow
          study={item}
          index={index}
          onOpen={() => router.push({ pathname: '/study/[id]', params: { id: item.id } })}
        />
      )}
      ListEmptyComponent={<EmptyLibrary />}
      refreshControl={
        <RefreshControl
          testID="library-refresh"
          refreshing={refreshing}
          onRefresh={() => void refresh()}
          tintColor={colors.primary}
          colors={[colors.primary]}
          progressBackgroundColor={colors.surface}
        />
      }
    />
  );
}

function StudyRow({
  study,
  index,
  onOpen,
}: {
  study: LibraryStudy;
  index: number;
  onOpen: () => void;
}) {
  const { colors, spacing, radii, typography } = useTheme();
  // A special says which (6.1g): "Christmas special, Friday 25 December".
  const date = study.specialLabel
    ? `${specialName(study.specialLabel)}, ${formatStudyDate(study.date)}`
    : formatStudyDate(study.date);
  const reasons = keptBecause(study);
  const chips = keptReasons(study);
  const locked = !study.accessible;
  return (
    <Pressable
      testID={`library-study-${index}`}
      accessibilityRole="button"
      accessibilityLabel={`${study.title}, ${date}. ${reasons.join(', ')}${locked ? '. Locked' : ''}`}
      accessibilityHint={locked ? undefined : 'Opens the study'}
      accessibilityState={{ disabled: locked }}
      disabled={locked}
      onPress={onOpen}
      style={({ pressed }) => [
        styles.row,
        { paddingVertical: spacing.md, gap: spacing.md, opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <View
        style={[
          styles.cover,
          {
            borderRadius: radii.sm,
            backgroundColor: colors.surface,
            borderColor: colors.border,
            opacity: locked ? 0.5 : 1,
          },
        ]}
      >
        {study.coverUrl ? (
          <Image
            source={{ uri: study.coverUrl }}
            style={styles.fill}
            contentFit="cover"
            accessibilityIgnoresInvertColors
          />
        ) : (
          // No cover: the brand panel with a book, as on Home's cards.
          <View
            style={[
              styles.fill,
              styles.centered,
              {
                backgroundColor: colors.brandPanel,
                backgroundImage: `linear-gradient(160deg, ${colors.brandPanel} 0%, ${colors.scrim} 100%)`,
              },
            ]}
          >
            <Icon
              name={{ ios: 'book.fill', android: 'menu_book' }}
              size={20}
              tintColor={colors.onScrim}
            />
          </View>
        )}
      </View>
      <View style={[styles.fill, { gap: spacing.xxs }]}>
        <Text
          numberOfLines={2}
          style={[typography.label, { color: locked ? colors.textMuted : colors.heading }]}
        >
          {study.title}
        </Text>
        <Text style={[typography.caption, { color: colors.textMuted }]}>{date}</Text>
        {chips.length > 0 ? (
          <View style={[styles.chips, { gap: spacing.xs, marginTop: spacing.xxs }]}>
            {chips.map((chip) => (
              <View
                key={chip.text}
                style={[
                  styles.chip,
                  {
                    gap: spacing.xxs,
                    paddingHorizontal: spacing.sm,
                    paddingVertical: spacing.xxs,
                    borderRadius: radii.pill,
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Icon name={chip.icon} size={12} tintColor={colors.icon} />
                <Text style={[typography.caption, { color: colors.text }]}>{chip.text}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>
      {locked ? (
        <View testID={`library-study-${index}-locked`} style={styles.lock}>
          <Icon
            name={{ ios: 'lock.fill', android: 'lock' }}
            size={20}
            tintColor={colors.textMuted}
            fallback={<Text style={[typography.caption, { color: colors.textMuted }]}>Locked</Text>}
          />
        </View>
      ) : null}
    </Pressable>
  );
}

function EmptyLibrary() {
  const { colors, spacing, typography } = useTheme();
  return (
    <View
      testID="library-empty"
      style={[styles.fill, { paddingTop: spacing.xxl, gap: spacing.lg, maxWidth: 420 }]}
    >
      <EmptyMark icon={EMPTY_ICONS.bookmark} />
      <Text style={[typography.heading, { color: colors.heading }]}>
        Keep a study to come back to
      </Text>
      <Text style={[typography.body, { color: colors.text }]}>
        Bookmark a study in the reader, or write a journal entry about it. It stays here, and you
        can open it again after it leaves Home.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flexGrow: 1 },
  centered: { alignItems: 'center', justifyContent: 'center' },
  centeredText: { textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  // A small portrait of the study's cover (covers are 3:4).
  cover: {
    width: 56,
    aspectRatio: 3 / 4,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  lock: { width: 28, alignItems: 'center' },
  separator: { height: StyleSheet.hairlineWidth },
});

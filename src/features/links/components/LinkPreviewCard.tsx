import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/Icon';
import type { LinkPreview } from '@/features/links/api/linkPreviews';
import { linkHost, openLink } from '@/features/links/lib/openLink';
import { useTheme } from '@/theme';

/**
 * A web page's card in Lou's updates (the human's request, 2026-12-15): its picture across the
 * top (the 1.91 : 1 shape pages make them for), then the site, title and a line or two of what it
 * says. One tap opens the page in the in-app browser.
 */
export function LinkPreviewCard({ preview, testID }: { preview: LinkPreview; testID: string }) {
  const { colors, spacing, radii, typography } = useTheme();
  const site = preview.siteName ?? linkHost(preview.url);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="link"
      accessibilityLabel={`Open ${preview.title ?? site}, from ${linkHost(preview.url)}`}
      onPress={() => openLink(preview.url)}
      style={({ pressed }) => [
        styles.card,
        {
          borderRadius: radii.lg,
          borderColor: colors.border,
          backgroundColor: colors.surface,
          opacity: pressed ? 0.85 : 1,
          transform: [{ scale: pressed ? 0.99 : 1 }],
        },
      ]}
    >
      {preview.imageUrl ? (
        <Image
          testID={`${testID}-image`}
          source={{ uri: preview.imageUrl }}
          style={[styles.image, { backgroundColor: colors.border }]}
          contentFit="cover"
          transition={150}
          accessible={false}
        />
      ) : null}
      <View style={{ padding: spacing.md, gap: spacing.xxs }}>
        <View style={[styles.row, { gap: spacing.xs }]}>
          <Icon
            name={{ ios: 'globe', android: 'public' }}
            size={14}
            tintColor={colors.textMuted}
            fallback={null}
          />
          <Text
            numberOfLines={1}
            style={[typography.caption, styles.shrink, { color: colors.textMuted }]}
          >
            {site}
          </Text>
        </View>
        {preview.title ? (
          <Text numberOfLines={2} style={[typography.label, { color: colors.text }]}>
            {preview.title}
          </Text>
        ) : null}
        {preview.description ? (
          <Text numberOfLines={2} style={[typography.caption, { color: colors.textMuted }]}>
            {preview.description}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

/** Where a card will be while its preview loads (same shape, no words). */
export function LinkPreviewSkeleton({ testID, label }: { testID: string; label?: string }) {
  const { colors, spacing, radii, typography } = useTheme();
  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={label ?? 'Loading the link’s preview'}
      style={[
        styles.card,
        { borderRadius: radii.lg, borderColor: colors.border, backgroundColor: colors.surface },
      ]}
    >
      <View style={[styles.image, { backgroundColor: colors.border, opacity: 0.5 }]} />
      <View style={{ padding: spacing.md, gap: spacing.sm }}>
        {label ? (
          <Text style={[typography.caption, { color: colors.textMuted }]}>{label}</Text>
        ) : null}
        <View style={[styles.bar, { backgroundColor: colors.border, width: '70%' }]} />
        <View style={[styles.bar, { backgroundColor: colors.border, width: '45%' }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  image: { width: '100%', aspectRatio: 1.91 },
  row: { flexDirection: 'row', alignItems: 'center' },
  shrink: { flexShrink: 1 },
  bar: { height: 10, borderRadius: 5 },
});

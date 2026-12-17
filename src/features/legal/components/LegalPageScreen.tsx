import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Fragment, useRef } from 'react';
import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EmptyMark } from '@/components/EmptyMark';
import { InfoCard, InfoRow, SectionHeading, type RowIcon } from '@/components/InfoList';
import { Button } from '@/components/form/Button';
import {
  CONTENTS_MIN_SECTIONS,
  LEGAL_SLUGS,
  findLegalPage,
  legalLinkTarget,
  legalPath,
  legalSections,
} from '@/features/legal/lib/pages';
import type { LegalBlock, LegalSlug, LegalSpan } from '@/features/legal/lib/types';
import { LEGAL_PAGES } from '@/features/legal/pages.generated';
import { SUPPORT_EMAIL } from '@/lib/links';
import { fontFamilies, useTheme, withAlpha } from '@/theme';

const PAGE_ICONS = {
  privacy: { ios: 'hand.raised', android: 'privacy_tip' },
  terms: { ios: 'doc.text', android: 'description' },
  faq: { ios: 'text.bubble', android: 'quiz' },
  support: { ios: 'questionmark.circle', android: 'help' },
  'delete-account': { ios: 'person.crop.circle.badge.xmark', android: 'person_remove' },
  'child-safety': { ios: 'checkmark.shield', android: 'verified_user' },
} as const satisfies Record<LegalSlug, RowIcon>;

const EMAIL_ICON = { ios: 'envelope', android: 'mail' } as const satisfies RowIcon;

/** "legal name to be confirmed", read the same way by screen readers. */
const GAP_HINT = 'To be confirmed by the ministry';

/**
 * A legal page built into the app (Privacy Policy, Terms of Use, Help and contact, Delete your
 * account, Child Safety Standards): the human's request, 2026-12-17, so the pages open in every
 * build before they're on the ministry's website. The text comes from docs/legal/*.md through
 * `npm run legal:build`; nothing is fetched, so there's no loading or offline state. Spots the
 * ministry still has to fill in (its legal name, address, governing law, the date) are marked.
 * Links open the other pages here, web pages in the in-app browser and email in the mail app.
 */
export function LegalPageScreen({ slug }: { slug: unknown }) {
  const router = useRouter();
  const { colors, spacing, typography, radii, minTouchTarget } = useTheme();
  const reduceMotion = useReducedMotion();
  const scroll = useRef<ScrollViewInstance>(null);
  // Where each section's heading sits within the text, and where the text starts on the page.
  const sectionY = useRef(new Map<string, number>());
  const textTop = useRef(0);
  const page = findLegalPage(slug);

  if (page === null) {
    return (
      <SafeAreaView
        testID="legal-not-found"
        edges={['bottom', 'left', 'right']}
        style={[styles.fill, styles.centre, { padding: spacing.xl, gap: spacing.lg }]}
      >
        <EmptyMark icon={PAGE_ICONS.terms} />
        <Text
          accessibilityRole="header"
          style={[typography.title, styles.centredText, { color: colors.heading }]}
        >
          Page not found
        </Text>
        <Text style={[typography.body, styles.centredText, { color: colors.textMuted }]}>
          This page isn’t in the app. Our policies are listed in Profile.
        </Text>
        <Button testID="legal-not-found-back" label="Go back" onPress={() => router.back()} />
      </SafeAreaView>
    );
  }

  const openLink = (href: string) => {
    const target = legalLinkTarget(href);
    if (target === null) return;
    if (target.kind === 'page') router.push(legalPath(target.slug));
    else if (target.kind === 'web') void WebBrowser.openBrowserAsync(target.url);
    // No mail app (an emulator, or none set up): nothing to open, and the address is on screen.
    else void Linking.openURL(target.url).catch(() => undefined);
  };

  const spans = (items: LegalSpan[]) =>
    items.map((span, index) => {
      if (span.strong) {
        return (
          <Text key={index} style={styles.strong}>
            {span.text}
          </Text>
        );
      }
      if (span.gap) {
        return (
          <Text
            key={index}
            accessibilityHint={GAP_HINT}
            style={{
              backgroundColor: withAlpha(colors.accent, 0.22),
              color: colors.text,
              textDecorationLine: 'underline',
              textDecorationStyle: 'dashed',
              textDecorationColor: colors.accent,
            }}
          >
            {span.text}
          </Text>
        );
      }
      if (span.href !== undefined) {
        const href = span.href;
        return (
          <Text
            key={index}
            accessibilityRole="link"
            onPress={() => openLink(href)}
            style={[styles.link, { color: colors.link }]}
          >
            {span.text}
          </Text>
        );
      }
      return <Fragment key={index}>{span.text}</Fragment>;
    });

  const block = (item: LegalBlock, index: number) => {
    if (item.type === 'heading') {
      return (
        <Text
          key={index}
          testID={`legal-section-${item.id}`}
          accessibilityRole="header"
          onLayout={(event) => sectionY.current.set(item.id, event.nativeEvent.layout.y)}
          style={[
            item.level === 2 ? typography.title : typography.heading,
            {
              color: colors.heading,
              marginTop: item.level === 2 ? spacing.xxl : spacing.lg,
              marginBottom: spacing.sm,
            },
          ]}
        >
          {item.text}
        </Text>
      );
    }
    if (item.type === 'paragraph') {
      return (
        <Text
          key={index}
          selectable
          style={[typography.body, { color: colors.text, marginBottom: spacing.md }]}
        >
          {spans(item.spans)}
        </Text>
      );
    }
    return (
      <View key={index} style={{ gap: spacing.sm, marginBottom: spacing.md }}>
        {item.items.map((entry, entryIndex) => (
          <View key={entryIndex} style={[styles.bulletRow, { gap: spacing.md }]}>
            <View
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={[
                styles.bullet,
                { backgroundColor: colors.accent, marginTop: typography.body.lineHeight / 2 - 3 },
              ]}
            />
            <Text selectable style={[typography.body, styles.fill, { color: colors.text }]}>
              {spans(entry)}
            </Text>
          </View>
        ))}
      </View>
    );
  };

  const sections = legalSections(page);
  const showContents = sections.length >= CONTENTS_MIN_SECTIONS;
  const jumpTo = (id: string) => {
    const y = sectionY.current.get(id);
    if (y === undefined) return;
    scroll.current?.scrollTo({ y: textTop.current + y - spacing.md, animated: !reduceMotion });
  };
  const others = LEGAL_SLUGS.filter((other) => other !== page.slug);

  return (
    <SafeAreaView
      testID={`legal-page-${page.slug}`}
      edges={['bottom', 'left', 'right']}
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      <ScrollView
        ref={scroll}
        testID="legal-scroll"
        contentContainerStyle={{
          paddingHorizontal: spacing.xl,
          paddingTop: spacing.sm,
          paddingBottom: spacing.xxxl,
        }}
      >
        <Text accessibilityRole="header" style={[typography.display, { color: colors.heading }]}>
          {page.title}
        </Text>
        {page.effective ? (
          <Text
            testID="legal-effective"
            style={[typography.caption, { color: colors.textMuted, marginTop: spacing.xs }]}
          >
            Effective {spans(page.effective)}
          </Text>
        ) : null}

        {page.summary ? (
          <View
            testID="legal-summary"
            style={[
              styles.summary,
              {
                marginTop: spacing.xl,
                padding: spacing.lg,
                paddingLeft: spacing.lg + spacing.xs,
                borderRadius: radii.lg,
                borderColor: colors.border,
                borderLeftColor: colors.accent,
                backgroundColor: colors.surface,
              },
            ]}
          >
            <Text selectable style={[typography.body, { color: colors.text }]}>
              {spans(page.summary)}
            </Text>
          </View>
        ) : null}

        {showContents ? (
          <View
            testID="legal-contents"
            style={[
              styles.contents,
              { marginTop: spacing.xl, paddingVertical: spacing.sm, borderColor: colors.border },
            ]}
          >
            <Text style={[typography.label, { color: colors.textMuted, marginBottom: spacing.xs }]}>
              On this page
            </Text>
            {sections.map((section) => (
              <Pressable
                key={section.id}
                testID={`legal-contents-${section.id}`}
                accessibilityRole="button"
                accessibilityLabel={`Go to ${section.text}`}
                onPress={() => jumpTo(section.id)}
                style={({ pressed }) => [
                  styles.contentsRow,
                  { minHeight: minTouchTarget, opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <Text style={[typography.body, styles.link, { color: colors.link }]}>
                  {section.text}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        <View
          testID="legal-text"
          onLayout={(event) => {
            textTop.current = event.nativeEvent.layout.y;
          }}
          style={{ marginTop: showContents ? 0 : spacing.lg }}
        >
          {page.blocks.map(block)}
        </View>

        <View style={{ marginTop: spacing.xxl, gap: spacing.sm }}>
          <SectionHeading title="More from Grow365" />
          <InfoCard testID="legal-more">
            {others.map((other) => (
              <InfoRow
                key={other}
                testID={`legal-open-${other}`}
                icon={PAGE_ICONS[other]}
                label={LEGAL_PAGES.find((item) => item.slug === other)?.title ?? other}
                accessibilityRole="link"
                onPress={() => router.push(legalPath(other))}
              />
            ))}
            <InfoRow
              testID="legal-email"
              icon={EMAIL_ICON}
              label={`Email ${SUPPORT_EMAIL}`}
              accessibilityRole="link"
              accessibilityHint="Opens your mail app"
              chevron={false}
              onPress={() => openLink(`mailto:${SUPPORT_EMAIL}`)}
            />
          </InfoCard>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  centre: { alignItems: 'center', justifyContent: 'center' },
  centredText: { textAlign: 'center' },
  strong: { fontFamily: fontFamilies.semiBold },
  link: { textDecorationLine: 'underline' },
  summary: { borderWidth: StyleSheet.hairlineWidth, borderLeftWidth: 4 },
  contents: { borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth },
  contentsRow: { justifyContent: 'center' },
  bulletRow: { flexDirection: 'row', alignItems: 'flex-start' },
  bullet: { width: 6, height: 6, borderRadius: 3 },
});

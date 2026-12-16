import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/form/Button';
import { FormMessage } from '@/components/form/FormMessage';
import { TextField } from '@/components/form/TextField';
import { AuthScreenLayout } from '@/features/auth/components/AuthScreenLayout';
import { useMyProfile } from '@/features/profile/api/profile';
import { useCloseAccount, useDeleteAccount } from '@/features/profile/api/useDeleteAccount';
import { PROFILE_HREF } from '@/features/profile/routes';
import { formatLongDate } from '@/lib/dates';
import { closeAccountErrorMessage, deleteAccountErrorMessage } from '@/lib/errors';
import { useTheme } from '@/theme';

/**
 * Profile → Delete account (tasks 1.5 and 6.1aa, SPEC R10; Apple 5.1.1(v), Google Play account
 * deletion). Two choices, said plainly:
 * - Close my account (the default): signed out everywhere, deleted after 30 days, restorable
 *   until then by signing in. Reversible, so one press.
 * - Delete everything now: immediate and permanent, so it asks for DELETE. Apple accepts a
 *   delayed deletion only alongside this.
 * A closed account (from the account-closed screen) sees only Delete everything now.
 */
const DELETED_ITEMS = [
  'Your profile and photo',
  'Your journal entries',
  'Your saved studies and reading history, including your streak',
  'Your group memberships, messages and questions',
];

const CLOSING_ITEMS = [
  'You’re signed out on every device',
  'Your posts and replies are hidden from your groups',
  'After 30 days, everything is deleted. We’ll email you a week before',
];

const CONFIRMATION_WORD = 'DELETE';

type Choice = 'close' | 'now';

const CHOICES: { value: Choice; title: string; detail: string }[] = [
  {
    value: 'close',
    title: 'Close my account',
    detail: 'Deleted after 30 days. Sign in before then to restore it, as you left it.',
  },
  {
    value: 'now',
    title: 'Delete everything now',
    detail: 'Deleted straight away. It can’t be undone.',
  },
];

export function DeleteAccountScreen() {
  const router = useRouter();
  const { colors, spacing, typography } = useTheme();
  const profile = useMyProfile();
  const closedUntil = profile.data?.closedUntil ?? null;
  const deleteAccount = useDeleteAccount();
  const closeAccount = useCloseAccount();
  const [picked, setPicked] = useState<Choice>('close');
  const [confirmation, setConfirmation] = useState('');
  const choice: Choice = closedUntil === null ? picked : 'now';
  const confirmed = confirmation.trim().toUpperCase() === CONFIRMATION_WORD;
  const busy = deleteAccount.isPending || closeAccount.isPending;

  const keepAccount = () => (router.canGoBack() ? router.back() : router.replace(PROFILE_HREF));
  const deletionDay =
    closedUntil === null ? '' : formatLongDate(closedUntil, undefined, profile.data?.timezone);

  const error =
    choice === 'now'
      ? deleteAccount.isError
        ? deleteAccountErrorMessage(deleteAccount.error)
        : null
      : closeAccount.isError
        ? closeAccountErrorMessage(closeAccount.error)
        : null;

  return (
    <AuthScreenLayout
      testID="delete-account-screen"
      title="Delete your account"
      subtitle={
        closedUntil === null
          ? 'Choose what happens to your Grow365 account.'
          : `Your account is closed and will be deleted on ${deletionDay}. You can delete it now instead.`
      }
    >
      {closedUntil === null ? (
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel="What to do with your account"
          style={{ gap: spacing.sm }}
        >
          {CHOICES.map((option) => (
            <ChoiceRow
              key={option.value}
              testID={`delete-account-choice-${option.value}`}
              title={option.title}
              detail={option.detail}
              selected={option.value === choice}
              disabled={busy}
              onSelect={() => setPicked(option.value)}
            />
          ))}
        </View>
      ) : null}

      {choice === 'close' ? (
        <View style={{ gap: spacing.sm }}>
          <Text style={[typography.heading, { color: colors.text }]}>What happens</Text>
          <Bullets items={CLOSING_ITEMS} />
          <Text style={[typography.body, { color: colors.textMuted, marginTop: spacing.xs }]}>
            If you own a group with other people in it, it passes to its longest-standing member. If
            you come back, you’ll be in it again as a member.
          </Text>
        </View>
      ) : (
        <View style={{ gap: spacing.sm }}>
          <Text style={[typography.heading, { color: colors.text }]}>What’s deleted</Text>
          <Bullets items={DELETED_ITEMS} />
          <Text style={[typography.body, { color: colors.textMuted, marginTop: spacing.xs }]}>
            If you own a group, it passes to its longest-standing member, or is removed if no one
            else is in it. You can create a new account at any time.
          </Text>
        </View>
      )}

      {choice === 'now' ? (
        <TextField
          label="Type DELETE to confirm"
          testID="delete-account-confirm"
          value={confirmation}
          onChangeText={setConfirmation}
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          spellCheck={false}
          returnKeyType="done"
          editable={!busy}
        />
      ) : null}
      <FormMessage testID="delete-account-error" message={error} />
      <View style={{ gap: spacing.md }}>
        {choice === 'now' ? (
          <Button
            testID="delete-account-submit"
            variant="danger"
            label="Delete everything now"
            disabled={!confirmed || closeAccount.isPending}
            busy={deleteAccount.isPending}
            onPress={() => deleteAccount.mutate()}
          />
        ) : (
          <Button
            testID="delete-account-close"
            variant="danger"
            label="Close my account"
            disabled={deleteAccount.isPending}
            busy={closeAccount.isPending}
            onPress={() => closeAccount.mutate()}
          />
        )}
        <Button
          testID="delete-account-keep"
          variant="secondary"
          label={closedUntil === null ? 'Keep my account' : 'Go back'}
          disabled={busy}
          onPress={keepAccount}
        />
      </View>
    </AuthScreenLayout>
  );
}

function Bullets({ items }: { items: string[] }) {
  const { colors, spacing, typography } = useTheme();
  return (
    <>
      {items.map((item) => (
        <View key={item} style={[styles.item, { gap: spacing.md }]}>
          <View
            importantForAccessibility="no"
            accessibilityElementsHidden
            style={[styles.dot, { backgroundColor: colors.textMuted }]}
          />
          <Text style={[typography.body, styles.itemText, { color: colors.text }]}>{item}</Text>
        </View>
      ))}
    </>
  );
}

/** One of the two choices: a card with a radio mark, like the theme choice in Appearance. */
function ChoiceRow({
  testID,
  title,
  detail,
  selected,
  disabled,
  onSelect,
}: {
  testID: string;
  title: string;
  detail: string;
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  const { colors, spacing, radii, typography, minTouchTarget } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityLabel={title}
      accessibilityHint={detail}
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={onSelect}
      style={({ pressed }) => [
        styles.choice,
        {
          minHeight: minTouchTarget,
          gap: spacing.md,
          padding: spacing.md,
          borderRadius: radii.md,
          backgroundColor: colors.surface,
          borderColor: selected ? colors.primary : colors.border,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      <View style={[styles.choiceText, { gap: spacing.xxs }]}>
        <Text style={[typography.label, { color: colors.text }]}>{title}</Text>
        <Text style={[typography.caption, { color: colors.textMuted }]}>{detail}</Text>
      </View>
      <View
        importantForAccessibility="no"
        accessibilityElementsHidden
        style={[
          styles.radio,
          {
            borderColor: selected ? colors.primary : colors.outline,
            backgroundColor: selected ? colors.primary : 'transparent',
          },
        ]}
      >
        {selected ? (
          <View style={[styles.radioDot, { backgroundColor: colors.onPrimary }]} />
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  item: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  // Decorative list marker, vertically centred on the first line of body text (24 px line).
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginTop: 9,
  },
  itemText: {
    flex: 1,
  },
  choice: { flexDirection: 'row', alignItems: 'center', borderWidth: 2 },
  choiceText: { flex: 1 },
  radio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: { width: 8, height: 8, borderRadius: 4 },
});

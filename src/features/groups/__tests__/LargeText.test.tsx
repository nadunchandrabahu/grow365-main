import { render, screen } from '@testing-library/react-native';

import { GroupTabs, TAB_LABELS } from '@/features/groups/components/GroupTabs';
import { MemberAvatar } from '@/features/groups/components/MemberAvatar';
import { ThemeProvider } from '@/theme';

// Task 6.3, from the screenshots at Android's largest font size: the initials were clipped in
// their circles and the tab labels were cut to "Discuss…" and "Questio…".

describe('at large text sizes', () => {
  it('keeps a member’s initial at the size of its circle', async () => {
    await render(
      <ThemeProvider initialPreference="light">
        <MemberAvatar name="Bob" url={null} />
      </ThemeProvider>,
    );
    const initial = screen.getByText('B', { includeHiddenElements: true });
    expect(initial.props.allowFontScaling).toBe(false);
  });

  it('shrinks a group tab’s label to fit rather than cutting it short', async () => {
    await render(
      <ThemeProvider initialPreference="light">
        <GroupTabs value="message" onChange={() => {}} />
      </ThemeProvider>,
    );
    for (const label of Object.values(TAB_LABELS)) {
      const text = screen.getByText(label);
      expect(text.props.numberOfLines).toBe(1);
      expect(text.props.adjustsFontSizeToFit).toBe(true);
      expect(text.props.minimumFontScale).toBeLessThanOrEqual(0.7);
    }
  });
});

import { Text, type StyleProp, type TextStyle } from 'react-native';

import { findLinks } from '@/features/links/lib/links';
import { displayLink, linkHost, openLink } from '@/features/links/lib/openLink';
import { useTheme } from '@/theme';

type Props = {
  text: string;
  testID: string;
  style?: StyleProp<TextStyle>;
  /**
   * A link to leave out when it's the last thing in the text, because a card under the text
   * already shows it (Lou's updates' video or preview).
   */
  hideTrailing?: string | null;
};

/**
 * A post's words with its links tappable (every group, the human's request, 2026-12-15): link
 * colour and underlined, shown short ("example.org/news/easter"), opened in the in-app browser.
 * Screen readers hear each as a link to its site. Renders nothing if only a hidden link was left.
 */
export function LinkedText({ text, testID, style, hideTrailing = null }: Props) {
  const { colors } = useTheme();
  const links = findLinks(text);
  let shown = text;
  const last = links.at(-1);
  if (
    hideTrailing !== null &&
    last !== undefined &&
    last.url === hideTrailing &&
    text.slice(last.end).trim() === ''
  ) {
    shown = text.slice(0, last.start).trimEnd();
    links.pop();
  }
  if (shown.trim() === '') return null;

  const parts: (string | { url: string; index: number })[] = [];
  let at = 0;
  links.forEach((link, index) => {
    if (link.start > at) parts.push(shown.slice(at, link.start));
    parts.push({ url: link.url, index });
    at = link.end;
  });
  if (at < shown.length) parts.push(shown.slice(at));

  return (
    <Text testID={testID} selectable style={style}>
      {parts.map((part, i) =>
        typeof part === 'string' ? (
          part
        ) : (
          <Text
            key={i}
            testID={`${testID}-link-${part.index}`}
            accessibilityRole="link"
            accessibilityLabel={`Link to ${linkHost(part.url)}`}
            onPress={() => openLink(part.url)}
            style={{ color: colors.link, textDecorationLine: 'underline' }}
          >
            {displayLink(part.url)}
          </Text>
        ),
      )}
    </Text>
  );
}

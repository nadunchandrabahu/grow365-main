import { act, renderRouter, screen } from 'expo-router/testing-library';

import { SAMPLE_STUDY_URL, SpikeReaderScreen } from '@/features/reader/spike/SpikeReaderScreen';
import { ThemeProvider } from '@/theme';

// Task 6.2: the dev-only spike reader follows the reader rule the real reader does: only the
// study page may send messages (.claude/rules/reader.md). The WebView is the stand-in from
// jest.setup.js; the screen and the sender check are real.
async function pageSays(data: string, url: string) {
  const webView = screen.getByTestId('spike-reader-webview');
  await act(async () => webView.props.onMessage({ nativeEvent: { data, url } }));
}

describe('SpikeReaderScreen', () => {
  it('takes measurements only from the sample study, not from another site', async () => {
    function Spike() {
      return (
        <ThemeProvider initialPreference="light">
          <SpikeReaderScreen />
        </ThemeProvider>
      );
    }
    await renderRouter({ index: Spike }, { initialUrl: '/' });
    await screen.findByTestId('spike-reader-webview');

    await pageSays('{"type":"scroll","depth":0.5}', 'https://evil.example/webpage/elcHmRtsp0EJh');
    expect(screen.getByText(/scroll –/)).toBeOnTheScreen();

    await pageSays('{"type":"scroll","depth":0.5}', SAMPLE_STUDY_URL);
    expect(screen.getByText(/scroll 50%/)).toBeOnTheScreen();
  });
});

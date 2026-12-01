import { cardLabel } from '@/features/home/components/StudyCard';

// Home redesign (2026-12-01): a screen reader hears each card as one button, so its label carries
// the title, scripture and summary that the card shows.
const study = {
  id: '00000000-0000-4000-8000-000000000002',
  title: 'Walking in the Light',
  scriptureRef: 'John 8:12',
  summary: 'Jesus is the light of the world.',
  coverUrl: null,
};

describe('cardLabel', () => {
  it('reads the day, title, scripture and summary', () => {
    expect(cardLabel('Today', study)).toBe(
      'Open today’s study: Walking in the Light, John 8:12. Jesus is the light of the world.',
    );
  });

  it('leaves out the parts a study doesn’t have', () => {
    expect(cardLabel('Tomorrow', { ...study, scriptureRef: null, summary: null })).toBe(
      'Open tomorrow’s study: Walking in the Light',
    );
    expect(cardLabel('Yesterday', { ...study, summary: null })).toBe(
      'Open yesterday’s study: Walking in the Light, John 8:12',
    );
  });
});

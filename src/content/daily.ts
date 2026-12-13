// A curated cycle of well-known verses for "Today's wisdom" and the daily reminder.
export const DAILY_VERSES = [
  '2.47', '2.20', '6.5', '9.26', '18.66', '2.48', '4.7', '12.13', '6.19', '2.14',
  '3.35', '5.10', '7.7', '10.20', '2.62', '2.63', '13.27', '15.7', '16.21', '17.15',
  '6.35', '4.38', '3.21', '2.70', '11.33', '14.26', '12.15', '5.18', '18.46', '2.22',
  '6.17', '9.22', '18.78', '2.56', '3.27', '4.34', '8.7', '12.8', '13.33', '10.41',
  '2.13', '3.9', '6.26', '9.34', '15.15', '17.3', '18.58', '2.71', '4.18', '5.29',
  '6.30', '7.19', '10.10', '11.54', '12.18', '14.24', '16.1', '18.65', '18.73', '2.23',
] as const;

export function dayIndex(date = new Date()): number {
  const start = Date.UTC(date.getFullYear(), 0, 0);
  const now = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.floor((now - start) / 86_400_000) + date.getFullYear() * 366;
}

export function verseOfTheDay(date = new Date()): string {
  return DAILY_VERSES[dayIndex(date) % DAILY_VERSES.length];
}

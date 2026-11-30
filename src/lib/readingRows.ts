/**
 * The mails the AI is reading right now get the soft white light on their row (owner, 30 Nov
 * 2026), at most three, so a big sync never lights up the whole list.
 */
export const READING_LIGHTS = 3;

/** A row's step line while its mail waits for the AI's read. */
export const READING_ROW = 'AI is reading…';

/** The keys of the rows that get the light: the first ones still being read. */
export function readingRows(items: readonly { key: string; reading: boolean }[]): Set<string> {
  return new Set(
    items
      .filter((item) => item.reading)
      .slice(0, READING_LIGHTS)
      .map((item) => item.key),
  );
}

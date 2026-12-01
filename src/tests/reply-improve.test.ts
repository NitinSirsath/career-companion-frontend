import { describe, expect, it } from 'vitest';
import type { DraftDoc } from '../contracts/conversation';
import { docToMarkdown } from '../lib/replyDoc';
import { aiDraftNote, IMPROVE_CHOICES } from '../lib/replyDraft';

describe('"Improve" (owner, 1 Dec 2026)', () => {
  it('sends the reply in the small Markdown set, so the AI keeps bold, links and lists', () => {
    const doc: DraftDoc = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'hi priya,' }] },
        { type: 'paragraph' },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'free ' },
            { type: 'text', text: 'tue ', marks: [{ type: 'bold' }] },
            { type: 'text', text: 'see', marks: [{ type: 'italic' }] },
            { type: 'text', text: ' ' },
            {
              type: 'text',
              text: 'my site',
              marks: [{ type: 'link', attrs: { href: 'https://nitin.dev' } }],
            },
            { type: 'hardBreak' },
            { type: 'text', text: 'thanks' },
          ],
        },
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one' }] }],
            },
            {
              type: 'listItem',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'two' }] }],
            },
          ],
        },
        {
          type: 'orderedList',
          attrs: { start: 3 },
          content: [
            {
              type: 'listItem',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'three' }] }],
            },
          ],
        },
      ],
    };
    expect(docToMarkdown(doc)).toBe(
      'hi priya,\n\nfree **tue** _see_ [my site](https://nitin.dev)\nthanks\n\n- one\n- two\n\n3. three',
    );
  });

  it('offers three ways, and names who wrote or improved the text', () => {
    expect(IMPROVE_CHOICES.map((choice) => choice.how)).toEqual(['better', 'shorter', 'formal']);
    expect(aiDraftNote('improve', 'GPT-6 Luna')).toBe(
      'Improved by GPT-6 Luna. Check it before you send.',
    );
    expect(aiDraftNote('write', 'GPT-6 Luna')).toBe(
      'Written by GPT-6 Luna from the whole conversation. Check it before you send.',
    );
  });
});

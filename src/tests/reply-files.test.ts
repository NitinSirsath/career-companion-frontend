// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { attachmentUrl } from '../api/mailbox';
import { MAIL_FILES_SIZE_LIMIT, type SentFile } from '../contracts/mailbox';
import {
  FILE_COUNT_PROBLEM,
  FILE_EMPTY_PROBLEM,
  FILE_SIZE_PROBLEM,
  FILE_TYPE_PROBLEM,
  REPLY_FILE_ACCEPT,
  addFilesProblem,
  filesForRequest,
  forgotFile,
  mailFileName,
  offeredFiles,
  opensInTab,
  type ReplyFile,
} from '../lib/replyFiles';

const MB = 1024 * 1024;
const file = (name: string, size = 1000) => ({ name, size });
const onReply = (name: string, size = 1000): ReplyFile => ({
  id: name,
  name,
  size,
  from: 'sent',
  ref: { messageId: 'm1', partId: '1' },
});
const sentFile = (filename: string, size = 1000): SentFile => ({
  messageId: `m-\${filename}`,
  partId: '1',
  filename,
  mimeType: 'application/pdf',
  size,
  sentAt: null,
});

describe('files on a reply (owner, 11 Dec 2026)', () => {
  it('offers only the file types a reply may carry', () => {
    expect(REPLY_FILE_ACCEPT.split(',')).toEqual(
      expect.arrayContaining(['.pdf', '.docx', '.doc', '.png', '.jpg', '.txt']),
    );
    expect(REPLY_FILE_ACCEPT).not.toContain('.exe');
  });

  it('says why files cannot be added: type, empty, count, then size', () => {
    expect(addFilesProblem([], [file('CV.pdf')])).toBeNull();
    expect(addFilesProblem([], [file('setup.exe')])).toBe(FILE_TYPE_PROBLEM);
    expect(addFilesProblem([], [file('no ending')])).toBe(FILE_TYPE_PROBLEM);
    expect(addFilesProblem([], [file('empty.pdf', 0)])).toBe(FILE_EMPTY_PROBLEM);
    const five = ['a', 'b', 'c', 'd', 'e'].map((name) => file(`\${name}.pdf`));
    expect(addFilesProblem(five.slice(0, 4), [file('e.pdf')])).toBeNull();
    expect(addFilesProblem(five, [file('f.pdf')])).toBe(FILE_COUNT_PROBLEM);
    expect(addFilesProblem([file('a.pdf', 6 * MB)], [file('b.pdf', 4 * MB)])).toBeNull();
    expect(addFilesProblem([file('a.pdf', 6 * MB)], [file('b.pdf', 4 * MB + 1)])).toBe(
      FILE_SIZE_PROBLEM,
    );
    expect(FILE_SIZE_PROBLEM).toBe('Files can be 10 MB together at most.');
    expect(MAIL_FILES_SIZE_LIMIT).toBe(10 * MB);
  });

  it('offers "Sent before" files that are not on the reply yet', () => {
    const sent = [sentFile('CV.pdf'), sentFile('Cover letter.docx'), sentFile('x'.repeat(201))];
    expect(offeredFiles(sent, []).map((one) => one.filename)).toEqual([
      'CV.pdf',
      'Cover letter.docx',
    ]);
    expect(offeredFiles(sent, [onReply('CV.pdf')]).map((one) => one.filename)).toEqual([
      'Cover letter.docx',
    ]);
    // Another file with the same name but a new size is still offered.
    expect(offeredFiles(sent, [onReply('CV.pdf', 5)]).map((one) => one.filename)).toContain(
      'CV.pdf',
    );
  });

  it('shortens a very long file name to 200 characters, keeping its start and its type', () => {
    expect(mailFileName('  CV.pdf ')).toBe('CV.pdf');
    const long = `\${'Alex Tester curriculum vitae '.repeat(10)}final.pdf`;
    const short = mailFileName(long);
    expect(short).toHaveLength(200);
    expect(short.startsWith('Alex Tester curriculum vitae')).toBe(true);
    expect(short.endsWith('.pdf')).toBe(true);
  });

  it('notices a reply that says a file is attached when none is', () => {
    expect(forgotFile('Please find my CV attached.', [])).toBe(true);
    expect(forgotFile('I have enclosed my portfolio.', [])).toBe(true);
    expect(forgotFile('Please find my CV attached.', [onReply('CV.pdf')])).toBe(false);
    expect(forgotFile('I am free on Tuesday.', [])).toBe(false);
    // A word that only starts the same is not a mention.
    expect(forgotFile('I am very attentive.', [])).toBe(false);
  });

  it('reads device files as base64 at send time, and names sent files by their mail', async () => {
    const files: ReplyFile[] = [
      { id: '1', name: 'CV.pdf', size: 5, from: 'device', file: new Blob(['%PDF-']) },
      onReply('Cover letter.pdf'),
    ];
    expect(await filesForRequest(files)).toEqual({
      files: [{ name: 'CV.pdf', data: btoa('%PDF-') }],
      sentFiles: [{ messageId: 'm1', partId: '1' }],
    });
    expect(await filesForRequest([])).toEqual({});
  });

  it("opens only the user's own PDFs and pictures in a tab", () => {
    expect(opensInTab('CV.pdf', true)).toBe(true);
    expect(opensInTab('photo.JPG', true)).toBe(true);
    expect(opensInTab('CV.docx', true)).toBe(false);
    expect(opensInTab('CV.pdf', false)).toBe(false);
    expect(attachmentUrl('m 1', '2', true)).toBe(
      '/api/mailbox/messages/m%201/attachments/2?view=1',
    );
    expect(attachmentUrl('m1', '2')).toBe('/api/mailbox/messages/m1/attachments/2');
  });
});

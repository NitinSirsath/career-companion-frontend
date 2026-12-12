import { MAIL_FILE_COUNT_LIMIT, MAIL_FILE_NAME_LIMIT } from '../contracts/conversation';
import {
  MAIL_FILES_SIZE_LIMIT,
  MAIL_FILE_TYPES,
  mailFileType,
  type MailFileUpload,
  type SentFile,
  type SentFileRef,
} from '../contracts/mailbox';

/**
 * Files on a reply (owner, 11 Dec 2026): from this device, or a file the user sent before, which
 * the server reads again from Gmail. Nothing is kept: a file chosen here goes with the reply only.
 */

/** A file on the reply box: from this device, or sent before (named by its sent mail). */
export type ReplyFile =
  | { id: string; name: string; size: number; from: 'device'; file: Blob }
  | { id: string; name: string; size: number; from: 'sent'; ref: SentFileRef };

/** What the file picker offers: the endings a reply may carry. */
export const REPLY_FILE_ACCEPT = Object.keys(MAIL_FILE_TYPES)
  .map((ending) => `.${ending}`)
  .join(',');

export const FILE_TYPE_PROBLEM = 'You can attach PDF, Word, text and picture files.';
export const FILE_COUNT_PROBLEM = `You can attach up to ${MAIL_FILE_COUNT_LIMIT} files.`;
export const FILE_SIZE_PROBLEM = `Files can be ${MAIL_FILES_SIZE_LIMIT / (1024 * 1024)} MB together at most.`;
export const FILE_EMPTY_PROBLEM = 'This file is empty.';

/** Why these files cannot be added to the ones already on the reply, or null. */
export function addFilesProblem(
  current: readonly { size: number }[],
  adding: readonly { name: string; size: number }[],
): string | null {
  if (adding.some((file) => !mailFileType(file.name))) return FILE_TYPE_PROBLEM;
  if (adding.some((file) => file.size === 0)) return FILE_EMPTY_PROBLEM;
  if (current.length + adding.length > MAIL_FILE_COUNT_LIMIT) return FILE_COUNT_PROBLEM;
  const size = [...current, ...adding].reduce((sum, file) => sum + file.size, 0);
  return size > MAIL_FILES_SIZE_LIMIT ? FILE_SIZE_PROBLEM : null;
}

/**
 * A file's name as the reply carries it: at most 200 characters, so a very long name keeps its start
 * and its ending (the type) instead of failing the send.
 */
export function mailFileName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length <= MAIL_FILE_NAME_LIMIT) return trimmed;
  const ending = /\.[A-Za-z0-9]{1,5}$/.exec(trimmed)?.[0] ?? '';
  return trimmed.slice(0, MAIL_FILE_NAME_LIMIT - ending.length).trimEnd() + ending;
}

/** True when the same file (by name and size) is already on the reply. */
export const hasFile = (current: readonly ReplyFile[], file: { name: string; size: number }) =>
  current.some((on) => on.name === file.name && on.size === file.size);

/**
 * "Your files" the reply can still take: not on it already, and the name and size fit. The server
 * offers only files of a type a reply may carry.
 */
export const offeredFiles = (sent: readonly SentFile[], current: readonly ReplyFile[]) =>
  sent.filter(
    (file) =>
      file.filename.length <= MAIL_FILE_NAME_LIMIT &&
      !hasFile(current, { name: file.filename, size: file.size }),
  );

/** The words of a reply that says a file is attached, in English as most replies are written. */
const MENTIONS_FILE = /\b(attach(ed|ing|ment|ments)?|enclosed|please find)\b/i;

/** True when the reply says a file is attached, but none is. Gmail asks the same before sending. */
export const forgotFile = (words: string, files: readonly ReplyFile[]) =>
  files.length === 0 && MENTIONS_FILE.test(words);

export const FORGOT_FILE_NOTE = 'Your reply mentions a file, but none is attached.';
export const FILE_READ_PROBLEM = 'A file could not be read. Remove it and attach it again.';

/** The file as base64, without the `data:` start that the browser puts before it. */
export function readAsBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''));
    reader.onerror = () => reject(reader.error ?? new Error('The file could not be read.'));
    reader.readAsDataURL(file);
  });
}

/** The files as the send request carries them. Read from the device only now, at send time. */
export async function filesForRequest(
  files: readonly ReplyFile[],
): Promise<{ files?: MailFileUpload[]; sentFiles?: SentFileRef[] }> {
  const device = files.flatMap((file) => (file.from === 'device' ? [file] : []));
  const sent = files.flatMap((file) => (file.from === 'sent' ? [file.ref] : []));
  const uploads = await Promise.all(
    device.map(async (file) => ({ name: file.name, data: await readAsBase64(file.file) })),
  );
  return {
    ...(uploads.length ? { files: uploads } : {}),
    ...(sent.length ? { sentFiles: sent } : {}),
  };
}

/** Types the browser may open in a tab, when the user sent the file themselves. */
const VIEWABLE = new Set(['application/pdf', 'image/png', 'image/jpeg']);

/**
 * True when a file on a mail opens in a tab: only the user's own PDF or picture. A file from a
 * sender is always a download.
 */
export const opensInTab = (filename: string, sentByUser: boolean) =>
  sentByUser && VIEWABLE.has(mailFileType(filename) ?? '');

import { useState } from 'react';
import { useSentFiles } from '../../api/mailbox';
import type { SentFile } from '../../contracts/mailbox';
import {
  addFilesProblem,
  hasFile,
  mailFileName,
  offeredFiles,
  type ReplyFile,
} from '../../lib/replyFiles';

/**
 * The files on one reply box (owner, 11 Dec 2026): chosen on this device, or picked from "Your
 * files", the documents the user sent before. They live only in this box: never kept on the
 * device, and gone after the reply is sent.
 */
export function useReplyFiles() {
  const [files, setFiles] = useState<ReplyFile[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  // Read from Gmail when the reply box opens, so Attach can offer them at once.
  const sent = useSentFiles(true);
  const take = (adding: ReplyFile[]) => {
    const fresh = adding.filter((file) => !hasFile(files, file));
    const wrong = addFilesProblem(files, fresh);
    setProblem(wrong);
    if (!wrong) setFiles([...files, ...fresh]);
  };
  return {
    files,
    problem,
    names: files.map((file) => file.name),
    offered: offeredFiles(sent.data?.files ?? [], files),
    /** Files the user chose on this device. */
    addFromDevice: (picked: readonly File[]) =>
      take(
        picked.map((file) => ({
          id: crypto.randomUUID(),
          name: mailFileName(file.name),
          size: file.size,
          from: 'device' as const,
          file,
        })),
      ),
    /** A file the user sent before: the server reads it again from that sent mail. */
    addSent: (file: SentFile) =>
      take([
        {
          id: crypto.randomUUID(),
          name: file.filename,
          size: file.size,
          from: 'sent',
          ref: { messageId: file.messageId, partId: file.partId },
        },
      ]),
    remove: (id: string) => {
      setProblem(null);
      setFiles(files.filter((file) => file.id !== id));
    },
    clear: () => {
      setProblem(null);
      setFiles([]);
    },
    /** Says what went wrong when the files could not be read at send time. */
    setProblem,
  };
}

export type ReplyFiles = ReturnType<typeof useReplyFiles>;

import { useQuery } from '@tanstack/react-query';
import { api } from '../../api/client';
import { useWriteReplyDraft } from '../../api/conversations';
import {
  REPLY_IMPROVE_TEXT_LIMIT,
  type DraftDoc,
  type ReplyDraftRequest,
  type ReplyImproveStyle,
} from '../../contracts/conversation';
import { docToMarkdown } from '../../lib/replyDoc';
import { isOfflineError } from '../../lib/offline';
import { draftProblem } from '../../lib/replyDraft';
import { showToast } from '../ui/toast';
import { AiStart, ImproveMenu, type ReplyAi } from './ReplyAiHelp';
import type { useAiDraft } from './useAiDraft';

/**
 * The AI help of one reply box (owner, 1 Dec 2026): one call per ask, toward the daily limit. The
 * text goes into the box for the user to edit and send; nothing is sent by itself.
 */
function useReplyAi(ai: ReplyAi | undefined, draft: ReturnType<typeof useAiDraft>) {
  const write = useWriteReplyDraft(ai?.conversationKey ?? '');
  const settings = useQuery({
    queryKey: ['aiSettings'],
    queryFn: ({ signal }) => api.getAISettings({ signal }),
    enabled: !!ai,
  });
  const ask = (body: ReplyDraftRequest) => {
    draft.setWriting(body.improve ? 'improve' : 'write');
    write.mutate(body, {
      onSuccess: draft.onDraft,
      onSettled: () => draft.setWriting(null),
    });
  };
  return {
    ask,
    notSetUp: settings.data?.access.state === 'NOT_SET_UP',
    // Offline the toast says that nothing was written.
    problem:
      write.isError && !draft.writing && !isOfflineError(write.error)
        ? draftProblem(write.error)
        : null,
  };
}

/**
 * "Improve" asks the AI to rewrite the reply the user wrote. A reply longer than the AI takes says
 * so instead.
 */
function improveBody(doc: DraftDoc | null, how: ReplyImproveStyle) {
  const text = doc ? docToMarkdown(doc) : '';
  return text && text.length <= REPLY_IMPROVE_TEXT_LIMIT ? { improve: how, text } : null;
}

/**
 * The AI help of the reply box (owner, 1 Dec 2026): under the empty reply, the AI start; once it
 * has text, Improve. Neither without AI help for this mail; Improve not without AI set up, nor
 * while the AI works.
 */
export function useReplyAiParts(
  ai: ReplyAi | undefined,
  phone: boolean,
  /** The reply: its text, and the names of its files, so a draft says "attached" only then. */
  reply: { get: () => DraftDoc | null; empty: boolean; files: readonly string[] },
  draft: ReturnType<typeof useAiDraft>,
) {
  const help = useReplyAi(ai, draft);
  const write = (body: ReplyDraftRequest) =>
    help.ask(reply.files.length ? { ...body, files: [...reply.files] } : body);
  const pick = (how: ReplyImproveStyle) => {
    const body = improveBody(reply.get(), how);
    if (body) help.ask(body);
    else showToast('This reply is too long for the AI to improve.');
  };
  const improve =
    ai && !help.notSetUp && !reply.empty && !draft.writing ? (
      <ImproveMenu phone={phone} onPick={pick} />
    ) : null;
  const start =
    ai && reply.empty ? (
      <AiStart ai={ai} notSetUp={help.notSetUp} phone={phone} onAsk={write} />
    ) : null;
  return { problem: help.problem, improve, start };
}

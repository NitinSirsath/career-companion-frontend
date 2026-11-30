import type { ConversationDetail } from '../../contracts/conversation';
import { modelName } from '../../lib/aiLabels';

/** "GPT-6 Luna · Reading your reply", in the app's grey AI look, while the AI reads the reply. */
export function ReadingReply({ detail }: { detail: ConversationDetail }) {
  const { analyzedBy, request } = detail.conversation;
  if (request?.state !== 'REPLIED' || request.replyRead !== 'WAITING') return null;
  return (
    <p className="flex items-center gap-1.5 text-xs">
      <span className="text-text-secondary">
        {analyzedBy ? modelName(analyzedBy.provider, analyzedBy.model) : 'AI'} ·
      </span>
      <span className="ai-shimmer">Reading your reply</span>
    </p>
  );
}

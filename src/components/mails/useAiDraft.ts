import { useRef, useState } from 'react';
import type { DraftDoc, ReplyDraftResponse } from '../../contracts/conversation';

/** Where a draft goes: the reply text, read and replaced as a whole. */
export interface DraftTarget {
  get: () => DraftDoc | null;
  set: (doc: DraftDoc | null) => void;
  /** Goes up each time the user changes the text: a draft put in by the app does not count. */
  edits: number;
}

/** What the AI does to the reply: writes it, or improves the one the user wrote. */
export type DraftKind = 'write' | 'improve';

/** The last AI text in the box: who wrote it, and the text it replaced, for Undo. */
interface DoneDraft {
  by: string;
  kind: DraftKind;
  before: DraftDoc | null;
  /** The user's edit count when it came in: Undo lasts until the user changes the text. */
  edits: number;
}

/**
 * Puts an AI draft into the reply text, with its formatting (owner, 25 Oct 2026). "Stop" lets the
 * user type instead: a draft that arrives after it is dropped. Undo, in the line under the reply,
 * puts the earlier text back until the user changes the text again (owner, 1 Dec 2026).
 */
export function useAiDraft(text: DraftTarget) {
  const [writing, setWritingState] = useState<DraftKind | null>(null);
  const [done, setDone] = useState<DoneDraft | null>(null);
  const live = useRef<DraftKind | null>(null);
  const setWriting = (value: DraftKind | null) => {
    live.current = value;
    setWritingState(value);
  };
  const onDraft = (draft: ReplyDraftResponse) => {
    const kind = live.current;
    if (!kind) return;
    const before = text.get();
    text.set(draft.doc);
    setDone({ by: draft.model, kind, before, edits: text.edits });
  };
  const undoable = !!done && done.edits === text.edits;
  return {
    writing,
    setWriting,
    onDraft,
    done,
    undo: undoable
      ? () => {
          text.set(done.before);
          setDone(null);
        }
      : null,
    stop: () => setWriting(null),
  };
}

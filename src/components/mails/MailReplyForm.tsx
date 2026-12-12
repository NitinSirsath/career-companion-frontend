import {
  Suspense,
  lazy,
  useCallback,
  useContext,
  useId,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { useSendMailReply } from '../../api/mailbox';
import type { DraftDoc } from '../../contracts/conversation';
import { keepReply, readKeptReply, useKeptReply } from '../../lib/keptReply';
import { replyProblem, replySentNote, replyTextProblem } from '../../lib/mailReply';
import { docToMarkdown, isEmptyDoc } from '../../lib/replyDoc';
import {
  FILE_READ_PROBLEM,
  FORGOT_FILE_NOTE,
  filesForRequest,
  forgotFile,
} from '../../lib/replyFiles';
import { aiDraftNote, type DraftProblem } from '../../lib/replyDraft';
import { cn } from '../../lib/utils';
import { useIsPhone } from '../layout/useIsPhone';
import { showToast } from '../ui/toast';
import {
  CloseReply,
  EditorLoading,
  KeptLine,
  ReplyButtons,
  ReplyOutcome,
  ReplyReceivers,
} from './MailReplyParts';
import { PhoneReplySlots } from './phoneReplySlots';
import { ProblemLine, WritingDraft, type ReplyAi } from './ReplyAiHelp';
import { AttachFiles, ReplyFileList } from './ReplyFiles';
import type { ReplyEditorHandle } from './RichReplyField';
import { useAiDraft } from './useAiDraft';
import { useReplyAiParts } from './useReplyAi';
import { useReplyFiles, type ReplyFiles } from './useReplyFiles';

// The editor is the largest part of the page's code: it loads when the reply box opens.
const RichReplyField = lazy(() => import('./RichReplyField'));

/**
 * The reply text, and while the AI writes or improves it, "Writing…" in its place: the text is
 * hidden and kept. On a phone everything sits at the sheet's one edge and the text fills the room.
 */
function ReplyWriting({
  ai,
  draft,
  problem,
  phone,
  children,
}: {
  ai: ReplyAi | undefined;
  draft: ReturnType<typeof useAiDraft>;
  problem: DraftProblem | null;
  phone: boolean;
  children: React.ReactNode;
}) {
  return (
    <>
      {problem && (
        <div className={phone ? 'pt-3' : 'px-4 pt-3'}>
          <ProblemLine problem={problem} />
        </div>
      )}
      {draft.writing && (
        <div className={phone ? 'py-3' : 'px-4 py-3'}>
          <WritingDraft model={ai?.model ?? null} kind={draft.writing} onStop={draft.stop} />
        </div>
      )}
      <div hidden={!!draft.writing} className={cn(phone && 'flex flex-1 flex-col')}>
        {children}
      </div>
    </>
  );
}

/** Esc closes the box, unless a menu inside it took the key first. */
function closeOnEscape(event: React.KeyboardEvent, onClose?: () => void) {
  if (onClose && event.key === 'Escape' && !event.defaultPrevented) onClose();
}

/**
 * The line under the reply text: what to know before sending it. After the AI wrote or improved
 * the text, who did it, with Undo until the user changes the text (owner, 1 Dec 2026).
 */
function ReplyNoteText({
  unconfirmed,
  draft,
  empty,
  hint,
  forgot,
}: {
  unconfirmed: boolean;
  draft: ReturnType<typeof useAiDraft>;
  empty: boolean;
  hint: string;
  /** The text says a file is attached, but none is. */
  forgot: boolean;
}) {
  if (unconfirmed) return 'Your text is kept on this device until you send or discard it.';
  if (forgot) return <span className="text-warning">{FORGOT_FILE_NOTE}</span>;
  if (!draft.done || draft.writing || empty) return hint;
  return (
    <>
      {aiDraftNote(draft.done.kind, draft.done.by)}
      {draft.undo && (
        <>
          {' '}
          <button
            type="button"
            onClick={draft.undo}
            className="cursor-pointer font-semibold text-text-primary underline-offset-2 hover:underline"
          >
            Undo
          </button>
        </>
      )}
    </>
  );
}

interface MailReplyFormProps {
  threadId: string;
  replyTo: string;
  /** The other people on the answered mail: a reply goes to them too unless the user says not. */
  replyCc: string[];
  hint: string;
  /** The conversation's subject: phones show "Re: …" under who gets the reply. */
  subject?: string | null;
  /** Reads the conversation again, so the user sees whether an unconfirmed reply is there. */
  onCheck: () => void;
  /** Another way to answer, shown beside the button. */
  children?: React.ReactNode;
  /** The reply on its way while it sends, then null: the conversation shows it at once. */
  onSending?: (doc: DraftDoc | null) => void;
  /** AI help for a job mail: reply choices and "Write with AI". */
  ai?: ReplyAi;
  /** Laptops: closes the box. The text stays kept on this device, as on phones. */
  onClose?: () => void;
}

/**
 * The reply text in the rich text editor: kept on this device while unsent, filled by AI drafts,
 * and checked before it is sent.
 */
function useReplyText(threadId: string) {
  const editor = useRef<ReplyEditorHandle | null>(null);
  const [kept0] = useState(() => readKeptReply(threadId));
  // What the editor starts with: kept text, or a draft that came while the editor still loaded.
  const [start, setStart] = useState(kept0);
  const kept = useKeptReply(threadId);
  const [problem, setProblem] = useState<string | null>(null);
  // The user's own changes, counted: a text the app puts in does not count (the AI's Undo).
  const [edits, setEdits] = useState(0);
  const quiet = useRef(false);
  // Nothing written yet: the phone's Send stays grey (owner, 15 Nov 2026).
  const [empty, setEmpty] = useState(() => !kept0 || isEmptyDoc(kept0));
  const set = (doc: DraftDoc | null) => {
    if (editor.current) {
      quiet.current = true;
      editor.current.setDoc(doc);
      quiet.current = false;
    } else {
      setStart(doc);
      setEmpty(!doc || isEmptyDoc(doc));
    }
  };
  const onReady = useCallback((handle: ReplyEditorHandle) => {
    editor.current = handle;
  }, []);
  const onChange = useCallback(
    (doc: DraftDoc) => {
      keepReply(threadId, doc);
      setProblem(null);
      setEmpty(isEmptyDoc(doc));
      if (!quiet.current) setEdits((count) => count + 1);
    },
    [threadId],
  );
  /** The reply to send, or null after saying what is wrong with it. */
  const take = (): DraftDoc | null => {
    const handle = editor.current;
    if (!handle) return null;
    const doc = handle.getDoc();
    const wrong = replyTextProblem(doc, handle.getText());
    setProblem(wrong);
    if (wrong) handle.focus();
    return wrong ? null : doc;
  };
  const discard = () => {
    const before = editor.current?.getDoc() ?? null;
    set(null);
    keepReply(threadId, null);
    showToast('Reply discarded', { undo: () => set(before) });
  };
  return {
    initial: start,
    showKept: !!kept0 && !!kept,
    empty,
    edits,
    problem,
    onReady,
    onChange,
    take,
    discard,
    get: () => editor.current?.getDoc() ?? null,
    set,
    clear: () => {
      set(null);
      keepReply(threadId, null);
    },
  };
}

/**
 * Sending the reply: once per reply ID, shown at once in the conversation while it goes. After a
 * send that could not be confirmed, nothing goes again unless the user chooses "Send again".
 */
function useReplySend({
  threadId,
  replyTo,
  replyCc,
  toAll,
  text,
  files,
  writing,
  onSending,
}: {
  threadId: string;
  replyTo: string;
  replyCc: string[];
  toAll: boolean;
  text: ReturnType<typeof useReplyText>;
  files: ReplyFiles;
  /** True while the AI writes: the box is locked. */
  writing: boolean;
  onSending?: (doc: DraftDoc | null) => void;
}) {
  const [replyId, setReplyId] = useState(() => crypto.randomUUID());
  const send = useSendMailReply(threadId);
  const problem = send.isError ? replyProblem(send.error) : null;
  // From the first click until the send is over, a second click or ⌘Enter sends nothing: files
  // are read from the device first, and Send shows busy meanwhile.
  const busy = useRef(false);
  const [reading, setReading] = useState(false);
  const submit = async (id: string) => {
    if (writing || busy.current) return;
    const doc = text.take();
    if (!doc) return;
    busy.current = true;
    setReading(files.files.length > 0);
    let attached: Awaited<ReturnType<typeof filesForRequest>>;
    try {
      // Read from the device only now: a file is never kept.
      attached = await filesForRequest(files.files);
    } catch {
      busy.current = false;
      files.setProblem(FILE_READ_PROBLEM);
      return;
    } finally {
      setReading(false);
    }
    onSending?.(doc);
    send.mutate(
      { replyId: id, doc, ...(toAll ? { toAll } : {}), ...attached },
      {
        onSuccess: () => {
          text.clear();
          files.clear();
          setReplyId(crypto.randomUUID());
          showToast(replySentNote(replyTo, toAll ? replyCc : []));
        },
        onSettled: () => {
          busy.current = false;
          onSending?.(null);
        },
      },
    );
  };
  return {
    pending: send.isPending || reading,
    problem,
    unconfirmed: problem?.kind === 'unconfirmed',
    submit: () => void submit(replyId),
    onSubmit: (event: FormEvent) => {
      event.preventDefault();
      void submit(replyId);
    },
    // The user's own decision after an unconfirmed send: a new reply with a new ID.
    sendAgain: () => {
      const next = crypto.randomUUID();
      setReplyId(next);
      void submit(next);
    },
  };
}

/** The reply text in the editor, with what is wrong with it and the kept-text line under it. */
function ReplyText({
  text,
  phone,
  onSubmitKey,
  actions,
  start,
  files,
}: {
  text: ReturnType<typeof useReplyText>;
  phone: boolean;
  onSubmitKey: () => void;
  actions?: React.ReactNode;
  /** The AI start under the empty reply. */
  start?: React.ReactNode;
  /** The files on the reply, under its text. */
  files?: React.ReactNode;
}) {
  const problemId = useId();
  return (
    <Suspense fallback={<EditorLoading />}>
      <RichReplyField
        initial={text.initial}
        onChange={text.onChange}
        onSubmitKey={onSubmitKey}
        onReady={text.onReady}
        phone={phone}
        invalid={!!text.problem}
        describedBy={text.problem ? problemId : undefined}
        actions={actions}
      >
        {text.problem && (
          <p id={problemId} className={cn('pb-1 text-sm text-danger-text', !phone && 'px-4')}>
            {text.problem}
          </p>
        )}
        {files}
        {text.showKept && <KeptLine onDiscard={text.discard} phone={phone} />}
        {start}
      </RichReplyField>
    </Suspense>
  );
}

/**
 * The note under the reply. On a phone: Send in the sheet's top bar, and the note as one line in its
 * bottom bar, with the way to answer in Gmail (or the mail sandbox).
 */
function ReplyNote({
  phone,
  note,
  send,
  children,
}: {
  phone: boolean;
  note: React.ReactNode;
  send: React.ReactNode;
  children: React.ReactNode;
}) {
  const slots = useContext(PhoneReplySlots);
  if (!phone)
    return (
      <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-secondary">
        {note}
      </p>
    );
  const line = (
    <p className="px-4 pt-2 text-xs text-text-secondary">
      {note}
      <span aria-hidden="true"> · </span>
      {children}
    </p>
  );
  return (
    <>
      {slots?.note && createPortal(line, slots.note)}
      {slots?.send && createPortal(send, slots.send)}
    </>
  );
}

/** Phones: "Re: …" under who gets the reply (mock `PHONE-LINEAR-mock/` #4). */
function PhoneSubject({ subject }: { subject?: string | null }) {
  return (
    <p className="-mx-4 truncate border-b border-border-subtle px-[18px] pb-[9px] text-[14.5px] text-text-secondary">
      Re: {(subject ?? '').replace(/^re:\s*/i, '') || '(No subject)'}
    </p>
  );
}

/** Phones: "Improve" at the end of the tool bar above the keyboard, once the reply has text. */
function PhoneImprove({ children }: { children: React.ReactNode }) {
  const slot = useContext(PhoneReplySlots)?.ai;
  return slot ? createPortal(children, slot) : null;
}

/** The reply text and files, what the AI puts into it, and the AI help around it. */
function useReplyWithAi(threadId: string, ai: ReplyAi | undefined, phone: boolean) {
  const text = useReplyText(threadId);
  const files = useReplyFiles();
  const draft = useAiDraft(text);
  const help = useReplyAiParts(ai, phone, { ...text, files: files.names }, draft);
  const doc = text.empty ? null : text.get();
  const forgot = !!doc && forgotFile(docToMarkdown(doc), files.files);
  return { text, files, draft, help, forgot };
}

/** What became of the last send, and who the reply reaches: at the sheet's edge on a phone. */
function ReplyHead({
  phone,
  closable,
  children,
}: {
  phone: boolean;
  closable: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        'flex flex-col gap-3 empty:hidden',
        phone ? 'gap-0' : 'px-4 pt-3',
        closable && 'pr-12',
      )}
    >
      {children}
    </div>
  );
}

/** Everything one reply box holds: its text and files, the AI help, and the send. */
function useReplyBox(props: MailReplyFormProps, toAll: boolean, phone: boolean) {
  const parts = useReplyWithAi(props.threadId, props.ai, phone);
  const reply = useReplySend({
    threadId: props.threadId,
    replyTo: props.replyTo,
    replyCc: props.replyCc,
    toAll,
    text: parts.text,
    files: parts.files,
    writing: !!parts.draft.writing,
    onSending: props.onSending,
  });
  return { ...parts, reply };
}

const FORM_CLASS =
  'relative flex animate-open flex-col overflow-hidden rounded-lg border border-border-default bg-surface transition-colors duration-70 ease-standard focus-within:border-border-focus';

/**
 * The reply box of a conversation, in the calm card of the rich text reply (owner, 25 Oct 2026).
 * On a phone, Send sits in the reply screen's top bar, grey until there is text, and the note is
 * one line above the text tools (owner, 15 Nov 2026, `REPLY-SHEET-mock/`).
 */
export function MailReplyForm(props: MailReplyFormProps) {
  const { replyTo, replyCc, hint, subject, onCheck, children, ai, onClose } = props;
  const formId = useId();
  const phone = useIsPhone();
  const [all, setAll] = useState(true);
  const toAll = all && replyCc.length > 0;
  const { text, files, draft, help, forgot, reply } = useReplyBox(props, toAll, phone);
  const buttons = (inTopBar: boolean) => (
    <ReplyButtons
      unconfirmed={reply.unconfirmed}
      pending={reply.pending}
      onCheck={onCheck}
      onSendAgain={reply.sendAgain}
      form={inTopBar ? formId : undefined}
      short={inTopBar}
      empty={text.empty}
    />
  );
  const note = (
    <ReplyNoteText
      unconfirmed={reply.unconfirmed}
      draft={draft}
      empty={text.empty}
      hint={hint}
      forgot={forgot}
    />
  );
  const desktopActions = (
    <>
      {children}
      <AttachFiles files={files} phone={false} />
      {help.improve}
      {buttons(false)}
    </>
  );
  return (
    <>
      <form
        id={formId}
        onSubmit={reply.onSubmit}
        noValidate
        aria-label="Reply"
        onKeyDown={(event) => closeOnEscape(event, onClose)}
        className={cn(FORM_CLASS, phone && 'flex-1')}
      >
        {onClose && <CloseReply onClose={onClose} />}
        <ReplyHead phone={phone} closable={!!onClose}>
          <ReplyOutcome problem={reply.problem} />
          <ReplyReceivers replyTo={replyTo} others={replyCc} toAll={toAll} onToAll={setAll} />
          {phone && <PhoneSubject subject={subject} />}
        </ReplyHead>
        <ReplyWriting ai={ai} draft={draft} problem={help.problem} phone={phone}>
          <ReplyText
            text={text}
            phone={phone}
            onSubmitKey={reply.submit}
            actions={phone ? undefined : desktopActions}
            start={help.start}
            files={<ReplyFileList files={files} phone={phone} />}
          />
        </ReplyWriting>
        {phone && (
          <PhoneImprove>
            <AttachFiles files={files} phone />
            {help.improve}
          </PhoneImprove>
        )}
      </form>
      <ReplyNote phone={phone} note={note} send={phone && buttons(true)}>
        {children}
      </ReplyNote>
    </>
  );
}

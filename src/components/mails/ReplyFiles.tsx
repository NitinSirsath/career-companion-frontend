import { useRef } from 'react';
import { Menu } from '@base-ui/react/menu';
import { FileTextIcon, ImageIcon, PaperclipIcon, UploadIcon, XIcon } from 'lucide-react';
import { attachmentUrl } from '../../api/mailbox';
import { mailFileType, type SentFile } from '../../contracts/mailbox';
import { fileSize } from '../../lib/mails';
import { opensInTab, REPLY_FILE_ACCEPT, type ReplyFile } from '../../lib/replyFiles';
import { cn } from '../../lib/utils';
import { ITEM_CLASS, POPUP_CLASS } from '../ui/select';
import type { ReplyFiles } from './useReplyFiles';

const TRIGGER_CLASS =
  'flex shrink-0 cursor-pointer items-center justify-center rounded-full text-text-primary transition-colors duration-70 ease-standard';

const FileIcon = ({ name, size }: { name: string; size: number }) => {
  const Icon = mailFileType(name)?.startsWith('image/') ? ImageIcon : FileTextIcon;
  return <Icon size={size} aria-hidden="true" className="shrink-0 text-text-secondary" />;
};

/** "Your files": the documents the user sent before, one click each. */
function SentFileItems({
  files,
  phone,
  onPick,
}: {
  files: SentFile[];
  phone: boolean;
  onPick: (file: SentFile) => void;
}) {
  return (
    <Menu.Group>
      <Menu.GroupLabel className="px-[9px] pt-2 pb-1 text-xs text-text-secondary">
        Sent before
      </Menu.GroupLabel>
      {files.map((file) => (
        <Menu.Item
          key={`${file.messageId}-${file.partId}`}
          onClick={() => onPick(file)}
          className={cn(ITEM_CLASS, 'justify-start gap-2', phone && 'min-h-11 text-[17px]')}
        >
          <FileIcon name={file.filename} size={16} />
          <span className="min-w-0 flex-1 truncate">{file.filename}</span>
          <span className="shrink-0 text-xs text-text-secondary">{fileSize(file.size)}</span>
        </Menu.Item>
      ))}
    </Menu.Group>
  );
}

/**
 * Attach (owner, 11 Dec 2026): files from this device, or a document the user sent before. With
 * nothing sent before, it opens the device's file picker at once: one step less. On phones the
 * picker also offers Google Drive and other cloud folders the phone has, with no app permission.
 */
export function AttachFiles({ files, phone }: { files: ReplyFiles; phone: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const pickOnDevice = () => input.current?.click();
  const picker = (
    <input
      ref={input}
      type="file"
      multiple
      accept={REPLY_FILE_ACCEPT}
      className="sr-only"
      tabIndex={-1}
      aria-hidden="true"
      onChange={(event) => {
        files.addFromDevice([...(event.target.files ?? [])]);
        // The same file may be chosen again after it was removed.
        event.target.value = '';
      }}
    />
  );
  const trigger = cn(
    TRIGGER_CLASS,
    phone
      ? 'size-[34px] bg-[var(--glass-pill)]'
      : 'size-8 hover:bg-layer-hover data-popup-open:bg-layer-hover',
  );
  const icon = <PaperclipIcon size={phone ? 17 : 16} aria-hidden="true" />;
  if (!files.offered.length)
    return (
      <>
        <button type="button" aria-label="Attach files" onClick={pickOnDevice} className={trigger}>
          {icon}
        </button>
        {picker}
      </>
    );
  return (
    <>
      <Menu.Root>
        <Menu.Trigger aria-label="Attach files" className={trigger}>
          {icon}
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner side="top" align="end" sideOffset={8} className="z-50 outline-none">
            <Menu.Popup
              className={cn(POPUP_CLASS, phone ? 'phone-type w-72 rounded-[18px]' : 'w-72')}
            >
              <Menu.Item
                onClick={pickOnDevice}
                className={cn(ITEM_CLASS, 'justify-start gap-2', phone && 'min-h-11 text-[17px]')}
              >
                <UploadIcon size={16} aria-hidden="true" className="shrink-0" />
                {phone ? 'From this phone' : 'From this computer'}
              </Menu.Item>
              <Menu.Separator className="my-1 h-px bg-border-subtle" />
              <SentFileItems files={files.offered} phone={phone} onPick={files.addSent} />
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
      {picker}
    </>
  );
}

/** A file sent before, from its sent mail: a PDF or picture opens in a tab, others download. */
function SentFileLink({
  file,
  children,
}: {
  file: ReplyFile & { from: 'sent' };
  children: React.ReactNode;
}) {
  const open = opensInTab(file.name, true);
  return (
    <a
      href={attachmentUrl(file.ref.messageId, file.ref.partId, open)}
      {...(open ? { target: '_blank', rel: 'noreferrer' } : { download: true })}
      className="flex min-w-0 underline-offset-2 hover:underline"
    >
      {children}
    </a>
  );
}

/** One file on the reply. */
function FileChip({ file, onRemove }: { file: ReplyFile; onRemove: () => void }) {
  const name = <span className="max-w-56 truncate">{file.name}</span>;
  return (
    <li className="flex h-8 items-center gap-2 rounded-full border border-border-subtle bg-layer pr-1 pl-3 text-sm">
      <FileIcon name={file.name} size={15} />
      {file.from === 'sent' ? <SentFileLink file={file}>{name}</SentFileLink> : name}
      <span className="text-xs text-text-secondary">{fileSize(file.size)}</span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${file.name}`}
        className="flex size-6 cursor-pointer items-center justify-center rounded-full text-text-secondary hover:bg-layer-hover hover:text-text-primary"
      >
        <XIcon size={14} aria-hidden="true" />
      </button>
    </li>
  );
}

/** The files on the reply, and what is wrong with the last ones the user tried to add. */
export function ReplyFileList({ files, phone }: { files: ReplyFiles; phone: boolean }) {
  if (!files.files.length && !files.problem) return null;
  return (
    <div className={cn('flex flex-col gap-2 pb-2', !phone && 'px-4')}>
      {files.problem && (
        <p role="alert" className="text-sm text-danger-text">
          {files.problem}
        </p>
      )}
      {files.files.length > 0 && (
        <ul aria-label="Attached files" className="flex flex-wrap gap-2">
          {files.files.map((file) => (
            <FileChip key={file.id} file={file} onRemove={() => files.remove(file.id)} />
          ))}
        </ul>
      )}
    </div>
  );
}

'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { bytes, cn } from '@/lib/format';
import type { Attachment } from '@/lib/types';
import { useToast } from './Toast';
import { Badge, Button, IconButton, Spinner } from './ui';
import { IconClose, IconImage, IconMic, IconPaperclip, IconSend, IconSpark } from './icons';

/*
  The composer.

  Two things it does that a plain textarea does not.

  First, the internal-note toggle changes the whole field, not a checkbox in a
  corner — an agent must never be able to write a private note and send it to a
  customer by accident, so the field itself turns amber and the send button
  relabels.

  Second, voice: recording is held in the browser and uploaded as an ordinary
  audio attachment. There is no transcription step, so nothing pretends to have
  understood the recording. Support teams send voice notes to each other; this
  supports that without overclaiming.
*/

interface ComposerProps {
  onSend: (body: string, options: { internal: boolean; attachments: Attachment[]; fromSuggestion: boolean }) => Promise<void>;
  onTyping?: () => void;
  disabled?: boolean;
  disabledReason?: string;
  /** Pre-fills the field. Used when an agent picks a suggested reply. */
  draft?: { body: string; fromSuggestion: boolean } | null;
  onDraftConsumed?: () => void;
  allowInternal?: boolean;
  placeholder?: string;
}

export function Composer({
  onSend,
  onTyping,
  disabled,
  disabledReason,
  draft,
  onDraftConsumed,
  allowInternal = true,
  placeholder = 'Write a reply',
}: ComposerProps) {
  const toast = useToast();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLInputElement>(null);

  const [body, setBody] = useState('');
  const [internal, setInternal] = useState(false);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [fromSuggestion, setFromSuggestion] = useState(false);

  // Grow with content up to a ceiling, then scroll. A field that grows without
  // limit eventually swallows the transcript.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [body]);

  useEffect(() => {
    if (!draft) return;
    setBody(draft.body);
    setFromSuggestion(draft.fromSuggestion);
    // Suggestions are drafts, not sends — focus the field with the caret at the
    // end so the agent edits before committing.
    const el = textareaRef.current;
    if (el) {
      el.focus();
      requestAnimationFrame(() => el.setSelectionRange(el.value.length, el.value.length));
    }
    onDraftConsumed?.();
  }, [draft, onDraftConsumed]);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setUploading(true);
    try {
      const result = await api.upload<{ attachments: Attachment[] }>('/api/uploads', Array.from(files).slice(0, 5));
      setAttachments((prev) => [...prev, ...result.attachments].slice(0, 5));
    } catch (err) {
      toast.error('Upload failed', err instanceof Error ? err.message : undefined);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
      if (imageRef.current) imageRef.current.value = '';
    }
  }

  async function send() {
    const text = body.trim();
    if ((!text && !attachments.length) || sending) return;

    setSending(true);
    try {
      await onSend(text, { internal, attachments, fromSuggestion });
      setBody('');
      setAttachments([]);
      setFromSuggestion(false);
      // The internal flag is intentionally sticky: an agent writing notes usually
      // writes several, and silently resetting it costs more mistakes than it saves.
      textareaRef.current?.focus();
    } catch (err) {
      toast.error('Could not send that', err instanceof Error ? err.message : undefined);
    } finally {
      setSending(false);
    }
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends, Shift+Enter breaks the line. The convention every agent
    // already has in their fingers.
    if (event.key === 'Enter' && !event.shiftKey && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      void send();
    }
  }

  if (disabled) {
    return (
      <div className="border-line bg-ink-150 border-t px-4 py-3">
        <p className="text-text-dim text-center text-[0.8125rem]">{disabledReason ?? 'This conversation is closed.'}</p>
      </div>
    );
  }

  const canSend = Boolean(body.trim() || attachments.length);

  return (
    <div
      className={cn(
        'border-t transition-colors',
        internal ? 'border-warn/40 bg-warn/[0.04]' : 'border-line bg-ink-150',
      )}
    >
      {attachments.length ? (
        <div className="border-line flex flex-wrap gap-1.5 border-b px-3 py-2">
          {attachments.map((attachment, i) => (
            <span
              key={i}
              className="border-line bg-ink-100 flex items-center gap-1.5 rounded-[2px] border py-1 pr-1 pl-2"
            >
              <span className="text-text-mid max-w-[10rem] truncate text-[0.75rem]">{attachment.name}</span>
              <span className="numeric text-text-dim text-[0.625rem]">{bytes(attachment.size)}</span>
              <button
                onClick={() => setAttachments((prev) => prev.filter((_, index) => index !== i))}
                className="text-text-dim hover:text-crit p-0.5 transition-colors"
                aria-label={`Remove ${attachment.name}`}
              >
                <IconClose size={10} />
              </button>
            </span>
          ))}
        </div>
      ) : null}

      {fromSuggestion ? (
        <div className="border-line flex items-center gap-2 border-b px-3 py-1.5">
          <Badge tone="ai">
            <IconSpark size={9} />
            drafted by the assistant
          </Badge>
          <span className="text-text-dim text-[0.75rem]">Edit it before sending — it will be marked as a suggestion.</span>
        </div>
      ) : null}

      <div className="flex items-end gap-2 px-3 py-2.5">
        <textarea
          ref={textareaRef}
          value={body}
          onChange={(e) => {
            setBody(e.target.value);
            onTyping?.();
          }}
          onKeyDown={onKeyDown}
          rows={1}
          placeholder={internal ? 'Write a note for the team' : placeholder}
          aria-label={internal ? 'Internal note' : 'Reply'}
          className="max-h-[200px] min-h-8 flex-1 resize-none border-transparent bg-transparent px-0 py-1 text-[0.8125rem] leading-relaxed focus:border-transparent focus-visible:outline-none"
        />

        <div className="flex shrink-0 items-center gap-0.5 pb-0.5">
          <input ref={imageRef} type="file" accept="image/*" multiple hidden onChange={(e) => void upload(e.target.files)} />
          <input ref={fileRef} type="file" multiple hidden onChange={(e) => void upload(e.target.files)} />

          <IconButton label="Attach an image" onClick={() => imageRef.current?.click()} disabled={uploading}>
            {uploading ? <Spinner size={12} /> : <IconImage size={14} />}
          </IconButton>
          <IconButton label="Attach a file" onClick={() => fileRef.current?.click()} disabled={uploading}>
            <IconPaperclip size={14} />
          </IconButton>
          <VoiceButton onRecorded={(file) => void upload(fileListOf(file))} />

          {allowInternal ? (
            <IconButton
              label={internal ? 'Switch back to a customer reply' : 'Write an internal note instead'}
              onClick={() => setInternal((v) => !v)}
              className={internal ? 'text-warn border-warn/40' : undefined}
            >
              <span className="mono-label">N</span>
            </IconButton>
          ) : null}

          <Button
            variant={internal ? 'secondary' : 'primary'}
            onClick={() => void send()}
            disabled={!canSend}
            loading={sending}
            icon={sending ? undefined : <IconSend size={13} />}
            className="ml-1"
          >
            {internal ? 'Save note' : 'Send'}
          </Button>
        </div>
      </div>

      <div className="text-text-dim flex items-center justify-between px-3 pb-2">
        <span className="mono-label">
          {internal ? 'only your team can see this' : 'enter to send · shift + enter for a new line'}
        </span>
        {body.length > 3000 ? (
          <span className={cn('numeric text-[0.625rem]', body.length > 7600 ? 'text-crit' : 'text-warn')}>
            {body.length} / 8000
          </span>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Voice note recording. Held entirely in the browser and sent as an audio
 * attachment — nothing is transcribed, so nothing can be misattributed to the
 * speaker.
 */
function VoiceButton({ onRecorded }: { onRecorded: (file: File) => void }) {
  const toast = useToast();
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [recording]);

  async function start() {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      toast.warn('Recording is not available', 'This browser does not expose a microphone to the page.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        // Release the microphone immediately; leaving it open shows a recording
        // indicator in the browser long after the user stopped.
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size > 0) {
          onRecorded(new File([blob], `voice-note-${Date.now()}.webm`, { type: blob.type }));
        }
      };
      recorder.start();
      recorderRef.current = recorder;
      setSeconds(0);
      setRecording(true);
    } catch {
      toast.warn('Microphone blocked', 'Allow microphone access for this site, then try again.');
    }
  }

  function stop() {
    recorderRef.current?.stop();
    recorderRef.current = null;
    setRecording(false);
  }

  if (recording) {
    return (
      <button
        onClick={stop}
        className="border-crit/40 bg-crit/10 flex h-7 items-center gap-1.5 rounded-[2px] border px-2 transition-colors"
        aria-label="Stop recording and attach"
      >
        <span className="bg-crit live-dot size-1.5 rounded-[1px]" />
        <span className="numeric text-crit text-[0.6875rem]">
          {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
        </span>
      </button>
    );
  }

  return (
    <IconButton label="Record a voice note" onClick={() => void start()}>
      <IconMic size={14} />
    </IconButton>
  );
}

/** MediaRecorder gives a File; the upload helper expects a FileList-like array. */
function fileListOf(file: File): FileList {
  const transfer = new DataTransfer();
  transfer.items.add(file);
  return transfer.files;
}

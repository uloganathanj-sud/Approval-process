import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ClipboardEvent, type KeyboardEvent } from 'react';
import { AtSign, CornerUpLeft, ExternalLink, ImagePlus, Loader2, RefreshCw, SendHorizontal, X } from 'lucide-react';
import { DEPARTMENTS, DEPARTMENT_LABELS, type StyleComment, type WorkspaceUser } from '../types/plm.ts';
import { plmApi } from '../lib/api.ts';
import { extractDriveFileId } from '../lib/googleDrive.ts';
import { IS_GAS } from '../lib/platform.ts';
import { DriveImage } from './DriveImage.tsx';

interface ChatSpaceProps {
  styleId: string;
  comments: StyleComment[];
  onCommentsChange: (comments: StyleComment[]) => void;
  currentUser: WorkspaceUser;
  users: WorkspaceUser[];
  driveConnected: boolean;
  onDriveSignIn: () => Promise<void>;
  uploadImage: (file: File | Blob, filename: string) => Promise<string>;
  onOpenImage: (url: string) => void;
}

const AVATAR_COLORS = ['#0ea5e9', '#8b5cf6', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#14b8a6', '#6366f1'];
const MAX_IMAGES = 6;

function avatarColor(key: string): string {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

function timeLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
}

/** Splits "> quoted" lines (a reply) from the message itself. */
function splitQuote(body: string): { quote: string[]; text: string } {
  const lines = body.split('\n');
  const quote: string[] = [];
  while (lines.length && lines[0].startsWith('> ')) quote.push(lines.shift()!.slice(2));
  return { quote, text: lines.join('\n').trim() };
}

/** Message text with @mentions shown as chips. */
function RichText({ text }: { text: string }) {
  const parts = text.split(/(@[a-zA-Z0-9._@-]+)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith('@') && p.length > 1 ? (
          <span key={i} className="px-1 rounded bg-blue-50 text-blue-700 font-medium">
            {p}
          </span>
        ) : (
          <span key={i}>{p}</span>
        )
      )}
    </>
  );
}

/** A Google Chat style conversation for one style: grouped messages, replies, @mentions and pasted images. */
export function ChatSpace({
  styleId,
  comments,
  onCommentsChange,
  currentUser,
  users,
  driveConnected,
  onDriveSignIn,
  uploadImage,
  onOpenImage,
}: ChatSpaceProps) {
  const [body, setBody] = useState('');
  const [replyTo, setReplyTo] = useState<StyleComment | null>(null);
  const [images, setImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [posting, setPosting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Keep the newest message in view, like a chat app.
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [comments.length]);

  // Pick up new messages from others while the chat is open.
  useEffect(() => {
    const timer = window.setInterval(() => {
      plmApi.getComments(styleId).then(onCommentsChange).catch(() => undefined);
    }, 20000);
    return () => window.clearInterval(timer);
  }, [styleId, onCommentsChange]);

  // Grow the box with the text (up to about 6 lines).
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [body]);

  const mentionOptions = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    return [
      ...DEPARTMENTS.map((d) => ({ handle: d, label: DEPARTMENT_LABELS[d], kind: 'Team' })),
      ...users.map((u) => ({ handle: u.Email.split('@')[0], label: u.Name, kind: u.Role })),
    ]
      .filter((o) => o.handle.toLowerCase().includes(q) || o.label.toLowerCase().includes(q))
      .slice(0, 8);
  }, [mentionQuery, users]);

  const people = useMemo(() => new Set(comments.map((c) => c.Author_Email)).size, [comments]);

  const updateBody = (val: string) => {
    setBody(val);
    const match = val.match(/@([a-zA-Z0-9._-]*)$/);
    setMentionQuery(match ? match[1] : null);
    setMentionIndex(0);
  };

  const insertMention = (handle: string) => {
    setBody((b) => b.replace(/@([a-zA-Z0-9._-]*)$/, `@${handle} `));
    setMentionQuery(null);
    inputRef.current?.focus();
  };

  const addImages = async (files: Array<File | Blob>, namer: (f: File | Blob, i: number) => string) => {
    if (!files.length) return;
    setError(null);
    setUploading(true);
    try {
      for (let i = 0; i < files.length && images.length + i < MAX_IMAGES; i++) {
        const url = await uploadImage(files[i], namer(files[i], i));
        setImages((prev) => (prev.length < MAX_IMAGES ? [...prev, url] : prev));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not attach the image.');
    } finally {
      setUploading(false);
    }
  };

  const send = async () => {
    const text = body.trim();
    if ((!text && images.length === 0) || posting || uploading) return;
    let full = text;
    if (replyTo) {
      const quoted = splitQuote(replyTo.Body).text.replace(/\s+/g, ' ').slice(0, 140) || '(image)';
      full = `> ${replyTo.Author_Name}: ${quoted}\n${text}`;
    }
    setError(null);
    setPosting(true);
    try {
      onCommentsChange(await plmApi.postComment(styleId, full, images));
      setBody('');
      setImages([]);
      setReplyTo(null);
      setMentionQuery(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the message.');
    } finally {
      setPosting(false);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentionQuery !== null && mentionOptions.length) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setMentionIndex((i) => (i + 1) % mentionOptions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setMentionIndex((i) => (i - 1 + mentionOptions.length) % mentionOptions.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        insertMention(mentionOptions[mentionIndex].handle);
        return;
      }
      if (e.key === 'Escape') {
        setMentionQuery(null);
        return;
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const blobs = Array.from(e.clipboardData?.items || [])
      .filter((it) => it.type.startsWith('image/'))
      .map((it) => it.getAsFile())
      .filter((b): b is File => Boolean(b));
    if (!blobs.length) return;
    e.preventDefault();
    addImages(blobs, (b) => `${styleId}_paste_${Date.now()}.${(b.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`);
  };

  const refresh = async () => {
    setRefreshing(true);
    try {
      onCommentsChange(await plmApi.getComments(styleId));
    } catch {
      /* keep what we have */
    } finally {
      setRefreshing(false);
    }
  };

  // Build the rows: a day divider when the day changes, and a header only when the sender changes.
  let lastDay = '';
  let lastAuthor = '';
  let lastTime = 0;

  return (
    <div className="bg-panel border border-slate-200 rounded-xl overflow-hidden flex flex-col">
      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-bold text-slate-900 truncate"># {styleId}</div>
          <div className="text-[11px] text-slate-500">
            {comments.length} message{comments.length === 1 ? '' : 's'} · {people} {people === 1 ? 'person' : 'people'} · @mention a team or a person to notify them
          </div>
        </div>
        <button
          type="button"
          onClick={refresh}
          aria-label="Check for new messages"
          className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
        </button>
      </div>

      <div ref={listRef} className="h-[min(56vh,520px)] overflow-y-auto px-3 py-3 bg-slate-50/60" aria-live="polite">
        {comments.length === 0 ? (
          <div className="h-full grid place-items-center text-center px-6">
            <div>
              <div className="mx-auto mb-3 w-12 h-12 rounded-2xl bg-brand text-on-brand grid place-items-center text-xl font-bold">
                #
              </div>
              <p className="text-sm font-semibold text-slate-900">Start the conversation on {styleId}</p>
              <p className="text-xs text-slate-500 mt-1">
                Type @Merch, @Trims or a person&apos;s name to notify them. Paste a screenshot with Ctrl+V.
              </p>
            </div>
          </div>
        ) : (
          comments.map((c) => {
            const day = new Date(c.Created_At).toDateString();
            const t = Date.parse(c.Created_At);
            const newDay = day !== lastDay;
            const grouped = !newDay && c.Author_Email === lastAuthor && t - lastTime < 5 * 60 * 1000;
            lastDay = day;
            lastAuthor = c.Author_Email;
            lastTime = t;
            const mine = c.Author_Email.toLowerCase() === currentUser.Email.toLowerCase();
            const { quote, text } = splitQuote(c.Body || '');
            return (
              <div key={c.Comment_ID}>
                {newDay && (
                  <div className="flex items-center gap-3 my-3" role="separator">
                    <span className="flex-1 h-px bg-slate-200" />
                    <span className="text-[11px] font-semibold text-slate-500">{dayLabel(c.Created_At)}</span>
                    <span className="flex-1 h-px bg-slate-200" />
                  </div>
                )}
                <div className={`group relative flex gap-3 px-2 rounded-lg hover:bg-slate-100/70 ${grouped ? 'py-0.5' : 'pt-2 pb-0.5'}`}>
                  <div className="w-8 shrink-0">
                    {grouped ? (
                      <span className="hidden group-hover:block text-[10px] text-slate-400 pt-1 text-right">{timeLabel(c.Created_At)}</span>
                    ) : (
                      <span
                        className="w-8 h-8 rounded-full grid place-items-center text-xs font-bold text-white"
                        style={{ background: avatarColor(c.Author_Email) }}
                        aria-hidden="true"
                      >
                        {(c.Author_Name || '?')[0].toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    {!grouped && (
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <span className="text-sm font-semibold text-slate-900">{mine ? 'You' : c.Author_Name}</span>
                        <span className="text-[11px] text-slate-500">{c.Author_Role}</span>
                        <span className="text-[11px] text-slate-400">{timeLabel(c.Created_At)}</span>
                      </div>
                    )}
                    {quote.length > 0 && (
                      <div className="mt-1 mb-1 pl-2.5 border-l-2 border-blue-500 text-xs text-slate-500 line-clamp-2">
                        {quote.join(' ')}
                      </div>
                    )}
                    {text && (
                      <p className="text-sm text-slate-800 whitespace-pre-wrap break-words">
                        <RichText text={text} />
                      </p>
                    )}
                    {c.Attachments?.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-2">
                        {c.Attachments.map((url, i) => (
                          <div key={i} className="flex flex-col gap-1">
                            <button
                              type="button"
                              onClick={() => onOpenImage(url)}
                              className="w-40 h-28 rounded-lg border border-slate-200 overflow-hidden bg-slate-100 hover:border-blue-500 cursor-pointer"
                              title="Open the full image"
                            >
                              <DriveImage
                                src={url}
                                alt={`Image ${i + 1} from ${c.Author_Name}`}
                                driveConnected={driveConnected}
                                className="w-full h-full object-cover"
                              />
                            </button>
                            {extractDriveFileId(url) && (
                              <a
                                href={url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] text-blue-600 hover:text-blue-800"
                              >
                                Open in Drive <ExternalLink className="w-3 h-3" aria-hidden="true" />
                              </a>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="absolute right-2 -top-3 hidden group-hover:flex group-focus-within:flex items-center gap-0.5 bg-panel border border-slate-200 rounded-lg shadow-sm p-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setReplyTo(c);
                        inputRef.current?.focus();
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                    >
                      <CornerUpLeft className="w-3.5 h-3.5" aria-hidden="true" />
                      Reply
                    </button>
                    {!mine && (
                      <button
                        type="button"
                        onClick={() => {
                          const handle = c.Author_Email.split('@')[0];
                          setBody((b) => `${b}${b && !b.endsWith(' ') ? ' ' : ''}@${handle} `);
                          inputRef.current?.focus();
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                      >
                        <AtSign className="w-3.5 h-3.5" aria-hidden="true" />
                        Mention
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Composer */}
      <div className="relative border-t border-slate-200 p-3 space-y-2">
        {error && <div className="p-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md">{error}</div>}

        {mentionQuery !== null && mentionOptions.length > 0 && (
          <div
            role="listbox"
            aria-label="People and teams"
            className="absolute bottom-full left-3 mb-1 w-80 bg-panel border border-slate-200 rounded-xl shadow-xl z-20 overflow-hidden"
          >
            <div className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Mention</div>
            {mentionOptions.map((o, i) => (
              <button
                key={o.kind + o.handle}
                type="button"
                role="option"
                aria-selected={i === mentionIndex}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insertMention(o.handle)}
                className={`w-full text-left px-3 py-2 flex items-center gap-2.5 cursor-pointer ${
                  i === mentionIndex ? 'bg-blue-50' : 'hover:bg-slate-50'
                }`}
              >
                <span
                  className="w-6 h-6 rounded-full grid place-items-center text-[10px] font-bold text-white shrink-0"
                  style={{ background: o.kind === 'Team' ? 'var(--t-violet)' : avatarColor(o.handle) }}
                  aria-hidden="true"
                >
                  {o.kind === 'Team' ? '#' : o.label[0]?.toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold text-slate-900 truncate">{o.label}</span>
                  <span className="block text-[11px] text-slate-500 truncate">
                    @{o.handle} · {o.kind}
                  </span>
                </span>
              </button>
            ))}
          </div>
        )}

        {replyTo && (
          <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-slate-50 border-l-2 border-blue-500 text-xs">
            <CornerUpLeft className="w-3.5 h-3.5 mt-0.5 text-blue-600 shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-slate-900">Replying to {replyTo.Author_Name}</div>
              <div className="text-slate-500 truncate">{splitQuote(replyTo.Body).text || '(image)'}</div>
            </div>
            <button type="button" onClick={() => setReplyTo(null)} aria-label="Cancel reply" className="text-slate-500 hover:text-slate-900 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {images.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {images.map((url, i) => (
              <div key={url} className="relative w-20 h-16 rounded-lg border border-slate-200 overflow-hidden bg-slate-50">
                <DriveImage src={url} alt={`Image ${i + 1} to send`} driveConnected={driveConnected} className="w-full h-full object-cover" />
                <button
                  type="button"
                  onClick={() => setImages((prev) => prev.filter((_, j) => j !== i))}
                  className="absolute top-0.5 right-0.5 p-0.5 bg-black/70 text-white rounded-full hover:bg-red-600 cursor-pointer"
                  aria-label="Remove image"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-end gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-2 py-1.5 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-600/15">
          <button
            type="button"
            onClick={() => {
              updateBody(`${body}${body && !body.endsWith(' ') ? ' ' : ''}@`);
              inputRef.current?.focus();
            }}
            aria-label="Mention someone"
            className="p-2 rounded-full text-slate-500 hover:text-slate-900 hover:bg-slate-200 cursor-pointer"
          >
            <AtSign className="w-4 h-4" aria-hidden="true" />
          </button>
          <label
            className={`p-2 rounded-full text-slate-500 hover:text-slate-900 hover:bg-slate-200 cursor-pointer ${uploading ? 'opacity-50' : ''}`}
            title="Add image"
          >
            {uploading ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <ImagePlus className="w-4 h-4" aria-hidden="true" />}
            <span className="sr-only">Add image</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              multiple
              disabled={uploading}
              onChange={(e: ChangeEvent<HTMLInputElement>) => {
                const files = Array.from(e.target.files || []);
                e.target.value = '';
                addImages(files, (f) => (driveConnected ? `${styleId}_comment_${Date.now()}_${(f as File).name}` : (f as File).name));
              }}
              className="sr-only"
            />
          </label>
          <textarea
            ref={inputRef}
            rows={1}
            value={body}
            onChange={(e) => updateBody(e.target.value)}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            aria-label={`Message ${styleId}`}
            placeholder={`Message #${styleId} · @mention, Ctrl+V to paste an image`}
            className="flex-1 bg-transparent py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none resize-none"
          />
          <button
            type="button"
            onClick={send}
            disabled={posting || uploading || (!body.trim() && images.length === 0)}
            aria-label="Send"
            className="w-9 h-9 grid place-items-center rounded-full bg-brand text-on-brand shadow-brand disabled:opacity-40 disabled:shadow-none cursor-pointer shrink-0"
          >
            {posting ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <SendHorizontal className="w-4 h-4" aria-hidden="true" />}
          </button>
        </div>
        <div className="flex flex-wrap justify-between gap-2 px-1 text-[11px] text-slate-500">
          <span>
            <kbd className="font-mono">Enter</kbd> to send · <kbd className="font-mono">Shift+Enter</kbd> new line
          </span>
          {IS_GAS || driveConnected ? (
            <span className="text-emerald-700">Images are saved to Google Drive</span>
          ) : (
            <button type="button" onClick={onDriveSignIn} className="text-blue-600 hover:text-blue-800 underline cursor-pointer">
              Connect Drive to share images
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

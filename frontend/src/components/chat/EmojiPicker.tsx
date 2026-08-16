import { Smile } from 'lucide-react';

/** Emoji populer — kerja & ekspresi (Panji: kirim emoticon di chat). */
const EMOJIS = [
  '😀', '😂', '😊', '😅', '🤣', '😉', '😍', '😘',
  '😎', '🤔', '😴', '🥳', '😭', '😤', '😇', '🤗',
  '👍', '👎', '👏', '🙌', '🤝', '💪', '✌️', '👋',
  '❤️', '💯', '⭐', '🔥', '🎉', '🎊', '✅', '❌',
  '⚠️', '📦', '🚚', '🏭', '📋', '📊', '🗂️', '📈',
  '📉', '🕐', '⏰', '📢', '🔔', '🔍', '🛠️', '🧹',
  '🎯', '🏆', '👀', '🙏', '☕', '🍽️', '🚀', '✨',
];

export default function EmojiPicker({ onPick, onClose }: { onPick: (e: string) => void; onClose?: () => void }) {
  return (
    <div className="absolute bottom-full left-0 z-[90] mb-2 w-[248px] rounded-xl border border-border bg-card p-2 shadow-2xl">
      <div className="grid grid-cols-8 gap-0.5">
        {EMOJIS.map((e) => (
          <button
            key={e}
            type="button"
            onClick={() => { onPick(e); onClose?.(); }}
            className="grid size-7 place-items-center rounded-md text-lg transition-colors hover:bg-muted"
            aria-label={`Emoji ${e}`}
          >
            {e}
          </button>
        ))}
      </div>
    </div>
  );
}

export { Smile };

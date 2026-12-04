import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { getPlayerSkin, getTreeSkin } from '../game/cosmetics.ts';
import { fetchTimberLeaderboard, isSupabaseConfigured, type TimberProfileRow } from '../lib/supabase.ts';

interface LeaderboardModalProps {
  open: boolean;
  myProfileId: number | null;
  onOpenHubLeaderboard: () => void;
  onClose: () => void;
}

export function LeaderboardModal({
  open,
  myProfileId,
  onOpenHubLeaderboard,
  onClose,
}: LeaderboardModalProps) {
  const [rows, setRows] = useState<TimberProfileRow[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !isSupabaseConfigured) return;
    let mounted = true;
    setLoading(true);
    fetchTimberLeaderboard(25)
      .then((data) => {
        if (mounted) setRows(data);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <motion.div
        className="pixel-modal wood-panel"
        initial={{ scale: 0.92, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 380, damping: 26 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div className="modal-header-title">
            <h2 className="pixel-title">TOP LUMBERJACKS</h2>
            <p className="modal-sub">Peringkat High Score &amp; Kemenangan Duel Online</p>
          </div>
          <div className="modal-header-actions">
            <button
              type="button"
              className="pixel-btn small btn-gold"
              onClick={onOpenHubLeaderboard}
            >
              HUB RANK ↗
            </button>
            <button
              type="button"
              className="modal-close-btn"
              aria-label="Tutup"
              onClick={onClose}
            >
              ✕
            </button>
          </div>
        </div>

        <div className="modal-scroll-body">

        {loading ? (
          <div className="rooms-empty">Memuat peringkat...</div>
        ) : rows.length === 0 ? (
          <div className="rooms-empty">Belum ada skor tercatat. Jadilah juara #1!</div>
        ) : (
          <div className="rooms-list lb-list">
            {rows.map((row, idx) => {
              const pSkin = getPlayerSkin(row.equipped_player);
              const tSkin = getTreeSkin(row.equipped_tree);
              const isMe = myProfileId !== null && row.id === myProfileId;
              return (
                <div key={row.id} className={`room-item ${isMe ? 'lb-me' : ''}`}>
                  <div className="lb-rank">#{idx + 1}</div>
                  <img
                    src={pSkin.portraitUrl}
                    alt={row.display_name}
                    className="room-avatar pixel-img"
                  />
                  <div className="room-info">
                    <div className="room-title">
                      {row.display_name} {isMe ? '(KAMU)' : ''}
                    </div>
                    <div className="room-meta">
                      {tSkin.name} · {row.wins}W/{row.losses}L · {row.xp} XP
                    </div>
                  </div>
                  <div className="lb-score">{row.best_score}</div>
                </div>
              );
            })}
          </div>
        )}

        </div>
      </motion.div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { getPlayerSkin, getTreeSkin } from '../game/cosmetics.ts';
import { fetchOpenRooms, isSupabaseConfigured, type TimberRoomRow } from '../lib/supabase.ts';
import { buildRoomInviteUrl } from '../lib/telegram.ts';

interface OnlineLobbyModalProps {
  open: boolean;
  playerName: string;
  onChangeName: (name: string) => void;
  activeWaitingRoom: TimberRoomRow | null;
  busy: boolean;
  errorMsg: string | null;
  onQuickMatch: () => void;
  onCreateRoom: (isPublic: boolean) => void;
  onJoinCode: (code: string) => void;
  onCancelWaiting: () => void;
  onClose: () => void;
}

export function OnlineLobbyModal({
  open,
  playerName,
  onChangeName,
  activeWaitingRoom,
  busy,
  errorMsg,
  onQuickMatch,
  onCreateRoom,
  onJoinCode,
  onCancelWaiting,
  onClose,
}: OnlineLobbyModalProps) {
  const [joinInput, setJoinInput] = useState('');
  const [openRooms, setOpenRooms] = useState<TimberRoomRow[]>([]);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open || !isSupabaseConfigured || activeWaitingRoom) return;
    let mounted = true;
    const load = async () => {
      const rooms = await fetchOpenRooms();
      if (mounted) setOpenRooms(rooms);
    };
    void load();
    const timer = window.setInterval(load, 4000);
    return () => {
      mounted = false;
      window.clearInterval(timer);
    };
  }, [open, activeWaitingRoom]);

  if (!open) return null;

  const handleCopyInvite = async (code: string) => {
    const url = buildRoomInviteUrl(code);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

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
            <h2 className="pixel-title">ONLINE 1v1 DUEL</h2>
            <p className="modal-sub">Supabase Realtime · Pohon &amp; ranting identik!</p>
          </div>
          <div className="modal-header-actions">
            <span className="online-badge">LIVE</span>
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

        {!isSupabaseConfigured && (
          <div className="pixel-alert">
            Supabase belum dikonfigurasi di .env.local. Mode Solo tetap bisa dimainkan.
          </div>
        )}

        {errorMsg && <div className="pixel-alert">{errorMsg}</div>}

        {activeWaitingRoom ? (
          <div className="waiting-box">
            <div className="waiting-label">MENUNGGU LAWAN MASUK...</div>
            <div className="waiting-code">#{activeWaitingRoom.code}</div>
            <p className="modal-sub">
              Bagikan kode atau link di bawah ke temanmu. Match otomatis mulai 3-2-1-CHOP begitu
              lawan bergabung!
            </p>
            <div className="waiting-actions">
              <button
                type="button"
                className="pixel-btn btn-gold"
                onClick={() => handleCopyInvite(activeWaitingRoom.code)}
              >
                {copied ? 'LINK TERSALIN!' : 'COPY INVITE LINK'}
              </button>
              <button type="button" className="pixel-btn btn-red" onClick={onCancelWaiting}>
                BATALKAN ROOM
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="name-row">
              <label htmlFor="player-nick" className="pixel-label">
                NICKNAME
              </label>
              <input
                id="player-nick"
                type="text"
                maxLength={24}
                value={playerName}
                onChange={(e) => onChangeName(e.target.value)}
                placeholder="Lumberjack"
                className="pixel-input"
              />
            </div>

            <button
              type="button"
              disabled={busy || !isSupabaseConfigured}
              onClick={onQuickMatch}
              className="pixel-btn btn-green full-width big-cta"
            >
              {busy ? 'MENCARI LAWAN...' : '⚡ QUICK MATCH (1v1 ONLINE)'}
            </button>

            <div className="split-actions">
              <button
                type="button"
                disabled={busy || !isSupabaseConfigured}
                onClick={() => onCreateRoom(true)}
                className="pixel-btn btn-gold"
              >
                CREATE ROOM
              </button>
              <div className="join-inline">
                <input
                  type="text"
                  maxLength={8}
                  value={joinInput}
                  onChange={(e) => setJoinInput(e.target.value.toUpperCase())}
                  placeholder="KODE"
                  className="pixel-input code-input"
                />
                <button
                  type="button"
                  disabled={busy || joinInput.trim().length < 4 || !isSupabaseConfigured}
                  onClick={() => onJoinCode(joinInput)}
                  className="pixel-btn btn-wood"
                >
                  JOIN
                </button>
              </div>
            </div>

            <div className="rooms-section">
              <div className="rooms-header">OPEN DUEL ROOMS ({openRooms.length})</div>
              {openRooms.length === 0 ? (
                <div className="rooms-empty">
                  Belum ada room terbuka. Tap Quick Match atau Create Room!
                </div>
              ) : (
                <div className="rooms-list">
                  {openRooms.map((room) => {
                    const pSkin = getPlayerSkin(room.host_player_skin);
                    const tSkin = getTreeSkin(room.host_tree_skin);
                    return (
                      <div key={room.id} className="room-item">
                        <img
                          src={pSkin.portraitUrl}
                          alt={room.host_name}
                          className="room-avatar pixel-img"
                        />
                        <div className="room-info">
                          <div className="room-title">
                            #{room.code} · {room.host_name}
                          </div>
                          <div className="room-meta">{tSkin.name}</div>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onJoinCode(room.code)}
                          className="pixel-btn small btn-green"
                        >
                          JOIN
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}

        </div>
      </motion.div>
    </div>
  );
}

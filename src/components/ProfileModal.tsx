import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { getPlayerSkin, getTreeSkin, PLAYER_SKINS, TREE_SKINS } from '../game/cosmetics.js';
import type { PlayerSkinId, TreeSkinId } from '../game/types.js';

interface ProfileModalProps {
  open: boolean;
  displayName: string;
  bestScore: number;
  coins: number;
  xp: number;
  wins: number;
  losses: number;
  equippedPlayer: PlayerSkinId;
  equippedTree: TreeSkinId;
  unlockedPlayerCount: number;
  unlockedTreeCount: number;
  saving: boolean;
  onSaveName: (newName: string) => Promise<void>;
  onClose: () => void;
}

export function ProfileModal({
  open,
  displayName,
  bestScore,
  coins,
  xp,
  wins,
  losses,
  equippedPlayer,
  equippedTree,
  unlockedPlayerCount,
  unlockedTreeCount,
  saving,
  onSaveName,
  onClose,
}: ProfileModalProps) {
  const [nameInput, setNameInput] = useState(displayName);
  const [savedToast, setSavedToast] = useState(false);

  useEffect(() => {
    if (open) {
      setNameInput(displayName);
      setSavedToast(false);
    }
  }, [open, displayName]);

  const pSkin = getPlayerSkin(equippedPlayer);
  const tSkin = getTreeSkin(equippedTree);
  const totalSkins = PLAYER_SKINS.length + TREE_SKINS.length;
  const ownedSkins = unlockedPlayerCount + unlockedTreeCount;

  const handleSave = async () => {
    const clean = nameInput.trim().slice(0, 24);
    if (!clean) return;
    await onSaveName(clean);
    setSavedToast(true);
    window.setTimeout(() => setSavedToast(false), 1800);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            className="pixel-modal wood-panel"
            initial={{ scale: 0.9, y: 24, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.92, y: 18, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 360, damping: 26 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div className="modal-header-title">
                <h2 className="pixel-title">PROFIL &amp; PANDUAN</h2>
                <p className="modal-sub">Atur nama leaderboard &amp; lihat statistikmu</p>
              </div>
              <div className="modal-header-actions">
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
              <div className="profile-hero-card">
                <img src={pSkin.portraitUrl} alt={pSkin.name} className="profile-hero-avatar pixel-img" />
                <div className="profile-hero-info">
                  <div className="cosmetic-name">{displayName}</div>
                  <div className="modal-sub">
                    {pSkin.name} · {tSkin.name}
                  </div>
                </div>
                <div className="coin-pill">
                  <span className="coin-dot" />
                  <span>{coins}</span>
                </div>
              </div>

              <div className="name-row">
                <label htmlFor="profile-nick" className="pixel-label">
                  NAMA DI LEADERBOARD
                </label>
                <div className="join-inline">
                  <input
                    id="profile-nick"
                    type="text"
                    maxLength={24}
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    placeholder="Lumberjack"
                    className="pixel-input"
                  />
                  <button
                    type="button"
                    disabled={saving || !nameInput.trim()}
                    onClick={handleSave}
                    className="pixel-btn btn-green"
                  >
                    {saving ? '...' : savedToast ? 'OK!' : 'SIMPAN'}
                  </button>
                </div>
              </div>

              <div className="profile-stats-grid">
                <div className="stat-box">
                  <div className="stat-val">{bestScore}</div>
                  <div className="stat-lbl">BEST SCORE</div>
                </div>
                <div className="stat-box">
                  <div className="stat-val">{xp}</div>
                  <div className="stat-lbl">TOTAL XP</div>
                </div>
                <div className="stat-box">
                  <div className="stat-val">
                    {wins}W/{losses}L
                  </div>
                  <div className="stat-lbl">DUEL 1v1</div>
                </div>
                <div className="stat-box">
                  <div className="stat-val">
                    {ownedSkins}/{totalSkins}
                  </div>
                  <div className="stat-lbl">KOLEKSI SKIN</div>
                </div>
              </div>

              <div className="guide-box">
                <div className="pixel-label">CARA MAIN &amp; MEKANIK</div>
                <ul className="guide-list">
                  <li>
                    <strong>Tebang Kiri / Kanan:</strong> Tap sisi layar (atau <code>A/D</code>,{' '}
                    <code>←/→</code>) &amp; hindari dahan yang turun.
                  </li>
                  <li>
                    <strong>Kayu Keras (×2–×10):</strong> Di skor tinggi muncul batang bercincin
                    yang harus dipukul berkali-kali sampai retak &amp; pecah!
                  </li>
                  <li>
                    <strong>Chainsaw Fever:</strong> Penuhkan bar 100% untuk mematahkan dahan &amp;
                    2x damage — hati-hati, <em>mode Chainsaw tidak menambah waktu!</em>
                  </li>
                </ul>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { PLAYER_SKINS, TREE_SKINS } from '../game/cosmetics.js';
import type { PlayerSkinId, TreeSkinId } from '../game/types.js';

interface ShopModalProps {
  open: boolean;
  initialTab?: 'player' | 'tree';
  coins: number;
  unlockedPlayers: PlayerSkinId[];
  unlockedTrees: TreeSkinId[];
  equippedPlayer: PlayerSkinId;
  equippedTree: TreeSkinId;
  busyId: string | null;
  errorMsg: string | null;
  onUnlockOrEquip: (kind: 'player' | 'tree', skinId: string, isUnlocked: boolean) => void;
  onClose: () => void;
}

export function ShopModal({
  open,
  initialTab = 'player',
  coins,
  unlockedPlayers,
  unlockedTrees,
  equippedPlayer,
  equippedTree,
  busyId,
  errorMsg,
  onUnlockOrEquip,
  onClose,
}: ShopModalProps) {
  const [tab, setTab] = useState<'player' | 'tree'>(initialTab);

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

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
                <h2 className="pixel-title">SKINS &amp; WORLD TREES</h2>
                <p className="modal-sub">Koleksi penebang &amp; spesies pohon dunia</p>
              </div>
              <div className="modal-header-actions">
                <div className="coin-pill">
                  <span className="coin-dot" />
                  <span>{coins}</span>
                </div>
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

            <div className="modal-tabs">
              <button
                type="button"
                className={`pixel-tab ${tab === 'player' ? 'active' : ''}`}
                onClick={() => setTab('player')}
              >
                LUMBERJACKS ({unlockedPlayers.length}/{PLAYER_SKINS.length})
              </button>
              <button
                type="button"
                className={`pixel-tab ${tab === 'tree' ? 'active' : ''}`}
                onClick={() => setTab('tree')}
              >
                WORLD TREES ({unlockedTrees.length}/{TREE_SKINS.length})
              </button>
            </div>

            {errorMsg && <div className="pixel-alert">{errorMsg}</div>}

            <div className="cosmetic-grid">
              {tab === 'player'
                ? PLAYER_SKINS.map((skin, idx) => {
                    const unlocked = unlockedPlayers.includes(skin.id);
                    const equipped = equippedPlayer === skin.id;
                    const affordable = coins >= skin.cost;
                    const isBusy = busyId === `player:${skin.id}`;

                    return (
                      <motion.div
                        key={skin.id}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: idx * 0.03, type: 'spring', stiffness: 380, damping: 28 }}
                        className={`cosmetic-card ${equipped ? 'equipped' : ''}`}
                      >
                        <img
                          src={skin.portraitUrl}
                          alt={skin.name}
                          className="cosmetic-thumb pixel-img"
                        />
                        <div className="cosmetic-meta">
                          <div className="cosmetic-name">{skin.name}</div>
                          <div className="cosmetic-desc">{skin.tagline}</div>
                        </div>
                        <motion.button
                          whileTap={{ scale: 0.95 }}
                          type="button"
                          disabled={isBusy || equipped || (!unlocked && !affordable)}
                          onClick={() => onUnlockOrEquip('player', skin.id, unlocked)}
                          className={`pixel-btn small ${
                            equipped
                              ? 'btn-equipped'
                              : unlocked
                                ? 'btn-green'
                                : affordable
                                  ? 'btn-gold'
                                  : 'btn-locked'
                          }`}
                        >
                          {isBusy
                            ? '...'
                            : equipped
                              ? 'DIPAKAI'
                              : unlocked
                                ? 'PAKAI'
                                : `${skin.cost} COINS`}
                        </motion.button>
                      </motion.div>
                    );
                  })
                : TREE_SKINS.map((tree, idx) => {
                    const unlocked = unlockedTrees.includes(tree.id);
                    const equipped = equippedTree === tree.id;
                    const affordable = coins >= tree.cost;
                    const isBusy = busyId === `tree:${tree.id}`;

                    return (
                      <motion.div
                        key={tree.id}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: idx * 0.03, type: 'spring', stiffness: 380, damping: 28 }}
                        className={`cosmetic-card ${equipped ? 'equipped' : ''}`}
                      >
                        <img
                          src={tree.cardUrl}
                          alt={tree.name}
                          className="cosmetic-thumb pixel-img"
                        />
                        <div className="cosmetic-meta">
                          <div className="cosmetic-name">{tree.name}</div>
                          <div className="cosmetic-desc">{tree.species}</div>
                        </div>
                        <motion.button
                          whileTap={{ scale: 0.95 }}
                          type="button"
                          disabled={isBusy || equipped || (!unlocked && !affordable)}
                          onClick={() => onUnlockOrEquip('tree', tree.id, unlocked)}
                          className={`pixel-btn small ${
                            equipped
                              ? 'btn-equipped'
                              : unlocked
                                ? 'btn-green'
                                : affordable
                                  ? 'btn-gold'
                                  : 'btn-locked'
                          }`}
                        >
                          {isBusy
                            ? '...'
                            : equipped
                              ? 'DIPAKAI'
                              : unlocked
                                ? 'PAKAI'
                                : `${tree.cost} COINS`}
                        </motion.button>
                      </motion.div>
                    );
                  })}
            </div>

            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

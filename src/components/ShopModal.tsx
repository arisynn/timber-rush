import { useState } from 'react';
import { motion } from 'framer-motion';
import { PLAYER_SKINS, TREE_SKINS } from '../game/cosmetics.ts';
import type { PlayerSkinId, TreeSkinId } from '../game/types.ts';

interface ShopModalProps {
  open: boolean;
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
  const [tab, setTab] = useState<'player' | 'tree'>('player');

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <motion.div
        className="pixel-modal"
        initial={{ scale: 0.92, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 380, damping: 26 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h2 className="pixel-title">WARDROBE &amp; TREES</h2>
            <p className="modal-sub">Pilih karakter &amp; spesies pohon dunia favoritmu</p>
          </div>
          <div className="coin-pill">
            <span className="coin-dot" />
            <span>{coins} COINS</span>
          </div>
        </div>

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
            ? PLAYER_SKINS.map((skin) => {
                const unlocked = unlockedPlayers.includes(skin.id);
                const equipped = equippedPlayer === skin.id;
                const affordable = coins >= skin.cost;
                const isBusy = busyId === `player:${skin.id}`;

                return (
                  <div key={skin.id} className={`cosmetic-card ${equipped ? 'equipped' : ''}`}>
                    <img
                      src={skin.portraitUrl}
                      alt={skin.name}
                      className="cosmetic-thumb pixel-img"
                    />
                    <div className="cosmetic-meta">
                      <div className="cosmetic-name">{skin.name}</div>
                      <div className="cosmetic-desc">{skin.tagline}</div>
                    </div>
                    <button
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
                          ? 'EQUIPPED'
                          : unlocked
                            ? 'EQUIP'
                            : `${skin.cost} COINS`}
                    </button>
                  </div>
                );
              })
            : TREE_SKINS.map((tree) => {
                const unlocked = unlockedTrees.includes(tree.id);
                const equipped = equippedTree === tree.id;
                const affordable = coins >= tree.cost;
                const isBusy = busyId === `tree:${tree.id}`;

                return (
                  <div key={tree.id} className={`cosmetic-card ${equipped ? 'equipped' : ''}`}>
                    <div className="tree-preview-wrap">
                      <img
                        src={tree.backdropUrl}
                        alt={tree.name}
                        className="cosmetic-thumb pixel-img"
                      />
                      <span
                        className="tree-bark-swatch"
                        style={{
                          background: `linear-gradient(90deg, ${tree.barkBase} 55%, ${tree.leafMain} 55%)`,
                        }}
                      />
                    </div>
                    <div className="cosmetic-meta">
                      <div className="cosmetic-name">{tree.name}</div>
                      <div className="cosmetic-desc">{tree.species}</div>
                    </div>
                    <button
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
                          ? 'EQUIPPED'
                          : unlocked
                            ? 'EQUIP'
                            : `${tree.cost} COINS`}
                    </button>
                  </div>
                );
              })}
        </div>

        <div className="modal-footer">
          <button type="button" className="pixel-btn btn-wood" onClick={onClose}>
            TUTUP
          </button>
        </div>
      </motion.div>
    </div>
  );
}

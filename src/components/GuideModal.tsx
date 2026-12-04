import { AnimatePresence, motion } from 'framer-motion';

interface GuideModalProps {
  open: boolean;
  onOpenHubProfile: () => void;
  onClose: () => void;
}

export function GuideModal({ open, onOpenHubProfile, onClose }: GuideModalProps) {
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
                <h2 className="pixel-title">CARA MAIN</h2>
                <p className="modal-sub">Aturan tebang &amp; ekosistem JorjiGame</p>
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
              <div className="guide-box">
                <div className="pixel-label">MEKANIK TIMBER RUSH</div>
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

              <div className="guide-box">
                <div className="pixel-label">PROFIL &amp; KOIN TERHUBUNG</div>
                <p className="modal-sub" style={{ marginTop: 0 }}>
                  Skor, XP, dan koinmu otomatis masuk ke <strong>JorjiGame Hub</strong> &amp; akun
                  Telegram. Ubah nama atau lihat statistik lengkapmu langsung di Hub.
                </p>
                <button
                  type="button"
                  onClick={onOpenHubProfile}
                  className="pixel-btn btn-gold full-width"
                >
                  BUKA PROFIL JORJIGAME ↗
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

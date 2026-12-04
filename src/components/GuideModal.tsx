import { AnimatePresence, motion } from 'framer-motion';

interface GuideModalProps {
  open: boolean;
  onClose: () => void;
}

export function GuideModal({ open, onClose }: GuideModalProps) {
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
                    <strong>Poin &amp; Level:</strong> Lv.1 = <code>+1 pt</code>/kayu, naik bertahap hingga{' '}
                    <code>+5 pts</code> di Lv.11+. Tiap naik level memicu gelombang aman + bonus timer!
                  </li>
                  <li>
                    <strong>Kayu Retak (×2–×10):</strong> Retakkan batang berlapis besi — memecahkan
                    kayu <strong>×3–×10</strong> memberi <strong>bonus timer ekstra</strong> &amp; poin tambahan!
                  </li>
                  <li>
                    <strong>Chainsaw Fever &amp; Item:</strong> Saat Fever aktif, kapak berubah jadi
                    chainsaw — <strong>nebang 2× lebih cepat</strong> (langsung belah kayu ×2) &amp;{' '}
                    <strong>kebal dari dahan</strong> dengan <em>Safe Exit</em>! Tangkap <em>Chrono</em>,{' '}
                    <em>Bolt</em>, dan <em>Gem</em> untuk bonus ekstra.
                  </li>
                </ul>
              </div>

              <div className="guide-box">
                <div className="pixel-label">PROFIL &amp; KOIN TERHUBUNG</div>
                <p className="modal-sub" style={{ marginTop: 0 }}>
                  Skor, XP, dan koinmu otomatis tersinkronisasi dengan <strong>JorjiGame Hub</strong>{' '}
                  &amp; akun Telegram <code>@JorjiGameBot</code>.
                </p>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

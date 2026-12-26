import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'banner' | 'compact' | 'settings';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'compact' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'settings') {
      return (
        <p className="text-sm text-[#3674DE] dark:text-[#85B4FB]">
          Uygulama bu cihaza yüklenmiş durumda ve çevrimdışı çalışıyor.
        </p>
      );
    }
    return null;
  }

  const handleAction = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  if (variant === 'banner' && !isInstallable && !isIOS) {
    return null;
  }

  return (
    <>
      {variant === 'banner' ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-4 px-5 rounded-xl border border-[#D5E4FB] dark:border-[#213452] bg-[#F1F6FE] dark:bg-[#131F33]">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-[#14181F] dark:text-[#EDF1F7]">
              Sözce’yi cihazına yükle
            </p>
            <p className="text-xs text-[#4A5968] dark:text-[#9AA8B8]">
              Ana ekrandan tam ekran aç, internet bağlantısı olmadan tüm A1–C2 kütüphaneyi çalış.
            </p>
          </div>
          <button
            type="button"
            onClick={handleAction}
            className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 text-xs font-semibold rounded-lg bg-[#4F8FF7] text-white hover:bg-[#3674DE] dark:bg-[#4F8FF7] dark:hover:bg-[#649FF9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>{isIOS ? 'Ana Ekrana Ekle' : 'Uygulamayı Yükle'}</span>
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={handleAction}
          className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 text-sm font-medium rounded-lg border border-[#D4DBE3] dark:border-[#2A3644] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7] hover:border-[#4F8FF7] dark:hover:border-[#74A8FA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          <span>{isInstallable ? 'Uygulamayı Yükle' : isIOS ? 'iPhone / iPad’e Yükle' : 'Yükleme Talimatı'}</span>
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#2A3644] p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <h3 id="pwa-guide-title" className="text-lg font-semibold text-[#14181F] dark:text-[#EDF1F7]">
                {isIOS ? 'iPhone / iPad’e Yükleme' : 'Tarayıcıdan Yükleme'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#526071] hover:bg-[#F1F4F7] dark:text-[#9AA8B8] dark:hover:bg-[#222C38] cursor-pointer"
                aria-label="Kapat"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-3 text-sm text-[#394654] dark:text-[#C5D0DC] list-decimal list-inside">
                <li>
                  Safari araç çubuğundaki <Share className="inline w-4 h-4 mx-0.5 align-text-bottom" aria-hidden="true" />{' '}
                  <strong>Paylaş</strong> simgesine dokun.
                </li>
                <li>
                  Listede aşağı kaydırıp <strong>Ana Ekrana Ekle</strong> seçeneğine dokun.
                </li>
                <li>
                  Sağ üstten <strong>Ekle</strong> düğmesine basarak kurulumu tamamla.
                </li>
              </ol>
            ) : (
              <p className="mt-4 text-sm leading-relaxed text-[#394654] dark:text-[#C5D0DC]">
                Tarayıcının adres çubuğundaki yükleme simgesine veya menüden{' '}
                <strong>“Uygulamayı yükle / Ana ekrana ekle”</strong> seçeneğine tıklayarak Sözce’yi çevrimdışı
                çalışan masaüstü veya mobil uygulama olarak kurabilirsin.
              </p>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full min-h-[44px] rounded-lg bg-[#4F8FF7] text-white text-sm font-semibold hover:bg-[#3674DE] transition-colors cursor-pointer"
            >
              Anladım
            </button>
          </div>
        </div>
      )}
    </>
  );
};

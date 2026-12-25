import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-5 left-4 z-40 inline-flex items-center gap-2 rounded-lg border border-[#D97706]/40 bg-[#FFFBEB] dark:bg-[#2A1E0A] px-3.5 py-2 text-xs font-medium text-[#92400E] dark:text-[#FCD34D] shadow-sm"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Çevrimdışı mod — tüm veriler cihazında güvende</span>
    </div>
  );
};

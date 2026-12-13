import { useLocation } from 'react-router-dom';
import { MessageCircle } from 'lucide-react';
import { EVENT_CONFIG } from '../../config/event';

export function FloatingWhatsAppButton() {
  const location = useLocation();

  // Keep clear of the mobile sticky registration bar and device safe area.
  const mobileBottomClass =
    location.pathname === '/register'
      ? 'bottom-[calc(1.25rem+env(safe-area-inset-bottom))]'
      : 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))]';

  return (
    <a
      href={EVENT_CONFIG.contact.whatsappSupportUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="WhatsApp support — chat with Velom Visuals"
      className={`fixed right-4 ${mobileBottomClass} z-40 inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/10 bg-[#0F1116]/95 py-2 pl-2 pr-4 text-xs font-medium text-white shadow-[0_16px_40px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl transition-colors hover:border-white/20 hover:bg-[#151821] sm:bottom-6 sm:right-6`}
    >
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#25D366] text-[#08090C]">
        <MessageCircle className="h-4 w-4 fill-[#08090C]" />
      </span>
      <span className="hidden sm:inline">WhatsApp support</span>
    </a>
  );
}

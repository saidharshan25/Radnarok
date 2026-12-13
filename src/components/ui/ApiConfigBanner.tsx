import { AlertTriangle } from 'lucide-react';
import { getApiUrlMisconfiguration } from '../../lib/api';

export function ApiConfigBanner() {
  const configError = getApiUrlMisconfiguration();
  if (!configError) return null;

  return (
    <div
      role="alert"
      className="relative z-[85] border-b border-red-500/40 bg-red-950/95 px-4 py-2.5 text-center text-xs font-medium text-red-100 backdrop-blur-md"
    >
      <div className="mx-auto flex max-w-6xl items-center justify-center gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0 text-red-300" />
        <span>{configError}</span>
      </div>
    </div>
  );
}

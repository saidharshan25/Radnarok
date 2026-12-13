import { useEffect, useRef, useState } from 'react';
import { Download, Flame, Loader2, ShieldCheck } from 'lucide-react';
import { toPng } from 'html-to-image';
import QRCode from 'qrcode';
import { EVENT_CONFIG } from '../../config/event';
import { NeonButton } from '../ui';

export interface ConfirmedPlayer {
  ign: string;
  ff_uid: string;
  role: 'player' | 'substitute';
}

interface DigitalEntryPassProps {
  squadCode: string;
  squadName: string;
  players: ConfirmedPlayer[];
}

export function DigitalEntryPass({ squadCode, squadName, players }: DigitalEntryPassProps) {
  const passRef = useRef<HTMLDivElement | null>(null);
  const [qrUrl, setQrUrl] = useState<string>('');
  const [downloading, setDownloading] = useState(false);

  const statusUrl = `${
    typeof window !== 'undefined' ? window.location.origin : `https://${EVENT_CONFIG.brand.domain}`
  }/status/${squadCode}`;

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(statusUrl, {
      width: 240,
      margin: 1,
      color: {
        dark: '#0A0A0B',
        light: '#FFE600',
      },
    })
      .then((dataUrl) => {
        if (active) setQrUrl(dataUrl);
      })
      .catch(() => {
        // Ignore QR generation error
      });

    return () => {
      active = false;
    };
  }, [statusUrl]);

  const handleDownload = async () => {
    if (!passRef.current) return;
    setDownloading(true);
    try {
      const dataUrl = await toPng(passRef.current, {
        cacheBust: true,
        pixelRatio: 2,
        backgroundColor: '#0A0A0B',
      });
      const link = document.createElement('a');
      link.download = `${squadCode}-${squadName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-pass.png`;
      link.href = dataUrl;
      link.click();
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Capturable Digital Entry Pass */}
      <div
        ref={passRef}
        className="relative overflow-hidden rounded-2xl border border-[#FF5A1F]/40 bg-[#08090C] p-6 shadow-[0_24px_60px_-30px_rgba(0,0,0,0.9)] sm:p-8"
        style={{
          backgroundImage:
            'radial-gradient(circle at 85% 15%, rgba(255, 90, 31, 0.24), transparent 45%), radial-gradient(circle at 15% 85%, rgba(26, 209, 255, 0.16), transparent 50%)',
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-5">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.16em] text-zinc-400 uppercase">
              <Flame className="h-3.5 w-3.5 text-[#FF5A1F]" />
              {EVENT_CONFIG.brand.presenterShort} · Official entry pass
            </div>
            <div className="font-display mt-2 text-4xl leading-none tracking-[0.04em] text-white sm:text-5xl">
              {EVENT_CONFIG.tournament.title}
            </div>
            <div className="font-heading mt-1.5 text-sm font-medium tracking-[0.12em] text-[#FF8A5C] uppercase">
              {EVENT_CONFIG.tournament.subtitle} · {EVENT_CONFIG.tournament.mode}
            </div>
          </div>

          <div className="rounded-lg border border-white/10 bg-white/[0.03] px-4 py-2.5 text-right">
            <div className="text-[10px] font-medium tracking-[0.14em] text-muted uppercase">
              Squad code
            </div>
            <div className="font-stat mt-0.5 text-3xl tracking-wide text-[#FFE600]">
              {squadCode}
            </div>
          </div>
        </div>

        <div className="mt-5 grid items-center gap-6 sm:grid-cols-12">
          <div className="space-y-4 sm:col-span-8">
            <div>
              <div className="text-[10px] font-medium tracking-[0.14em] text-muted uppercase">
                Confirmed squad
              </div>
              <div className="font-heading mt-1 text-2xl font-semibold tracking-tight text-white">
                {squadName}
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              {players.map((p, idx) => (
                <div
                  key={`${p.ff_uid}-${idx}`}
                  className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-2"
                >
                  <div className="flex items-center justify-between text-[10px] font-medium tracking-[0.1em] uppercase">
                    <span className={p.role === 'substitute' ? 'text-[#FFE600]' : 'text-muted'}>
                      {p.role === 'substitute' ? 'Sub' : `Player ${idx + 1}`}
                    </span>
                    <span className="font-mono text-muted">{p.ff_uid}</span>
                  </div>
                  <div className="mt-0.5 truncate text-sm font-medium text-white">{p.ign}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col items-center justify-center sm:col-span-4">
            <div className="rounded-lg border border-white/10 bg-white p-2">
              {qrUrl ? (
                <img
                  src={qrUrl}
                  alt={`QR code to verify ${squadCode} status`}
                  width={240}
                  height={240}
                  className="h-36 w-36 object-contain sm:h-40 sm:w-40"
                />
              ) : (
                <div className="flex h-36 w-36 items-center justify-center text-xs font-semibold text-black sm:h-40 sm:w-40">
                  QR…
                </div>
              )}
            </div>
            <div className="mt-2 text-center text-[10px] font-medium tracking-[0.12em] text-muted uppercase">
              Scan to verify status
            </div>
            <a
              href={statusUrl}
              className="mt-1 inline-flex min-h-[44px] items-center gap-1.5 text-[11px] font-medium text-[#7DE3FF] underline underline-offset-2"
            >
              Or open status page
            </a>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3.5 text-[11px] text-muted">
          <span className="inline-flex items-center gap-1.5 font-medium text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            Entry fee {EVENT_CONFIG.tournament.entryFeeDisplay} verified
          </span>
          <span>{EVENT_CONFIG.brand.domain}</span>
        </div>
      </div>

      <NeonButton
        onClick={handleDownload}
        disabled={downloading}
        variant="primary"
        size="lg"
        className="w-full"
      >
        {downloading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Generating pass image…
          </>
        ) : (
          <>
            <Download className="h-4 w-4" />
            Download digital entry pass (PNG)
          </>
        )}
      </NeonButton>
    </div>
  );
}

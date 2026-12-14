import { Link } from 'react-router-dom';
import { ArrowUpRight, Globe, Instagram, Mail, MessageCircle, Phone, Youtube } from 'lucide-react';
import { EVENT_CONFIG } from '../../config/event';
import { formatDeadlineDisplay, useEventSettings } from '../../lib/eventSettings';

const TOURNAMENT_LINKS = [
  { label: 'Tournament format', to: '/tournament' },
  { label: 'Leaderboard', to: '/leaderboard' },
  { label: 'Live arena', to: '/live' },
  { label: 'Rules & regulations', to: '/rules' },
  { label: 'About Velom Visuals', to: '/about' },
  { label: 'Contact us', to: '/contact' },
];

const LEGAL_LINKS = [
  { label: 'Terms & Conditions', to: '/terms' },
  { label: 'Privacy Policy', to: '/privacy' },
  { label: 'Refund Policy', to: '/refund-policy' },
];

const SOCIAL_LINKS = [
  { label: 'WhatsApp', href: EVENT_CONFIG.links.whatsappUrl, icon: MessageCircle },
  { label: 'Discord', href: EVENT_CONFIG.links.discordUrl, icon: MessageCircle },
  { label: 'YouTube', href: EVENT_CONFIG.links.youtubeUrl, icon: Youtube },
  { label: 'Instagram', href: EVENT_CONFIG.links.instagramUrl, icon: Instagram },
];

export function Footer() {
  const eventSettings = useEventSettings();
  return (
    <footer className="relative z-20 border-t border-white/[0.07] bg-[#060709] pb-[calc(6rem+var(--safe-bottom))] pt-14 sm:pb-10">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-12 lg:gap-8">
          {/* Brand */}
          <div className="lg:col-span-4">
            <Link to="/" className="inline-flex min-h-[44px] flex-col justify-center">
              <div className="font-display text-2xl tracking-[0.08em] text-white">
                {EVENT_CONFIG.tournament.title}
              </div>
              <div className="mt-1 text-[11px] font-semibold tracking-[0.18em] text-[#FF5A1F] uppercase">
                {EVENT_CONFIG.tournament.subtitle}
              </div>
            </Link>

            <p className="mt-4 max-w-sm text-sm leading-relaxed text-muted">
              Official {EVENT_CONFIG.tournament.game} {EVENT_CONFIG.tournament.mode} tournament
              presented by{' '}
              <span className="font-medium text-zinc-300">{EVENT_CONFIG.brand.presenter}</span>.
              Built for grassroots squads ready to compete on a bigger stage.
            </p>

            <a
              href={EVENT_CONFIG.contact.websiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex min-h-[44px] items-center gap-2 text-xs font-medium text-zinc-400 transition-colors hover:text-white"
            >
              <Globe className="h-3.5 w-3.5 text-[#FF5A1F]" />
              {EVENT_CONFIG.brand.domain}
              <ArrowUpRight className="h-3 w-3" />
            </a>
          </div>

          {/* Tournament */}
          <div className="lg:col-span-3">
            <h3 className="text-[11px] font-semibold tracking-[0.16em] text-muted uppercase">
              Tournament
            </h3>
            <ul className="mt-2 text-sm">
              {TOURNAMENT_LINKS.map((link) => (
                <li key={link.to}>
                  <Link
                    to={link.to}
                    className="inline-flex min-h-[44px] items-center text-zinc-400 transition-colors hover:text-white"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Support */}
          <div className="lg:col-span-3">
            <h3 className="text-[11px] font-semibold tracking-[0.16em] text-muted uppercase">
              Support
            </h3>
            <ul className="mt-2 text-sm">
              <li>
                <Link
                  to="/status"
                  className="inline-flex min-h-[44px] items-center text-zinc-400 transition-colors hover:text-white"
                >
                  My squad &amp; fixtures
                </Link>
              </li>
              <li>
                <a
                  href={EVENT_CONFIG.contact.phoneHref}
                  className="inline-flex min-h-[44px] items-center gap-2 text-zinc-400 transition-colors hover:text-white"
                >
                  <Phone className="h-3.5 w-3.5 text-muted-dim" />
                  {EVENT_CONFIG.contact.phoneDisplay}
                </a>
              </li>
              <li>
                <a
                  href={EVENT_CONFIG.contact.primaryEmailHref}
                  className="inline-flex min-h-[44px] items-center gap-2 text-zinc-400 transition-colors hover:text-white"
                >
                  <Mail className="h-3.5 w-3.5 text-muted-dim" />
                  {EVENT_CONFIG.contact.primaryEmail}
                </a>
              </li>
              <li>
                <Link
                  to="/register"
                  className="inline-flex min-h-[44px] items-center gap-2 text-zinc-400 transition-colors hover:text-white"
                >
                  Register squad · {EVENT_CONFIG.tournament.entryFeeDisplay}
                </Link>
              </li>
              <li>
                <Link
                  to="/contact"
                  className="inline-flex min-h-[44px] items-center gap-2 text-zinc-400 transition-colors hover:text-white"
                >
                  Contact support
                </Link>
              </li>
            </ul>
          </div>

          {/* Social */}
          <div className="lg:col-span-2">
            <h3 className="text-[11px] font-semibold tracking-[0.16em] text-muted uppercase">
              Follow
            </h3>
            <ul className="mt-2 grid grid-cols-2 gap-x-2 lg:grid-cols-1">
              {SOCIAL_LINKS.map((social) => (
                <li key={social.label}>
                  <a
                    href={social.href}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[44px] items-center gap-2 text-sm text-zinc-400 transition-colors hover:text-white"
                  >
                    <social.icon className="h-3.5 w-3.5 text-muted-dim" />
                    {social.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-4 border-t border-white/[0.07] pt-6 text-xs text-muted-dim lg:flex-row lg:items-center lg:justify-between">
          <p>
            © 2026 {EVENT_CONFIG.brand.presenter}. Free Fire is a trademark of Garena.
          </p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-zinc-400">
            {LEGAL_LINKS.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="inline-flex min-h-[44px] items-center transition-colors hover:text-white lg:min-h-0"
              >
                {item.label}
              </Link>
            ))}
          </div>
          <p className="text-muted">
            Registration closes {formatDeadlineDisplay(eventSettings.deadline)}.
          </p>
        </div>
      </div>
    </footer>
  );
}

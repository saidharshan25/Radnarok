import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';

type Variant = 'primary' | 'secondary';
type Size = 'sm' | 'md' | 'lg';

interface BaseProps {
  variant?: Variant;
  size?: Size;
  children: ReactNode;
  className?: string;
}

type ButtonProps = BaseProps &
  ButtonHTMLAttributes<HTMLButtonElement> & {
    to?: never;
    href?: never;
  };

type RouterLinkProps = BaseProps &
  Omit<LinkProps, 'className' | 'children'> & {
    to: string;
    href?: never;
  };

type AnchorProps = BaseProps &
  AnchorHTMLAttributes<HTMLAnchorElement> & {
    href: string;
    to?: never;
  };

export type NeonButtonProps = ButtonProps | RouterLinkProps | AnchorProps;

const VARIANT_CLASSES: Record<Variant, string> = {
  primary:
    'border border-[#FF5A1F] bg-[#FF5A1F] text-[#08090C] shadow-[0_8px_24px_-12px_rgba(255,90,31,0.75)] hover:bg-[#ff7040] hover:border-[#ff7040]',
  secondary:
    'border border-white/15 bg-white/[0.03] text-white hover:border-white/25 hover:bg-white/[0.07]',
};

const SIZE_CLASSES: Record<Size, string> = {
  sm: 'h-9 px-3.5 text-[11px]',
  md: 'h-11 px-5 text-xs',
  lg: 'h-12 px-6 text-sm',
};

export function NeonButton({
  variant = 'primary',
  size = 'md',
  children,
  className = '',
  ...rest
}: NeonButtonProps) {
  const baseClasses = `inline-flex items-center justify-center gap-2 rounded-lg font-ui font-semibold tracking-[0.06em] uppercase transition-all duration-150 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5A1F]/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#08090C] ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`;

  if ('to' in rest && rest.to) {
    const { to, ...linkProps } = rest;
    return (
      <Link to={to} className={baseClasses} {...linkProps}>
        {children}
      </Link>
    );
  }

  if ('href' in rest && rest.href) {
    const { href, ...anchorProps } = rest;
    return (
      <a href={href} className={baseClasses} {...anchorProps}>
        {children}
      </a>
    );
  }

  const buttonProps = rest as ButtonHTMLAttributes<HTMLButtonElement>;
  return (
    <button type={buttonProps.type ?? 'button'} className={baseClasses} {...buttonProps}>
      {children}
    </button>
  );
}

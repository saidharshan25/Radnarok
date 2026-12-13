import { useEffect } from 'react';
import { EVENT_CONFIG } from '../../config/event';

interface PageMetaProps {
  title: string;
  description: string;
  path?: string;
  noIndex?: boolean;
}

export function PageMeta({ title, description, path = '/', noIndex = false }: PageMetaProps) {
  useEffect(() => {
    const fullTitle = `${title} | ${EVENT_CONFIG.tournament.fullTitle}`;
    document.title = fullTitle;

    const url = `https://${EVENT_CONFIG.brand.domain}${path}`;

    const setMeta = (selector: string, content: string) => {
      const el = document.querySelector<HTMLMetaElement>(selector);
      if (el) el.setAttribute('content', content);
    };

    setMeta('meta[name="description"]', description);
    setMeta('meta[property="og:title"]', fullTitle);
    setMeta('meta[property="og:description"]', description);
    setMeta('meta[property="og:url"]', url);
    setMeta('meta[name="twitter:title"]', fullTitle);
    setMeta('meta[name="twitter:description"]', description);

    let robotsMeta = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (noIndex) {
      if (!robotsMeta) {
        robotsMeta = document.createElement('meta');
        robotsMeta.setAttribute('name', 'robots');
        document.head.appendChild(robotsMeta);
      }
      robotsMeta.setAttribute('content', 'noindex, nofollow');
    } else if (robotsMeta) {
      robotsMeta.remove();
    }

    return () => {
      if (noIndex) {
        document.querySelector<HTMLMetaElement>('meta[name="robots"]')?.remove();
      }
    };
  }, [title, description, path, noIndex]);

  return null;
}

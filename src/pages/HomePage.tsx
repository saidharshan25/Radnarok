import { AboutTeaserSection } from '../components/home/AboutTeaserSection';
import { CommunitySection } from '../components/home/CommunitySection';
import { EntryStripSection } from '../components/home/EntryStripSection';
import { FinalCtaSection } from '../components/home/FinalCtaSection';
import { HeroSection } from '../components/home/HeroSection';
import { HowItWorksSection } from '../components/home/HowItWorksSection';
import { PrizePoolSection } from '../components/home/PrizePoolSection';
import { SponsorsSection } from '../components/home/SponsorsSection';
import { PageTransition } from '../components/layout/PageTransition';
import { PageMeta } from '../components/seo/PageMeta';

export function HomePage() {
  return (
    <PageTransition>
      <PageMeta
        title="Free Fire Clash Squad Tournament"
        description="₹8,000 Prize Pool (1st ₹5,000, 2nd ₹2,000, 3rd ₹1,000) · Entry ₹149/squad · Register before 18 December 2026, 23:59 IST."
        path="/"
      />
      <HeroSection />
      <PrizePoolSection />
      <EntryStripSection />
      <HowItWorksSection />
      <AboutTeaserSection />
      <CommunitySection />
      <SponsorsSection />
      <FinalCtaSection />
    </PageTransition>
  );
}

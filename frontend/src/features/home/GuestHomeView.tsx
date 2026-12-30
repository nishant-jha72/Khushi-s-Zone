import VerticalAdBoard from "../../components/home/VerticalAdBoard";
import HeroSection from "../../components/home/HeroSection";
import TrustBar from "../../components/home/TrustBar";
import BrandStory from "../../components/home/BrandStory";
import PopularCreatorsTeaser from "../../components/popularCreators/PopularCreatorsTeaser";

interface GuestHomeViewProps {
  onExploreClick: () => void;
  onAdsLoaded?: () => void;
}

export default function GuestHomeView({ onExploreClick, onAdsLoaded }: GuestHomeViewProps) {
  return (
    <div>
      <VerticalAdBoard onLoaded={onAdsLoaded} />
      <HeroSection onExploreClick={onExploreClick} />
      <TrustBar />
      <BrandStory />
      <PopularCreatorsTeaser />
    </div>
  );
}

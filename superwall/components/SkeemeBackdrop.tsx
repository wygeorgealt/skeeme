import encouragesPoster from "@/assets/mascot/encourages-poster.png";
import cloudIcon from "@/assets/icons/Cloud-Data-Transfer--Streamline-Stickies.svg";
import flashcardsIcon from "@/assets/icons/Drawer-Inbox--Streamline-Stickies.svg";
import quizIcon from "@/assets/icons/Education-Degree--Streamline-Stickies.svg";
import summaryIcon from "@/assets/icons/Library-Research--Streamline-Stickies.svg";
import penIcon from "@/assets/icons/Pen--Streamline-Stickies.svg";
import pictureIcon from "@/assets/icons/Picture--Streamline-Stickies.svg";

type SkeemeBackdropProps = {
  compact?: boolean;
};

type TileSpec = {
  icon: string;
  tone: "cobalt" | "gold" | "surface" | "deep";
};

const TILES: readonly TileSpec[] = [
  { icon: quizIcon, tone: "cobalt" },
  { icon: encouragesPoster, tone: "gold" },
  { icon: penIcon, tone: "surface" },
  { icon: summaryIcon, tone: "deep" },
  { icon: flashcardsIcon, tone: "cobalt" },
  { icon: pictureIcon, tone: "surface" },
  { icon: encouragesPoster, tone: "deep" },
  { icon: cloudIcon, tone: "gold" },
  { icon: penIcon, tone: "cobalt" },
  { icon: summaryIcon, tone: "surface" },
  { icon: quizIcon, tone: "gold" },
  { icon: flashcardsIcon, tone: "deep" },
  { icon: pictureIcon, tone: "cobalt" },
  { icon: encouragesPoster, tone: "surface" },
  { icon: cloudIcon, tone: "deep" },
  { icon: summaryIcon, tone: "gold" },
  { icon: penIcon, tone: "deep" },
  { icon: quizIcon, tone: "surface" },
  { icon: flashcardsIcon, tone: "gold" },
  { icon: encouragesPoster, tone: "cobalt" },
];

export function SkeemeBackdrop({ compact = false }: SkeemeBackdropProps) {
  const tiles = compact ? TILES.slice(0, 12) : TILES;
  return (
    <div
      className={`skeeme-backdrop${compact ? " skeeme-backdrop--compact" : ""}`}
      aria-hidden="true"
    >
      <div className="skeeme-mosaic-grid">
        {tiles.map((tile, idx) => (
          <div className={`skeeme-mosaic-tile skeeme-mosaic-tile--${tile.tone}`} key={idx}>
            <img className="skeeme-mosaic-icon" src={tile.icon} alt="" draggable={false} />
          </div>
        ))}
      </div>
      <div className="skeeme-backdrop-vignette" />
    </div>
  );
}

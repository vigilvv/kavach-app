import { useState } from "react";
import type { NewsItem } from "../lib/news";
import { ScamIcon } from "./ScamIcon";

/** Article image, or a gradient placeholder with the scam-type icon if there is none / it fails to load. */
export function NewsThumb({ item, className = "" }: { item: NewsItem; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (item.imageUrl && !failed) {
    return (
      <img
        src={item.imageUrl}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`shrink-0 bg-white/5 object-cover ${className}`}
        data-testid="news-thumb"
      />
    );
  }
  return (
    <div className={`grid shrink-0 place-items-center bg-gradient-to-br from-kavach-red/30 via-kavach-violet/25 to-ink-800 ${className}`} data-testid="news-placeholder" aria-hidden="true">
      <ScamIcon name={item.icon} className="size-8 text-white/80" />
    </div>
  );
}

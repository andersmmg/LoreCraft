/** A sound file on a canvas: its name and a player with the web view's own controls. */

import type { AssetInfo } from "../../lib/assets";
import { t } from "../../lib/i18n";
import { usePlaybackUrl } from "../../media/usePlaybackUrl";

export function AudioCard({ info }: { info: AssetInfo }) {
  const name = info.label || info.name;
  const src = usePlaybackUrl(info.id);
  return (
    <div className="canvas-audio">
      <div className="canvas-card-head">
        <span className="canvas-kind">{t("Sound")}</span>
        <span className="canvas-card-title truncate">{name}</span>
      </div>
      {src && (
        <audio
          className="canvas-audio-player"
          src={src}
          controls
          preload="metadata"
          aria-label={name}
          onPointerDown={(e) => e.stopPropagation()}
        />
      )}
      {info.description && <span className="canvas-faint">{info.description}</span>}
    </div>
  );
}

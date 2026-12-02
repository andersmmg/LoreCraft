import { useEffect, useState } from "react";

import { playbackUrl } from "../lib/assets";

export function usePlaybackUrl(id: string): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    playbackUrl(id).then(
      (found) => !cancelled && setUrl(found),
      () => !cancelled && setUrl(null),
    );
    return () => {
      cancelled = true;
    };
  }, [id]);
  return url;
}

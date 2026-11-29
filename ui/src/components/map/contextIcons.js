// src/components/map/contextIcons.js

import L from "leaflet";
import { CONTEXT_LAYERS } from "../../config/contextStyles";

const STICKER_SIZE = 30;

const iconCache = new Map();

/**
 * Returns a cached Leaflet divIcon rendering the sticker of a context layer.
 * Icons are created once per (layer, dimmed) and reused by every marker.
 *
 * dimmed = true renders the grey version, used for features that do not
 * belong to the selected route.
 */
export function getStickerIcon(layerKey, dimmed = false) {
  const cacheKey = `${layerKey}|${dimmed ? "dimmed" : "active"}`;

  if (iconCache.has(cacheKey)) {
    return iconCache.get(cacheKey);
  }

  const layer = CONTEXT_LAYERS.find((item) => item.key === layerKey);

  const icon = L.divIcon({
    className: "context-sticker-wrapper",
    html: `
      <div class="context-sticker${dimmed ? " is-dimmed" : ""}" style="--sticker-color: ${layer.color}">
        <span class="context-sticker-emoji">${layer.sticker}</span>
      </div>
    `,
    iconSize: [STICKER_SIZE, STICKER_SIZE],
    iconAnchor: [STICKER_SIZE / 2, STICKER_SIZE / 2],
    tooltipAnchor: [0, -STICKER_SIZE / 2]
  });

  iconCache.set(cacheKey, icon);

  return icon;
}
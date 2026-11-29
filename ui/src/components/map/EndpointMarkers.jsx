// src/components/map/EndpointMarkers.jsx

import L from "leaflet";
import { Marker, Tooltip } from "react-leaflet";

import "./EndpointMarkers.css";


/**
 * EndpointMarkers
 * ------------------------------------
 * Origin (A, green) and destination (B, red) pins.
 * Shown as soon as each place is selected, before any route is calculated.
 *
 * origin / destination: [lat, lon] or null
 */
export default function EndpointMarkers({
  origin,
  destination,
  originLabel,
  destinationLabel
}) {
  return (
    <>
      {isValidPosition(origin) && (
        <Marker
          position={origin}
          icon={getPinIcon("origin")}
          zIndexOffset={2000}
          keyboard={false}
        >
          {originLabel && (
            <Tooltip direction="top" className="endpoint-tooltip">
              <strong>Origin</strong>
              <div className="endpoint-tooltip-label">{shortLabel(originLabel)}</div>
            </Tooltip>
          )}
        </Marker>
      )}

      {isValidPosition(destination) && (
        <Marker
          position={destination}
          icon={getPinIcon("destination")}
          zIndexOffset={2000}
          keyboard={false}
        >
          {destinationLabel && (
            <Tooltip direction="top" className="endpoint-tooltip">
              <strong>Destination</strong>
              <div className="endpoint-tooltip-label">{shortLabel(destinationLabel)}</div>
            </Tooltip>
          )}
        </Marker>
      )}
    </>
  );
}


// ===============================
// Helpers
// ===============================

// Pin: 26px square rotated 45° at (left 2px, top 0) -> center (15, 13),
// sharp corner (tip) at 13 + 26 * √2 / 2 ≈ 31px below the top.
const PIN_WIDTH = 30;
const PIN_HEIGHT = 34;
const PIN_TIP_Y = 31;

const iconCache = new Map();

function getPinIcon(kind) {
  if (iconCache.has(kind)) {
    return iconCache.get(kind);
  }

  const letter = kind === "origin" ? "A" : "B";

  const icon = L.divIcon({
    className: "endpoint-pin-wrapper",
    html: `
      <div class="endpoint-pin endpoint-pin-${kind}">
        <span class="endpoint-pin-letter">${letter}</span>
      </div>
    `,
    iconSize: [PIN_WIDTH, PIN_HEIGHT],
    // Tip of the pin points at the location
    iconAnchor: [PIN_WIDTH / 2, PIN_TIP_Y],
    tooltipAnchor: [0, -PIN_TIP_Y]
  });

  iconCache.set(kind, icon);

  return icon;
}

export function isValidPosition(position) {
  return (
    Array.isArray(position) &&
    position.length === 2 &&
    Number.isFinite(position[0]) &&
    Number.isFinite(position[1])
  );
}

/**
 * Nominatim display names are long: keep the first two parts.
 */
function shortLabel(label) {
  return String(label).split(",").slice(0, 2).join(",");
}
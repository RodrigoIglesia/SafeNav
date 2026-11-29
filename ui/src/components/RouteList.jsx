// src/components/RouteList.jsx

import { CONTEXT_LAYERS } from "../config/contextStyles";
import { countRouteFeatures } from "./map/contextFeatures";
import "./RouteList.css";


/**
 * RouteList
 * ------------------------------------
 * List of route candidates shown in the FloatingRoutePanel.
 *
 * For each route: distance, ETA, and number of context elements per type.
 * Clicking a route selects it (same selection as clicking it on the map).
 * Hovering a route highlights it on the map, and vice versa.
 */
export default function RouteList({
  routes,
  contextDescription,
  selectedRouteId,
  hoveredRouteId,
  onRouteSelect,
  onRouteHover
}) {
  const items = routes?.items ?? [];

  if (items.length === 0) {
    return null;
  }

  const contextByRouteId = new Map(
    (contextDescription?.items ?? []).map((context) => [context.route_id, context])
  );

  // Badges computed from the data, independent of backend ordering
  const fastestId = minBy(items, (route) => route.eta)?.id;
  const shortestId = minBy(items, (route) => route.distance)?.id;

  const effectiveSelectedId = selectedRouteId ?? items[0].id;

  return (
    <div className="route-list">
      <div className="route-list-title">
        {items.length} {items.length === 1 ? "route" : "routes"}
      </div>

      {items.map((route, index) => {
        const counts = countRouteFeatures(contextByRouteId.get(route.id));
        const visibleCounts = CONTEXT_LAYERS.filter((layer) => counts[layer.key] > 0);

        const isSelected = route.id === effectiveSelectedId;
        const isHovered = route.id === hoveredRouteId;

        return (
          <div
            key={route.id}
            role="button"
            tabIndex={0}
            className={[
              "route-card",
              isSelected ? "is-selected" : "",
              isHovered ? "is-hovered" : ""
            ].join(" ")}
            onClick={() => onRouteSelect?.(route.id)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onRouteSelect?.(route.id);
              }
            }}
            onMouseEnter={() => onRouteHover?.(route.id)}
            onMouseLeave={() => onRouteHover?.(null)}
          >
            <div className="route-card-header">
              <span className="route-card-name">Route {index + 1}</span>

              <span className="route-card-badges">
                {route.id === fastestId && (
                  <span className="route-card-badge">Fastest</span>
                )}
                {route.id === shortestId && (
                  <span className="route-card-badge">Shortest</span>
                )}
              </span>
            </div>

            <div className="route-card-metrics">
              <span className="route-card-eta">{formatDuration(route.eta)}</span>
              <span className="route-card-distance">{formatDistance(route.distance)}</span>
            </div>

            <div className="route-card-context">
              {visibleCounts.length > 0 ? (
                visibleCounts.map((layer) => (
                  <span
                    key={layer.key}
                    className="route-card-chip"
                    title={layer.label}
                    style={{ "--sticker-color": layer.color }}
                  >
                    <span className="route-card-chip-sticker">{layer.sticker}</span>
                    {counts[layer.key]}
                  </span>
                ))
              ) : (
                <span className="route-card-empty">No context elements</span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}


// ===============================
// Helpers
// ===============================

function minBy(items, getValue) {
  let best = null;

  for (const item of items) {
    const value = getValue(item);

    if (!Number.isFinite(value)) continue;

    if (best === null || value < getValue(best)) {
      best = item;
    }
  }

  return best;
}

/**
 * meters -> "850 m" / "1.4 km"
 */
function formatDistance(meters) {
  if (!Number.isFinite(meters)) return "–";

  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }

  return `${(meters / 1000).toFixed(1)} km`;
}

/**
 * seconds -> "18 min" / "1 h 05 min"
 */
function formatDuration(seconds) {
  if (!Number.isFinite(seconds)) return "–";

  const totalMinutes = Math.max(1, Math.round(seconds / 60));

  if (totalMinutes < 60) {
    return `${totalMinutes} min`;
  }

  const hours = Math.floor(totalMinutes / 60);
  const minutes = String(totalMinutes % 60).padStart(2, "0");

  return `${hours} h ${minutes} min`;
}
// src/components/map/RoutesLayer.jsx

/**
 * RoutesLayer
 * ------------------------------------
 * Map layer responsible for visualizing route candidates.
 *
 * Responsibilities:
 * - Transform SafeNav route geometries into Leaflet coordinates.
 * - Render route candidate polylines.
 * - Apply route visualization styles:
 *     selected route -> blue with glow, drawn on top
 *     other routes   -> grey
 * - Report hover and click on a route (selection is owned by MapView).
 *
 * This component intentionally does not handle contextual data.
 * Context visualization belongs to ContextLayer.
 */

import { Polyline } from "react-leaflet";
import "./RoutesLayer.css";


const SELECTED_COLOR = "#2563eb";
const UNSELECTED_COLOR = "#9ca3af";
const UNSELECTED_HOVER_COLOR = "#6b7280";


/**
 * Converts SafeNav RouteCandidates into data suitable
 * for rendering with Leaflet.
 */
function mapRoutesToPolylines(routes) {
  if (!routes?.items) {
    return [];
  }

  return routes.items.map((route) => ({
    id: route.id,

    latlngs: route.geometry.coordinates.map((point) => [
      point.lat,
      point.lon
    ]),

    eta: route.eta,
    distance: route.distance
  }));
}

/**
 * Individual route visualization.
 */
function RoutePolyline({ route, isSelected, isHovered, onSelect, onHover }) {
  const color = isSelected
    ? SELECTED_COLOR
    : isHovered
      ? UNSELECTED_HOVER_COLOR
      : UNSELECTED_COLOR;

  return (
    <>
      {/* Glow layer */}
      {(isSelected || isHovered) && (
        <Polyline
          positions={route.latlngs}
          interactive={false}
          pathOptions={{
            color,
            weight: isHovered ? 16 : 11,
            opacity: isHovered ? 0.35 : 0.18,
            lineCap: "round",
            lineJoin: "round"
          }}
          className="route-glow"
        />
      )}

      {/* Visible route */}
      <Polyline
        positions={route.latlngs}
        interactive={false}
        pathOptions={{
          color,
          weight: isHovered
            ? 8
            : isSelected
              ? 6
              : 4,
          opacity: isHovered
            ? 1
            : isSelected
              ? 0.95
              : 0.7,
          lineCap: "round",
          lineJoin: "round"
        }}
        className={[
          "route-polyline",
          isSelected
            ? "route-polyline-primary"
            : "route-polyline-alternative",
          isHovered
            ? "route-polyline-hovered"
            : ""
        ].join(" ")}
      />

      {/* Invisible mouse interaction layer */}
      <Polyline
        positions={route.latlngs}
        pathOptions={{
          color: "transparent",
          weight: 20,
          opacity: 0
        }}
        eventHandlers={{
          click: () => onSelect?.(route.id),
          mouseover: () => onHover?.(route.id),
          mouseout: () => onHover?.(null)
        }}
      />
    </>
  );
}


/*
 * RoutesLayer visualization
 */
export default function RoutesLayer({
  routes,
  selectedRouteId,
  hoveredRouteId,
  onRouteSelect,
  onRouteHover
}) {
  const polylines = mapRoutesToPolylines(routes);

  if (polylines.length === 0) {
    return null;
  }

  // Without an explicit selection, the first route is shown as selected
  const effectiveSelectedId = selectedRouteId ?? polylines[0].id;

  // Leaflet draws in order: grey routes first, selected route last (on top)
  const ordered = [
    ...polylines.filter((route) => route.id !== effectiveSelectedId),
    ...polylines.filter((route) => route.id === effectiveSelectedId)
  ];

  return (
    <>
      {ordered.map((route) => (
        <RoutePolyline
          key={route.id}
          route={route}
          isSelected={route.id === effectiveSelectedId}
          isHovered={route.id === hoveredRouteId}
          onSelect={onRouteSelect}
          onHover={onRouteHover}
        />
      ))}
    </>
  );
}
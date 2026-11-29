// src/components/MapView.jsx

// TODO: Add waiting popup for graph download and route estimation.

import { useState, useRef, useEffect, useMemo } from "react";
import {
  MapContainer,
  TileLayer,
  ZoomControl,
  useMap
} from "react-leaflet";

import "leaflet/dist/leaflet.css";

import { mapStyles } from "../config/mapStyles";
import FloatingRoutePanel from "./FloatingRoutePanel";
import RoutesLayer from "./map/RoutesLayer";
import ContextLayer from "./map/ContextLayer";
import WeatherAlertLayer from "./map/WeatherAlertLayer";
import EndpointMarkers, { isValidPosition } from "./map/EndpointMarkers";
import ContextFilterPanel from "./ContextFilterPanel";
import { collectContextFeatures } from "./map/contextFeatures";
import { DEFAULT_VISIBLE_LAYERS } from "../config/contextStyles";

import citiesConfig from "../config/cities.json";


const DEFAULT_ZOOM = 13;


// ===============================
// Map behavior components
// ===============================

/**
 * Adjust the map to the selected origin and/or destination.
 *
 * - Only one point selected: center on it (zooming in if needed).
 * - Both selected: fit both, in whatever order they were selected.
 *
 * Padding keeps the points visible next to the floating panels
 * (route panel on the left, context panel on the right).
 */
const SINGLE_POINT_ZOOM = 16;

function FitBounds({ origin, destination }) {
  const map = useMap();
  const lastKey = useRef(null);

  useEffect(() => {
    const points = [origin, destination].filter(isValidPosition);

    if (points.length === 0) {
      lastKey.current = null;
      return;
    }

    const key = JSON.stringify(points);

    if (key === lastKey.current) {
      return;
    }

    lastKey.current = key;

    const size = map.getSize();
    const wideScreen = size.x >= 900;

    const paddingTopLeft = wideScreen ? [340, 60] : [40, 40];
    const paddingBottomRight = wideScreen ? [280, 60] : [40, 40];

    const samePoint =
      points.length === 2 &&
      points[0][0] === points[1][0] &&
      points[0][1] === points[1][1];

    if (points.length === 1 || samePoint) {
      map.flyTo(points[0], Math.max(map.getZoom(), SINGLE_POINT_ZOOM), {
        duration: 0.8
      });
      return;
    }

    map.flyToBounds(points, {
      paddingTopLeft,
      paddingBottomRight,
      maxZoom: 17,
      duration: 0.8
    });
  }, [origin, destination, map]);

  return null;
}


/**
 * Convert SafeNav city bounds {south, west, north, east}
 * into Leaflet bounds [[south, west], [north, east]].
 */
function toLeafletBounds(bounds) {
  return [
    [bounds.south, bounds.west],
    [bounds.north, bounds.east]
  ];
}


/**
 * Fit the map to the selected city bounds.
 * Runs on first render and every time a different city is selected.
 */
function FitCityBounds({ bounds }) {
  const map = useMap();
  const lastBoundsKey = useRef(null);

  useEffect(() => {
    if (!bounds) {
      return;
    }

    const boundsKey = JSON.stringify(bounds);

    if (boundsKey === lastBoundsKey.current) {
      return;
    }

    map.fitBounds(bounds, {
      padding: [40, 40]
    });

    lastBoundsKey.current = boundsKey;
  }, [bounds, map]);

  return null;
}


export default function MapView() {

  // ===============================
  // Default city configuration
  // ===============================

  const defaultCityKey = citiesConfig.default;
  const defaultCity = citiesConfig.cities[defaultCityKey];

  const initialBounds = toLeafletBounds(defaultCity.bounds);

  const initialCenter = [
    (defaultCity.bounds.south + defaultCity.bounds.north) / 2,
    (defaultCity.bounds.west + defaultCity.bounds.east) / 2
  ];


  // ===============================
  // State
  // ===============================

  const [tileUrl, setTileUrl] = useState(
    mapStyles[0].url
  );

  const [route, setRoute] = useState({
    origin: null,
    destination: null,
    data: null
  });

  // Origin / destination selected in the panel ([lat, lon] or null).
  // Shown on the map before any route is calculated.
  const [endpoints, setEndpoints] = useState({
    origin: null,
    originLabel: null,
    destination: null,
    destinationLabel: null
  });

  const [osmReachable, setOsmReachable] = useState(true);

  const [cityBounds, setCityBounds] = useState(initialBounds);
  const [selectedCity, setSelectedCity] = useState({
    key: defaultCityKey,
    label: defaultCity.label,
    query: defaultCity.query || defaultCity.label,
    bounds: defaultCity.bounds
  });

  // Route selected in the panel or on the map (its elements are highlighted)
  const [selectedRouteId, setSelectedRouteId] = useState(null);
  const [hoveredRouteId, setHoveredRouteId] = useState(null);

  // New routes: select the first one. No routes: clear selection.
  useEffect(() => {
    setSelectedRouteId(route.data?.routes?.items?.[0]?.id ?? null);
    setHoveredRouteId(null);
  }, [route.data]);

  // Weather alert badges shown on the routes
  const [showWeatherAlerts, setShowWeatherAlerts] = useState(true);

  // Urban context layers shown on the map
  const [visibleLayers, setVisibleLayers] = useState(DEFAULT_VISIBLE_LAYERS);

  // Unique urban features of all route candidates
  const contextFeatures = useMemo(
    () => collectContextFeatures(route.data?.context),
    [route.data]
  );

  const errorTimeoutRef = useRef(null);
  const successTimeoutRef = useRef(null);


  // ===============================
  // Tile status handlers
  // ===============================

  const handleTileLoad = () => {
    if (errorTimeoutRef.current) {
      clearTimeout(errorTimeoutRef.current);
    }

    successTimeoutRef.current = setTimeout(
      () => setOsmReachable(true),
      200
    );
  };


  const handleTileError = () => {
    if (successTimeoutRef.current) {
      clearTimeout(successTimeoutRef.current);
    }

    errorTimeoutRef.current = setTimeout(
      () => setOsmReachable(false),
      1500
    );
  };


  // ===============================
  // Route handler
  // ===============================

  /**
   * Called by the panel when an origin or destination is selected
   * (coords = [lat, lon]) or cleared (coords = null).
   * If routes for other endpoints are shown, they are cleared.
   */
  const handleEndpointChange = (kind, coords, label = null) => {
    setEndpoints((previous) => ({
      ...previous,
      [kind]: coords,
      [`${kind}Label`]: coords ? label : null
    }));

    setRoute((previous) => {
      if (!previous.data || samePosition(previous[kind], coords)) {
        return previous;
      }

      return { origin: null, destination: null, data: null };
    });
  };


  const handleRouteChange = ({
    origin,
    destination,
    route
  }) => {
    console.log(
      "Route received in MapView:",
      {
        origin,
        destination,
        route
      }
    );

    setRoute({
      origin,
      destination,
      data: route
    });
  };


  // ===============================
  // City change handler
  // ===============================

  /**
   * city: { key, label, bounds: { south, west, north, east } }
   * Selected from the city search in FloatingRoutePanel.
   */
  const handleCityChange = (city) => {
    if (!city?.bounds || city.key === selectedCity.key) {
      return;
    }

    setSelectedCity(city);

    // Fit the map to the new city
    setCityBounds(toLeafletBounds(city.bounds));

    // Origin / destination of the previous city are no longer valid
    setEndpoints({
      origin: null,
      originLabel: null,
      destination: null,
      destinationLabel: null
    });

    // Routes and context of the previous city are no longer valid
    setRoute({
      origin: null,
      destination: null,
      data: null
    });
  };


  // ===============================
  // Render
  // ===============================

  return (
    <div style={{ position: "relative" }}>

      {!osmReachable && (
        <div className="loading-screen">
          Connecting to OpenStreetMap...
        </div>
      )}

      <MapContainer
        center={initialCenter}
        zoom={DEFAULT_ZOOM}
        zoomControl={false}
        style={{
          height: "100vh",
          width: "100%"
        }}
      >

        {/* ===========================
            Base map
        ============================ */}

        <TileLayer
          key={tileUrl}
          url={tileUrl}
          attribution="&copy; OpenStreetMap contributors"
          eventHandlers={{
            tileload: handleTileLoad,
            tileerror: handleTileError
          }}
        />


        {/* ===========================
            Map behavior
        ============================ */}

        <FitCityBounds
          bounds={cityBounds}
        />

        <FitBounds
          origin={endpoints.origin}
          destination={endpoints.destination}
        />

        <ZoomControl position="topright" />


        {/* ===========================
            UI controls
        ============================ */}

        <FloatingRoutePanel
          onRouteChange={handleRouteChange}
          onEndpointChange={handleEndpointChange}
          onMapStyleChange={setTileUrl}
          onCityChange={handleCityChange}
          activeCityBounds={cityBounds}
          selectedCity={selectedCity}
          cities={citiesConfig.cities}
          routes={route.data?.routes}
          contextDescription={route.data?.context}
          selectedRouteId={selectedRouteId}
          hoveredRouteId={hoveredRouteId}
          onRouteSelect={setSelectedRouteId}
          onRouteHover={setHoveredRouteId}
        />

        <ContextFilterPanel
          features={contextFeatures}
          visibleLayers={visibleLayers}
          onVisibleLayersChange={setVisibleLayers}
          routes={route.data?.routes}
          contextDescription={route.data?.context}
          selectedRouteId={selectedRouteId}
          showWeatherAlerts={showWeatherAlerts}
          onShowWeatherAlertsChange={setShowWeatherAlerts}
        />


        {/* ===========================
            Route endpoints
        ============================ */}

        <EndpointMarkers
          origin={endpoints.origin}
          destination={endpoints.destination}
          originLabel={endpoints.originLabel}
          destinationLabel={endpoints.destinationLabel}
        />


        {/* ===========================
            SafeNav map layers
        ============================ */}

        <RoutesLayer
          routes={route.data?.routes}
          selectedRouteId={selectedRouteId}
          hoveredRouteId={hoveredRouteId}
          onRouteSelect={setSelectedRouteId}
          onRouteHover={setHoveredRouteId}
        />

        <ContextLayer
          routes={route.data?.routes}
          contextDescription={route.data?.context}
          features={contextFeatures}
          visibleLayers={visibleLayers}
          selectedRouteId={selectedRouteId}
          onRouteSelect={setSelectedRouteId}
          onRouteHover={setHoveredRouteId}
          debug={true}
        />

        <WeatherAlertLayer
          routes={route.data?.routes}
          contextDescription={route.data?.context}
          selectedRouteId={selectedRouteId}
          onRouteSelect={setSelectedRouteId}
          visible={showWeatherAlerts}
        />

      </MapContainer>

    </div>
  );
}

function samePosition(a, b) {
  if (!a || !b) return a === b;
  return a[0] === b[0] && a[1] === b[1];
}
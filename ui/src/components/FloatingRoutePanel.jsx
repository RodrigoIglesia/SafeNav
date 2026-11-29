// src/components/FloatingRoutePanel.jsx

import { useState, useRef, useEffect } from "react";
import L from "leaflet";
import "./FloatingRoutePanel.css";
import MapStyleSelector from "./MapStyleSelector";
import RouteList from "./RouteList";
import { requestRoute } from "../api.js";

let originTimeout;
let destinationTimeout;
let cityTimeout;

// ==============================
// Geocode
// ==============================
async function geocode(address) {
  const response = await fetch(
    `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(address)}`
  );

  const results = await response.json();
  if (results.length === 0) return null;

  return [parseFloat(results[0].lat), parseFloat(results[0].lon)];
}

// ==============================
// Search with city bounds
// ==============================
async function searchPlaces(query, bounds) {
  //
  // Nominatim librarie to search places and show suggestions
  //
  if (!query || query.length < 3) return [];

  try {
    let url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(query)}`;

    if (bounds) {
      const [[south, west], [north, east]] = bounds;
      url += `&viewbox=${west},${north},${east},${south}&bounded=1`;
    }

    const response = await fetch(url, {
      headers: { Accept: "application/json" }
    });

    if (!response.ok) return [];

    return await response.json();

  } catch (error) {
    console.error("Search failed:", error);
    return [];
  }
}

// ==============================
// City search
// ==============================

/**
 * Lowercase and remove accents so "malaga" matches "Málaga".
 */
function normalizeText(text) {
  return (text || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Cities defined in cities.json that match the query.
 * Returned first and without network delay.
 */
function searchConfiguredCities(query, cities) {
  const normalizedQuery = normalizeText(query);

  if (!normalizedQuery) return [];

  return Object.entries(cities || {})
    .filter(([key, city]) =>
      normalizeText(city.label).includes(normalizedQuery) ||
      normalizeText(key).includes(normalizedQuery)
    )
    .map(([key, city]) => ({
      key,
      label: city.label,
      description: "SafeNav city",
      // Name sent to the backend to load the city graph.
      // Optional "query" in cities.json, e.g. "Madrid, Spain".
      query: city.query || city.label,
      bounds: city.bounds,
      configured: true
    }));
}

/**
 * Cities, towns, and villages from Nominatim.
 * Uses the returned bounding box as the city bounds.
 */
async function searchCities(query, signal) {
  if (!query || query.trim().length < 2) return [];

  const url =
    "https://nominatim.openstreetmap.org/search" +
    "?format=jsonv2&limit=6&addressdetails=1&featureType=settlement" +
    `&q=${encodeURIComponent(query)}`;

  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal
  });

  if (!response.ok) return [];

  const results = await response.json();

  return results
    .filter((place) => Array.isArray(place.boundingbox))
    .map((place) => {
      // Nominatim bounding box: [south, north, west, east]
      const [south, north, west, east] = place.boundingbox.map(parseFloat);
      const address = place.address || {};

      const label =
        address.city ||
        address.town ||
        address.village ||
        address.municipality ||
        place.name ||
        place.display_name.split(",")[0];

      const description = [address.state, address.country]
        .filter(Boolean)
        .join(", ");

      return {
        key: `osm-${place.osm_type}-${place.osm_id}`,
        label,
        description,
        // Full name avoids ambiguity (e.g. Valencia, Spain vs Venezuela)
        query: [label, description].filter(Boolean).join(", "),
        bounds: { south, west, north, east },
        configured: false
      };
    })
    .filter(({ bounds }) =>
      [bounds.south, bounds.west, bounds.north, bounds.east].every(Number.isFinite)
    );
}

/**
 * Configured cities first, then Nominatim results without duplicates.
 */
function mergeCitySuggestions(configured, remote) {
  const seen = new Set(configured.map((city) => normalizeText(city.label)));
  const merged = [...configured];

  for (const city of remote) {
    const id = `${normalizeText(city.label)}|${normalizeText(city.description)}`;
    const labelOnly = normalizeText(city.label);

    if (seen.has(labelOnly) || seen.has(id)) continue;

    seen.add(id);
    merged.push(city);
  }

  return merged.slice(0, 8);
}

// ==============================
// Component
// ==============================
export default function FloatingRoutePanel({
  onRouteChange,
  onEndpointChange,
  onMapStyleChange,
  onCityChange,
  activeCityBounds,
  selectedCity,
  cities,
  routes,
  contextDescription,
  selectedRouteId,
  hoveredRouteId,
  onRouteSelect,
  onRouteHover
}) {

  const [originCoords, setOriginCoords] = useState(null);
  const [destinationCoords, setDestinationCoords] = useState(null);

  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");

  const [originSuggestions, setOriginSuggestions] = useState([]);
  const [destinationSuggestions, setDestinationSuggestions] = useState([]);

  const [cityQuery, setCityQuery] = useState(selectedCity?.label || "");
  const [citySuggestions, setCitySuggestions] = useState([]);
  const [citySearching, setCitySearching] = useState(false);
  const cityRequestRef = useRef(null);

  const [expanded, setExpanded] = useState(true);
  const [calculating, setCalculating] = useState(false);

  const panelRef = useRef(null);

  useEffect(() => {
    if (panelRef.current) {
      L.DomEvent.disableClickPropagation(panelRef.current);
      L.DomEvent.disableScrollPropagation(panelRef.current);
    }
  }, []);

  // Keep the input in sync if the selected city changes from outside
  useEffect(() => {
    setCityQuery(selectedCity?.label || "");
  }, [selectedCity?.key, selectedCity?.label]);

  // Cancel pending city requests on unmount
  useEffect(() => {
    return () => {
      clearTimeout(cityTimeout);
      cityRequestRef.current?.abort();
    };
  }, []);

  // ==============================
  // Submit
  // ==============================
  const handleSubmit = async () => {
    if (!origin || !destination || calculating) return;

    setCalculating(true);

    try {
      // Obtain Geocode of the selected suggestion
      //TODO: Move to backend
      const finalOrigin =
        originCoords || await geocode(origin);

      const finalDestination =
        destinationCoords || await geocode(destination);

      if (!finalOrigin || !finalDestination) {
        alert("Could not find one of the locations.");
        return;
      }

      // Typed addresses (no suggestion selected): show the geocoded points
      if (!originCoords) {
        setOriginCoords(finalOrigin);
        onEndpointChange?.("origin", finalOrigin, origin);
      }

      if (!destinationCoords) {
        setDestinationCoords(finalDestination);
        onEndpointChange?.("destination", finalDestination, destination);
      }

      const routeRequest = {
        // City used by the backend to select the routing graph
        city: selectedCity?.query || selectedCity?.label || null,
        origin: {
          lat: finalOrigin[0],
          lon: finalOrigin[1]
        },
        destination: {
          lat: finalDestination[0],
          lon: finalDestination[1]
        }
      };

      const routeResponse = await requestRoute(routeRequest);
      console.log("Route response in panel:", routeResponse);
      onRouteChange({
        origin: finalOrigin,
        destination: finalDestination,
        route: routeResponse
      });

    } catch (error) {
      console.error("Route request failed:", error);
      alert("Error requesting route.");
    } finally {
      setCalculating(false);
    }
  };

  // ==============================
  // City change
  // ==============================
  const handleCityQueryChange = (value) => {
    setCityQuery(value);
    clearTimeout(cityTimeout);
    cityRequestRef.current?.abort();

    // Configured cities are suggested immediately
    const configured = searchConfiguredCities(value, cities);
    setCitySuggestions(configured);

    if (value.trim().length < 2) {
      setCitySearching(false);
      return;
    }

    setCitySearching(true);

    cityTimeout = setTimeout(async () => {
      const controller = new AbortController();
      cityRequestRef.current = controller;

      try {
        const remote = await searchCities(value, controller.signal);
        setCitySuggestions(mergeCitySuggestions(configured, remote));
      } catch (error) {
        if (error.name !== "AbortError") {
          console.error("City search failed:", error);
        }
      } finally {
        if (cityRequestRef.current === controller) {
          setCitySearching(false);
        }
      }
    }, 400);
  };

  const resetRouteInputs = () => {
    clearTimeout(originTimeout);
    clearTimeout(destinationTimeout);

    setOrigin("");
    setDestination("");
    setOriginCoords(null);
    setDestinationCoords(null);
    setOriginSuggestions([]);
    setDestinationSuggestions([]);
  };

  const selectCity = (city) => {
    clearTimeout(cityTimeout);
    cityRequestRef.current?.abort();

    setCityQuery(city.label);
    setCitySuggestions([]);
    setCitySearching(false);

    // Same city selected again: nothing to reset
    if (city.key === selectedCity?.key) return;

    // Addresses of the previous city are no longer valid
    resetRouteInputs();

    onCityChange(city);
  };

  const cancelCitySearch = () => {
    clearTimeout(cityTimeout);
    cityRequestRef.current?.abort();

    setCityQuery(selectedCity?.label || "");
    setCitySuggestions([]);
    setCitySearching(false);
  };

  const handleCityKeyDown = (event) => {
    if (event.key === "Enter" && citySuggestions.length > 0) {
      event.preventDefault();
      selectCity(citySuggestions[0]);
    }

    if (event.key === "Escape") {
      cancelCitySearch();
    }
  };

  // ==============================
  // Origin change
  // ==============================
  const handleOriginChange = (value) => {
    setOrigin(value);
    setOriginCoords(null);
    clearTimeout(originTimeout);

    // The pin stays while typing; it is removed when the field is emptied
    if (!value.trim()) {
      setOriginSuggestions([]);
      onEndpointChange?.("origin", null);
      return;
    }

    originTimeout = setTimeout(async () => {
      const results = await searchPlaces(value, activeCityBounds);
      setOriginSuggestions(results);
    }, 300);
  };

  // ==============================
  // Destination change
  // ==============================
  const handleDestinationChange = (value) => {
    setDestination(value);
    setDestinationCoords(null);
    clearTimeout(destinationTimeout);

    // The pin stays while typing; it is removed when the field is emptied
    if (!value.trim()) {
      setDestinationSuggestions([]);
      onEndpointChange?.("destination", null);
      return;
    }

    destinationTimeout = setTimeout(async () => {
      const results = await searchPlaces(value, activeCityBounds);
      setDestinationSuggestions(results);
    }, 300);
  };

  const showCityDropdown =
    cityQuery !== (selectedCity?.label || "") &&
    (citySuggestions.length > 0 || citySearching || cityQuery.trim().length >= 2);

  return (
    <div
      ref={panelRef}
      className={`route-panel ${expanded ? "expanded" : "collapsed"}`}
    >
      <div className="route-panel-header">
        <span>Route Planner</span>
        <button
          className="route-panel-toggle"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "−" : "+"}
        </button>
      </div>

      {expanded && (
        <div className="route-panel-body">
          {/* CITY SELECTOR */}
          <div className="city-selector">
            <input
              type="text"
              placeholder="City"
              value={cityQuery}
              onChange={(e) => handleCityQueryChange(e.target.value)}
              onKeyDown={handleCityKeyDown}
              onFocus={(e) => e.target.select()}
              autoComplete="off"
            />

            {showCityDropdown && (
              <div className="suggestions">
                {citySuggestions.map((city) => (
                  <div
                    key={city.key}
                    className="suggestion-item city-suggestion-item"
                    onClick={() => selectCity(city)}
                  >
                    <span className="city-suggestion-name">
                      {city.label}
                      {city.configured && (
                        <span className="city-suggestion-badge">SafeNav</span>
                      )}
                    </span>
                    {city.description && !city.configured && (
                      <span className="city-suggestion-description">
                        {city.description}
                      </span>
                    )}
                  </div>
                ))}

                {citySearching && (
                  <div className="city-suggestion-status">Searching…</div>
                )}

                {!citySearching && citySuggestions.length === 0 && (
                  <div className="city-suggestion-status">No cities found</div>
                )}
              </div>
            )}
          </div>
          {/*Map Style selector*/}
          <MapStyleSelector onMapStyleChange={onMapStyleChange} />

          {/* ORIGIN */}
          <input
            type="text"
            placeholder="Origin"
            value={origin}
            onChange={(e) => handleOriginChange(e.target.value)}
          />
          {originSuggestions.length > 0 && (
            <div className="suggestions">
              {originSuggestions.map((place) => (
                <div
                  key={place.place_id}
                  className="suggestion-item"
                  onClick={() => {
                    const coords = [parseFloat(place.lat), parseFloat(place.lon)];

                    setOrigin(place.display_name);
                    setOriginCoords(coords);
                    setOriginSuggestions([]);

                    // Show the origin on the map and adjust the view
                    onEndpointChange?.("origin", coords, place.display_name);
                  }}
                >
                  {place.display_name}
                </div>
              ))}
            </div>
          )}

          {/* DESTINATION */}
          <input
            type="text"
            placeholder="Destination"
            value={destination}
            onChange={(e) => handleDestinationChange(e.target.value)}
          />
          {destinationSuggestions.length > 0 && (
            <div className="suggestions">
              {destinationSuggestions.map((place) => (
                <div
                  key={place.place_id}
                  className="suggestion-item"
                  onClick={() => {
                    const coords = [parseFloat(place.lat), parseFloat(place.lon)];

                    setDestination(place.display_name);
                    setDestinationCoords(coords);
                    setDestinationSuggestions([]);

                    // Show the destination on the map and adjust the view
                    onEndpointChange?.("destination", coords, place.display_name);
                  }}
                >
                  {place.display_name}
                </div>
              ))}
            </div>
          )}

          {/*Calculate Route Buttom*/}
          <button onClick={handleSubmit} disabled={calculating}>
            {calculating ? "Calculating…" : "Calculate Route"}
          </button>

          {/* ROUTE CANDIDATES */}
          <RouteList
            routes={routes}
            contextDescription={contextDescription}
            selectedRouteId={selectedRouteId}
            hoveredRouteId={hoveredRouteId}
            onRouteSelect={onRouteSelect}
            onRouteHover={onRouteHover}
          />
        </div>
      )}
    </div>
  );
}
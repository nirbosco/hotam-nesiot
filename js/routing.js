/* חיפוש כתובות וחישוב מסלולים.
   גרסת הפיתוח משתמשת בשירותים פתוחים: Photon לחיפוש כתובות ו-OSRM למסלולים.
   לפני עלייה לאוויר כדאי לעבור לספק עם מפתח (Google Maps / OpenRouteService). */
(function () {
  const IL_BBOX = '34.2,29.4,35.95,33.4';

  function labelOf(p) {
    const street = [p.street, p.housenumber].filter(Boolean).join(' ');
    const name = p.name || street || p.city || '';
    const city = p.city || p.town || p.village || p.county || '';
    const sub = [street && street !== name ? street : '', city && city !== name ? city : ''].filter(Boolean).join(', ');
    return { name, sub };
  }

  async function searchPlaces(q, signal) {
    if (!q || q.trim().length < 2) return [];
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&bbox=${IL_BBOX}&lang=default`;
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error('search failed');
    const js = await res.json();
    const seen = new Set();
    return js.features.map((f) => {
      const { name, sub } = labelOf(f.properties);
      const [lon, lat] = f.geometry.coordinates;
      return { label: sub ? `${name}, ${sub}` : name, name, sub, lat, lon };
    }).filter((p) => p.name && !seen.has(p.label) && seen.add(p.label));
  }

  async function geocode(text) {
    const r = await searchPlaces(text);
    return r[0] || null;
  }

  async function routes(from, to) {
    const url = `https://router.project-osrm.org/route/v1/driving/${from.lon},${from.lat};${to.lon},${to.lat}?alternatives=3&steps=true&overview=full&geometries=geojson`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('route failed');
    const js = await res.json();
    if (js.code !== 'Ok') throw new Error(js.message || 'no route');
    return js.routes.map((r, i) => ({
      idx: i,
      oneWayKm: Math.round(r.distance / 100) / 10,
      minutes: Math.round(r.duration / 60),
      summary: (r.legs[0] && r.legs[0].summary) || '',
      geometry: r.geometry,
    }));
  }

  /** מסלול אחד דרך כמה נקודות לפי הסדר (מוצא, עצירות, יעד, ואולי חזרה) */
  async function routeVia(points) {
    const coords = points.map((p) => `${p.lon},${p.lat}`).join(';');
    const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson`);
    if (!res.ok) throw new Error('route failed');
    const js = await res.json();
    if (js.code !== 'Ok') throw new Error(js.message || 'no route');
    const r = js.routes[0];
    const totalKm = Math.round(r.distance / 100) / 10;
    return { idx: 0, complex: true, totalKm, oneWayKm: totalKm, minutes: Math.round(r.duration / 60), legs: r.legs.map((l) => Math.round(l.distance / 100) / 10), geometry: r.geometry };
  }

  window.Routing = { searchPlaces, geocode, routes, routeVia };
})();

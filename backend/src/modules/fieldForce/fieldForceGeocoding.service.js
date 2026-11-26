const GOOGLE_GEOCODING_URL = 'https://geocode.googleapis.com/v4/geocode/location';

async function reverseGeocode(latitude, longitude) {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey) return null;

  const url = new URL(`${GOOGLE_GEOCODING_URL}/${latitude},${longitude}`);
  url.searchParams.set('languageCode', 'en');

  try {
    const response = await fetch(url, {
      headers: {
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': 'results.formattedAddress',
      },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      console.warn(`[FieldForceGeocoding] Google returned HTTP ${response.status}.`);
      return null;
    }
    const result = await response.json();
    return result.results?.[0]?.formattedAddress || null;
  } catch (error) {
    console.warn(`[FieldForceGeocoding] Reverse lookup failed: ${error.message}`);
    return null;
  }
}

module.exports = { reverseGeocode };

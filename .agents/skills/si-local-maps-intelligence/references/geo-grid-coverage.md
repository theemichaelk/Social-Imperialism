# Geo-Grid Coverage & Lead Field Schema

## Bounding-Box Geo-Grid Sizing

Use Geo-Grid mode when a user needs broad metro coverage or a single-center search stops early:

- **Dense urban core:** `0.5 km` cell size
- **Standard city / metro:** `1.0 km` cell size
- **Suburban / small town:** `2.0 km` cell size

Limit grid cells per job according to the workspace's subscription tier and warn the user that larger grids take longer and can never guarantee 100% of every listing.

## Structured Lead Fields

Every discovered local business record uses a normalized Social Imperialism schema:

| Field | Description |
|-------|-------------|
| `placeId` | Stable unique listing identifier used for cross-cell deduplication |
| `title` | Business name |
| `category` | Primary business category |
| `categories` | Additional secondary categories |
| `address` | Full formatted street address |
| `city` / `state` / `postalCode` | Parsed address components |
| `phone` | Formatted phone number |
| `website` | Canonical business website URL |
| `emails` | Public contact emails found on homepage / `/contact` / `/about` |
| `rating` | Average star rating (`0.0–5.0`) |
| `reviewCount` | Total review count |
| `priceRange` | Optional price indicator |
| `openHours` | Opening hours summary |
| `latitude` / `longitude` | Map coordinates |
| `mapsUrl` | Direct listing link |
| `reviews` | Sampled customer review snippets (when review mining is enabled) |
| `seoGapScore` | `0–100` agency opportunity score |
| `seoGaps` | List of actionable flags (e.g., `Missing website`, `Rating under 4.2`, `Under 25 reviews`) |
| `sourceMode` | Discovery mode used (`live-maps`, `geo-grid`, `places-directory`, `sidecar`) |

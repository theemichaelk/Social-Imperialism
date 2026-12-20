# Local Maps Query Planning

## Sensible Defaults

- **Language:** Infer from target location when clear; otherwise `en`
- **Coverage:** `standard` (up to 25–40 leads)
- **Depth:** `1` (conservative default; increase up to `5` for deeper sweeps)
- **Export format:** CSV + JSON available on every completed or partial job
- **Website email enrichment:** `false` by default (opt-in per job)
- **Customer review mining:** `false` by default (opt-in per job)
- **Proxy usage:** Uses active workspace Proxy Pool only when enabled by Admin

## Writing High-Signal Local Queries

Combine a clear business category with a specific city, region, or postal area:
- Prefer `med spas in Austin, TX` over `med spas`
- Prefer `commercial roofers in Phoenix, AZ` over `roofers`

For large metro areas where normal search under-covers neighborhoods, split into targeted neighborhood queries or switch to **Geo-Grid** mode:

```text
dentists in Austin Downtown
dentists in Austin South Congress
dentists in Austin Domain
dentists in Austin Cedar Park
```

## Coverage Levels

- **Quick Sample (`quick`):** 1 query, depth 1, max 10–15 leads — ideal for validating a niche in seconds.
- **Standard Search (`standard`):** 1–4 queries, depth 2, max 25–50 leads — ideal for campaign prospecting and SEO gap audits.
- **Geo-Grid Sweep (`grid`):** Bounding-box grid cells (`0.5–2.0 km`) across a city — ideal for agencies building full metro prospect databases (Growth & Enterprise tiers).

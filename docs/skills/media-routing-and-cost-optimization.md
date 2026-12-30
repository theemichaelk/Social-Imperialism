# Media Routing and Cost Optimization

## A-roll exclusion
A-roll segments are tagged track_role A_ROLL_AI_MANAGED, api NONE_A_ROLL, cost_tier A_ROLL_EXTERNAL. Stock is never assigned to A-roll by the media router. The studio renderer may fill a failed or over-budget A-roll scene with relevant stock video and logs why.

## Zero-cost cascade
Stock video first: Pexels Videos, Pixabay Videos, then Wikimedia Commons video. The rendition closest to the target aspect ratio is used, and clips must pass the strict B-roll relevance threshold. Only scenes without a relevant video fall back to stills: Pexels, Pixabay, Unsplash, Flickr, editorial web image search, then live internet image intelligence. Paid generation is capped by genre, by a per-video clip limit and by a monthly budget.

## Live image intelligence
When stills are needed, collect up to three unique, topic-relevant images per video. Convert abstract words into 2-5 word filmable queries. Skip keys already in the used-media ledger.

## Paid caps
Breaking news, vlog, how-to: 0 percent. Review and explainer: 10 percent. Documentary: 15 percent. Cinema and branded: 20 percent. Affiliate: 25 percent. Paid social: 30 percent.

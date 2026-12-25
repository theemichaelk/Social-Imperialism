'use strict';

/** 12 saved research prompts for the Research Library (imported into Prompt Vault surfaces). */
const RESEARCH_PROMPTS = Object.freeze([
  { id: 'research-score-source', title: 'Where the score actually comes from', ask: 'Using only my research library, which posts are at least 2.0x their profile median, and what do their first lines have in common?', note: 'Stays on the weighted score: reactions + comments x3 + shares x5.' },
  { id: 'research-whole-library', title: 'One question for the whole library', ask: 'Look across every captured post and name the single pattern I would miss if I only sorted by reactions.', note: 'Forces the analysis to use comments and shares, not the raw reaction count.' },
  { id: 'research-monday-outliers', title: 'Monday from the outliers', ask: "From this week's outlier posts, draft 3 new posts in my voice. Mark which captured post each draft is based on.", note: 'Drafts have to point back at a real captured post.' },
  { id: 'research-hook-bank', title: 'Hook bank from shares', ask: 'Take the opening line of my 10 most-shared posts and rewrite each as a question, a number-led line, and a contrarian line.', note: 'Uses the same hook labels the research library stores.' },
  { id: 'research-reel-length', title: 'Short reels versus long reels', ask: 'Compare the median score of reels at 30 seconds or under with reels longer than 30 seconds. Say which length is ahead and by how much.', note: 'Matches the long-versus-short reel split on the overview.' },
  { id: 'research-best-hour', title: 'Best hour, then stop', ask: 'Which weekday and hour have the highest total weighted score in my cadence grid? Give me one posting rule and nothing else.', note: "Reads the Mon-Sun heatmap instead of guessing a best time." },
  { id: 'research-profile-compare', title: 'Profile against profile', ask: 'Compare the profiles I name. For each, give posts, median score, outlier rate, and the hook they use most.', note: 'Same columns as the Compare view.' },
  { id: 'research-group-language', title: 'Group language', ask: 'From comments and posts captured in this group, list the phrases people use when they are stuck. Do not invent complaints that are not in the text.', note: 'For a group already captured. It does not browse any network.' },
  { id: 'research-caption-length', title: 'Caption length', ask: 'Bucket my posts by caption length and tell me whether longer captions have a higher median score. Quote one short and one long example.', note: 'Uses the longest-caption figure as a starting point, then checks the rest.' },
  { id: 'research-top-one-percent', title: 'What the top 1% shares', ask: 'In the Discovery slice, which hooks show up most, and which of those hooks is rare in the rest of the library?', note: 'Discovery is the top 1% of this library by outlier ratio.' },
  { id: 'research-seven-formats', title: 'A week with seven formats', ask: 'Propose 7 posts for next week, each a different content type I have already captured. Name the captured post that justifies each format.', note: 'Only content types that exist in the library.' },
  { id: 'research-client-readout', title: 'Client readout', ask: 'For the agency client I name, summarize their profiles, outlier count, and the one post I should show them first.', note: 'Uses the agency client assignments.' },
]);

function listResearchPrompts() {
  return { ok: true, count: RESEARCH_PROMPTS.length, prompts: RESEARCH_PROMPTS.map((p) => ({ ...p })) };
}

module.exports = { RESEARCH_PROMPTS, listResearchPrompts };

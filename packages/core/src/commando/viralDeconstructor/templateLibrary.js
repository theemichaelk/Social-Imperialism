'use strict';

/**
 * Categorized Viral Template Library (Viral Format Studio).
 *
 * Built-in templates live in the repo registry data/viral-templates/registry.json
 * (maintained deterministically by scripts/sync-viral-templates.js). Tenant additions
 * (custom templates, category overrides, uploaded example images) are stored per
 * (organizationId, projectId, campaignId) scope and merged on read, so one tenant's
 * edits never change what another tenant sees.
 *
 * Guards: magic-byte image validation + 15 MB cap + EXIF/metadata strip (shared with
 * sourceIngest), public http(s) SSRF guard for example URLs, redactCommando on every
 * stored/returned string, tenant isolation (403), SI_AUTOMATION_FREEZE (423),
 * JSON nesting depth <= 8 (400).
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cs = require('../commandoStore');
const ingest = require('./sourceIngest');

const { createHttpError, validateSafeId } = cs;

const FIRST_CLASS_CATEGORIES = Object.freeze(['seo', 'geo', 'aeo', 'ai', 'news', 'puzzles', 'quotes', 'lead-magnet', 'sports', 'startups', 'faith', 'business', 'humor', 'lifestyle']);
const CATEGORY_ALIASES = Object.freeze({
  'lead-magnets': 'lead-magnet', leadmagnet: 'lead-magnet', leadmagnets: 'lead-magnet', 'lead-generation': 'lead-magnet',
  puzzle: 'puzzles', quote: 'quotes', 'search-engine-optimization': 'seo', 'artificial-intelligence': 'ai',
  sport: 'sports', new: 'news', humour: 'humor', 'life-style': 'lifestyle',
  startup: 'startups', 'start-ups': 'startups', 'start-up': 'startups',
  'generative-engine-optimization': 'geo', 'answer-engine-optimization': 'aeo',
});
const MAX_CATEGORIES_PER_TEMPLATE = 20;
const MAX_EXAMPLES_PER_TEMPLATE = 50;
const MAX_TENANT_TEMPLATES = 200;
const MAX_JSON_DEPTH = 8;
const REGISTRY_REL = 'data/viral-templates/registry.json';
const KIND = 'viral-template-library';

/** Verified built-in format kits (authoritative seed for scripts/sync-viral-templates.js). */
const BUILTIN_TEMPLATES = Object.freeze([
  {
    "templateId": "editorial-contrast-news-card",
    "formatName": "Editorial Contrast News-Card / Dual-Role Inset Graphic",
    "categories": [
      "faith",
      "news",
      "sports"
    ],
    "keywords": [
      "boxing",
      "contrast",
      "faith",
      "from to",
      "headline",
      "history",
      "inset",
      "nba",
      "news",
      "prayer",
      "role reversal",
      "sports",
      "then and now"
    ],
    "niches": [
      "faith",
      "history",
      "news",
      "sports",
      "tech"
    ],
    "drive": {
      "folderId": "17-SqB7RWtgbivNPpahzmrLZ5p_HQ2PDq",
      "folderName": "Editorial Contrast News-Card format kit",
      "link": "https://drive.google.com/drive/folders/17-SqB7RWtgbivNPpahzmrLZ5p_HQ2PDq"
    },
    "layers": {
      "words": {
        "folder": "Words",
        "summary": "Three-line ALL-CAPS contrast headline on the lower black band; accent color on the known role and the new role.",
        "typography": {
          "family": "Montserrat",
          "weight": "Black (900)",
          "case": "ALL CAPS",
          "lines": 3,
          "alignment": "center"
        },
        "formulas": [
          "[NAME/SUBJECT] [PAST ROLE VERB] / [CONTEXT], NOW [NEW ROLE VERB] / [NEW ROLE] IN [PROJECT]",
          "FROM [ROLE A] / TO [ROLE B] — / THE [NICHE] [TWIST NOUN]",
          "THE [ARCHETYPE] WHO [PAST FEAT] / [BRIDGE] / NOW [SURPRISING NEW ROLE]",
          "[PRONOUN] STARTED IN A [HUMBLE PLACE] / NOW [PRONOUN] LEADS [BIG THING] / [BIG THING DETAIL] FROM [PLACE]",
          "[PRONOUN] RULED [ARENA] AS [TITLE] / NOW [PRONOUN] [HUMBLER VERB] / [PLACE] AS A [NEW ROLE]"
        ]
      },
      "background": {
        "folder": "Background ",
        "summary": "Hero photo with a smooth vertical fade to a solid black lower band (from ~77.5%) and a white divider with brand lockup at 80%.",
        "canvas": "1080x1350",
        "templates": [
          "cinematic studio gradient",
          "arena spotlight",
          "vault noir",
          "warm press-room bokeh",
          "tech midnight grid"
        ]
      },
      "character": {
        "folder": "Character ",
        "summary": "Hero subject on the left/center-left plus a circular inset (upper right) showing the contrasting role.",
        "present": true
      }
    },
    "captionBlueprint": {
      "formulas": [
        "[emoji][emoji] FROM [ROLE A] TO [ROLE B] — [SUBJECT] TAKES ON A VERY DIFFERENT [NICHE] ROLE....",
        "[emoji][emoji] [SUBJECT] WAS KNOWN AS [ROLE A]. NOW [ROLE B].... + question",
        "[emoji][emoji] SAME [PERSON], TWO VERY DIFFERENT [ROLES] — WHICH ONE SURPRISED YOU MOST?....",
        "[emoji][emoji] BEFORE THE [PRESENT ROLE], [SUBJECT] WAS [EARLIER ROLE]....",
        "[emoji][emoji] [ROLE A] BY DAY, [ROLE B] BY NIGHT — [STORY HOOK]....",
        "[emoji][emoji] FROM [HUMBLE START] TO [BIG ROLE] — [SUBJECT]'S [NICHE] PLOT TWIST...."
      ],
      "standardBlock": "opener + 7 single-dot spacer lines + #fyp #reels #trendingpost + niche/brand hashtags"
    },
    "goldExample": "editorial-contrast-news-card-gold-example.png",
    "examples": [
      {
        "exampleId": "editorial-contrast-news-card--editorial-contrast-news-card-gold-example",
        "file": "examples/editorial-contrast-news-card/editorial-contrast-news-card-gold-example.jpg",
        "originalFileName": "editorial-contrast-news-card-gold-example.png",
        "categories": [
          "faith",
          "news"
        ],
        "gold": true,
        "source": "verified-kit"
      },
      {
        "exampleId": "editorial-contrast-news-card--mon-1000-boxing-contrast",
        "file": "examples/editorial-contrast-news-card/mon-1000-boxing-contrast.jpg",
        "originalFileName": "mon-1000-boxing-contrast.jpg",
        "categories": [
          "sports"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "editorial-contrast-news-card--mon-2200-prayer-contrast",
        "file": "examples/editorial-contrast-news-card/mon-2200-prayer-contrast.jpg",
        "originalFileName": "mon-2200-prayer-contrast.jpg",
        "categories": [
          "faith"
        ],
        "gold": false,
        "source": "verified-kit"
      }
    ],
    "builtIn": true,
    "source": "verified-kit"
  },
  {
    "templateId": "editorial-quote-link-card",
    "formatName": "Editorial Quote Link-in-Comments Card",
    "categories": [
      "ai",
      "news"
    ],
    "keywords": [
      "ai",
      "editorial",
      "insight",
      "lesson",
      "link in comments",
      "news",
      "portrait",
      "quote",
      "wisdom"
    ],
    "niches": [
      "ai",
      "faith",
      "history",
      "memory",
      "news"
    ],
    "drive": {
      "folderId": "18P8-jgH1JokUDDPyyet0POrm9dQMfGr7",
      "folderName": "Editorial Quote Link-in-Comments Card format kit",
      "link": "https://drive.google.com/drive/folders/18P8-jgH1JokUDDPyyet0POrm9dQMfGr7"
    },
    "layers": {
      "words": {
        "folder": "Words",
        "summary": "Centered 2-3 line sentence-case quote in curly quotes over the portrait, brand lockup and footer link CTA.",
        "typography": {
          "family": "Libre Baskerville",
          "weight": "Regular",
          "case": "Sentence case",
          "lines": "2-3",
          "alignment": "center"
        },
        "formulas": [
          "“[SETUP CLAUSE], [SURPRISING TRUTH].”",
          "“It was never about [SMALL THING]. It was about [BIG MEANING].”",
          "“[VALUE STATEMENT] when [CONDITION].”",
          "“The [SUPERLATIVE] [THING] is never about [OBVIOUS]. It is about [HIDDEN].”",
          "“[SUBJECT] taught me that [LESSON].”"
        ]
      },
      "background": {
        "folder": "Background ",
        "summary": "Cinematic photo plate with bottom scrim and footer band.",
        "canvas": "1080x1350",
        "templates": [
          "crimson lounge scrim",
          "slate window scrim",
          "midnight chapel scrim"
        ]
      },
      "character": {
        "folder": "Character ",
        "summary": "One person, cinematic editorial portrait, calm and expressive, gaze slightly off camera.",
        "present": true
      }
    },
    "captionBlueprint": {
      "formulas": [
        "[emoji][emoji] [QUOTE IN ALL CAPS].... / [Question]?",
        "[emoji][emoji] [SUBJECT] SHARED THE ONE LESSON [AUDIENCE] NEVER FORGETS.... / Do you agree?",
        "[emoji][emoji] THE WORDS [SUBJECT] LIVES BY — AND WHY THEY MATTER NOW....",
        "[emoji][emoji] [QUOTE].... / Which part of this hits home for you?"
      ],
      "standardBlock": "opener + 7 single-dot spacer lines + #fyp #reels #trendingpost + niche/brand hashtags"
    },
    "goldExample": null,
    "examples": [
      {
        "exampleId": "editorial-quote-link-card--mon-0600-memory-quote",
        "file": "examples/editorial-quote-link-card/mon-0600-memory-quote.jpg",
        "originalFileName": "mon-0600-memory-quote.jpg",
        "categories": [
          "ai"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "editorial-quote-link-card--mon-1000-heist-quote",
        "file": "examples/editorial-quote-link-card/mon-1000-heist-quote.jpg",
        "originalFileName": "mon-1000-heist-quote.jpg",
        "categories": [
          "news"
        ],
        "gold": false,
        "source": "verified-kit"
      }
    ],
    "builtIn": true,
    "source": "verified-kit"
  },
  {
    "templateId": "high-engagement-puzzle-card",
    "formatName": "High-Engagement Puzzle Card",
    "categories": [
      "puzzles"
    ],
    "keywords": [
      "answer",
      "brain teaser",
      "challenge",
      "comment",
      "guess",
      "puzzle",
      "quiz",
      "riddle",
      "trivia"
    ],
    "niches": [
      "brain teasers",
      "math",
      "puzzles",
      "trivia"
    ],
    "drive": {
      "folderId": "1YNZzibKw0UQ-ZuNPbkr8LVV1zKW0d-xJ",
      "folderName": "Puzzle ",
      "link": "https://drive.google.com/drive/folders/1YNZzibKw0UQ-ZuNPbkr8LVV1zKW0d-xJ"
    },
    "layers": {
      "words": {
        "folder": "Words",
        "summary": "Challenge headline (e.g. \"I BET YOU CAN'T NAME ONE\", \"ONLY SHARP MINDS\") plus the puzzle prompt; the answer is never shown on the image.",
        "typography": {
          "family": "Bold display",
          "weight": "Bold",
          "case": "ALL CAPS headline",
          "alignment": "center"
        },
        "formulas": [
          "I BET YOU CAN'T NAME ONE — [CHALLENGE PROMPT]",
          "ONLY SHARP MINDS — [LOGIC OR NUMBER PROMPT]",
          "MOST PEOPLE WILL NOT GET THIS — [TRICK PROMPT]",
          "USE YOUR BRAIN ONLY — [REASONING PROMPT]"
        ]
      },
      "background": {
        "folder": "Background ",
        "summary": "Clean high-contrast puzzle background with the prompt area and a visual puzzle (sequence, matchsticks, riddle art).",
        "canvas": "1080x1350",
        "templates": [
          "cream puzzle background",
          "bold puzzle background"
        ]
      },
      "character": {
        "folder": "Character ",
        "summary": "Optional illustrated character reacting to the puzzle; characters: optional.",
        "present": false
      }
    },
    "captionBlueprint": {
      "formulas": [
        "[CHALLENGE HEADLINE] — [PUZZLE PROMPT] (answer only in the pinned reveal comment)",
        "[PUZZLE PROMPT] Comment your answer below."
      ],
      "standardBlock": "opener + 7 single-dot spacer lines + #fyp #reels #trendingpost + niche/brand hashtags",
      "reveal": "Pinned first comment reveals the answer after people guess."
    },
    "goldExample": null,
    "examples": [
      {
        "exampleId": "high-engagement-puzzle-card--puzzle-img-1783",
        "file": "examples/high-engagement-puzzle-card/puzzle-IMG_1783.jpg",
        "originalFileName": "puzzle-IMG_1783.jpg",
        "categories": [
          "puzzles"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "high-engagement-puzzle-card--puzzle-img-1789",
        "file": "examples/high-engagement-puzzle-card/puzzle-IMG_1789.jpg",
        "originalFileName": "puzzle-IMG_1789.jpg",
        "categories": [
          "puzzles"
        ],
        "gold": false,
        "source": "verified-kit"
      }
    ],
    "builtIn": true,
    "source": "verified-kit"
  },
  {
    "templateId": "inverted-black-top-editorial-card",
    "formatName": "Inverted Black-Top Editorial Card",
    "categories": [
      "ai",
      "news",
      "seo"
    ],
    "keywords": [
      "ai",
      "black top",
      "editorial",
      "headline",
      "news",
      "read more",
      "seo",
      "story",
      "twist"
    ],
    "niches": [
      "ai",
      "humor",
      "news",
      "seo",
      "tech"
    ],
    "drive": {
      "folderId": "16TGVYlKkkcZECYRvvm3ZTTe9fIphSyFu",
      "folderName": "Inverted Black-Top Editorial Card format kit",
      "link": "https://drive.google.com/drive/folders/16TGVYlKkkcZECYRvvm3ZTTe9fIphSyFu"
    },
    "layers": {
      "words": {
        "folder": "Words",
        "summary": "Stacked brand wordmark and a centered 3-5 line sentence-case white headline in the black top zone.",
        "typography": {
          "family": "Inter",
          "weight": "Bold",
          "case": "Sentence case",
          "lines": "3-5",
          "alignment": "center"
        },
        "formulas": [
          "[Subject]'s [news event] comes with [unexpected twist]",
          "This [person]'s [achievement] comes with a [story] nobody saw coming",
          "Why [subject]'s [decision] is [surprising judgment]",
          "[Subject] just [action], and [consequence]",
          "The [adjective] truth behind [subject]'s [event]"
        ]
      },
      "background": {
        "folder": "Background ",
        "summary": "Pure black canvas with a lower photo window (y ~45.5%-95.5%).",
        "canvas": "1080x1350",
        "templates": [
          "black window standard",
          "black window tall",
          "black window wide"
        ]
      },
      "character": {
        "folder": "Character ",
        "summary": "One person in an action or candid moment, ideally full body, in a colorful setting inside the lower photo window.",
        "present": true
      }
    },
    "captionBlueprint": {
      "formulas": [
        "[News summary in 1-2 sentences]. Read more in the comments.",
        "[Subject] just [action], and [twist]. Read more in the comments.",
        "[Surprising fact]. Here's why it matters. Read more in the comments.",
        "[Mock news headline for humor niche]. Read more in the comments."
      ],
      "standardBlock": "opener + 7 single-dot spacer lines + #fyp #reels #trendingpost + niche/brand hashtags"
    },
    "goldExample": null,
    "examples": [
      {
        "exampleId": "inverted-black-top-editorial-card--mon-0600-quantum-inverted",
        "file": "examples/inverted-black-top-editorial-card/mon-0600-quantum-inverted.jpg",
        "originalFileName": "mon-0600-quantum-inverted.jpg",
        "categories": [
          "ai"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "inverted-black-top-editorial-card--mon-1400-dad-inverted",
        "file": "examples/inverted-black-top-editorial-card/mon-1400-dad-inverted.jpg",
        "originalFileName": "mon-1400-dad-inverted.jpg",
        "categories": [
          "humor"
        ],
        "gold": false,
        "source": "verified-kit"
      }
    ],
    "builtIn": true,
    "source": "verified-kit"
  },
  {
    "templateId": "lead-magnet-zoom-inset-card",
    "formatName": "Lead-Magnet Zoom-Inset Card",
    "categories": [
      "ai",
      "business",
      "lead-magnet",
      "seo"
    ],
    "keywords": [
      "ai",
      "business",
      "checklist",
      "comment keyword",
      "free",
      "guide",
      "inset",
      "lead magnet",
      "list",
      "resources",
      "seo",
      "zoom"
    ],
    "niches": [
      "ai",
      "business",
      "marketing",
      "memory",
      "seo"
    ],
    "drive": {
      "folderId": "1nzsoN0SZc-RnTeg4iPhzgHXLztCHcdeZ",
      "folderName": "Lead-Magnet Zoom-Inset Card format kit",
      "link": "https://drive.google.com/drive/folders/1nzsoN0SZc-RnTeg4iPhzgHXLztCHcdeZ"
    },
    "layers": {
      "words": {
        "folder": "Words",
        "summary": "Four-line condensed ALL-CAPS pill headline; numbers and payoff words in red, ending on FREE [LEAD MAGNET].",
        "typography": {
          "family": "Barlow Condensed",
          "weight": "Black",
          "case": "ALL CAPS",
          "lines": 4,
          "alignment": "center"
        },
        "formulas": [
          "[PERSON] PUT [NUMBER]+ [ITEMS] / [WHO IT HELPS] / INTO ONE / FREE [LEAD MAGNET]",
          "[NUMBER] [RESOURCES] / EVERY [AUDIENCE] NEEDS / NOW IN ONE / FREE [FORMAT]",
          "THE [AUDIENCE] [SECRET] / THAT SAVES [BENEFIT] / IS NOW A / FREE [LEAD MAGNET]",
          "[PERSON] ORGANIZED / [NUMBER] [ITEMS] BY [SORT] / INTO ONE / FREE LIST",
          "STOP [PAIN] / [PERSON] MADE A / FREE [LEAD MAGNET] / FOR [AUDIENCE]"
        ]
      },
      "background": {
        "folder": "Background ",
        "summary": "Bright lifestyle photo (home office, living room, creator studio) with a black lower block.",
        "canvas": "1080x1350",
        "templates": [
          "bright home office black lower",
          "cozy living room black lower",
          "creator studio black lower"
        ]
      },
      "character": {
        "folder": "Character ",
        "summary": "Friendly person holding up a sheet/list toward the camera, plus a red-ringed circular zoom inset of the lead-magnet list.",
        "present": true
      }
    },
    "captionBlueprint": {
      "formulas": [
        "[emoji][emoji] Comment \"[KEYWORD]\" and we'll send you our [FREE RESOURCE]! / [What is inside in one line].",
        "[emoji][emoji] We put [NUMBER]+ [ITEMS] into one free [RESOURCE]. Comment \"[KEYWORD]\" to get it!",
        "[emoji][emoji] The free [RESOURCE] every [AUDIENCE] needs is ready. Comment \"[KEYWORD]\"!",
        "[emoji][emoji] Stop [PAIN]. Grab the free [RESOURCE] — comment \"[KEYWORD]\"."
      ],
      "standardBlock": "opener + 7 single-dot spacer lines + #fyp #reels #trendingpost + niche/brand hashtags"
    },
    "goldExample": null,
    "examples": [
      {
        "exampleId": "lead-magnet-zoom-inset-card--mon-0600-tech-leadmagnet",
        "file": "examples/lead-magnet-zoom-inset-card/mon-0600-tech-leadmagnet.jpg",
        "originalFileName": "mon-0600-tech-leadmagnet.jpg",
        "categories": [
          "ai",
          "lead-magnet"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "lead-magnet-zoom-inset-card--mon-1000-memory-leadmagnet",
        "file": "examples/lead-magnet-zoom-inset-card/mon-1000-memory-leadmagnet.jpg",
        "originalFileName": "mon-1000-memory-leadmagnet.jpg",
        "categories": [
          "lead-magnet",
          "seo"
        ],
        "gold": false,
        "source": "verified-kit"
      }
    ],
    "builtIn": true,
    "source": "verified-kit"
  },
  {
    "templateId": "story-headline-overlay-card",
    "formatName": "Story Headline Overlay Card",
    "categories": [
      "ai",
      "lifestyle",
      "news"
    ],
    "keywords": [
      "ai",
      "event",
      "generous",
      "giveaway",
      "headline",
      "lifestyle",
      "news",
      "overlay",
      "story",
      "surprise"
    ],
    "niches": [
      "ai",
      "fashion",
      "lifestyle",
      "news",
      "tech"
    ],
    "drive": {
      "folderId": "1Djd-a2zONBQXJsljAcWgLLhqf3aTyjxB",
      "folderName": "Story Headline Overlay Card format kit",
      "link": "https://drive.google.com/drive/folders/1Djd-a2zONBQXJsljAcWgLLhqf3aTyjxB"
    },
    "layers": {
      "words": {
        "folder": "Words",
        "summary": "Four-line condensed ALL-CAPS headline overlay across the lower half; lines 2-3 highlighted yellow.",
        "typography": {
          "family": "Barlow Condensed",
          "weight": "Black",
          "case": "ALL CAPS",
          "lines": 4,
          "alignment": "center"
        },
        "formulas": [
          "THIS [ROLE] IS / [GENEROUS ACTION] / [FREQUENCY/OBJECT] / UNTIL [DEADLINE]",
          "THIS [ROLE] IS / [DOING SOMETHING UNEXPECTED] / [FOR WHOM] / [TIME FRAME]",
          "[NUMBER] [PEOPLE] GOT / [SURPRISE] / FROM THIS [ROLE] / IN [PLACE]",
          "THIS [ROLE] TURNED / [SMALL GESTURE] / INTO [BIG RESULT] / IN [TIME]",
          "WHY THIS [ROLE] / [ACTION] / HAS EVERYONE / TALKING"
        ]
      },
      "background": {
        "folder": "Background ",
        "summary": "Event step-and-repeat backdrop with a bottom scrim behind the headline.",
        "canvas": "1080x1350",
        "templates": [
          "teal step-repeat",
          "midnight blue step-repeat",
          "burgundy step-repeat"
        ]
      },
      "character": {
        "folder": "Character ",
        "summary": "One confident person, waist-up event portrait, soft smile, looking at camera, centered.",
        "present": true
      }
    },
    "captionBlueprint": {
      "formulas": [
        "[emoji][emoji] [STORY IN ONE SENTENCE].... / [Personal question]?",
        "[emoji][emoji] THIS [ROLE] IS [GENEROUS ACTION] EVERY [PERIOD] UNTIL [DEADLINE].... / What would you do with it?",
        "[emoji][emoji] [NUMBER] [PEOPLE] ARE GETTING [SURPRISE] FROM THIS [ROLE].... / Would you enter?",
        "[emoji][emoji] [ROLE] TURNED [SMALL GESTURE] INTO [BIG RESULT].... / What is your take?"
      ],
      "standardBlock": "opener + 7 single-dot spacer lines + #fyp #reels #trendingpost + niche/brand hashtags"
    },
    "goldExample": null,
    "examples": [
      {
        "exampleId": "story-headline-overlay-card--mon-0600-rwears-story",
        "file": "examples/story-headline-overlay-card/mon-0600-rwears-story.jpg",
        "originalFileName": "mon-0600-rwears-story.jpg",
        "categories": [
          "lifestyle"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "story-headline-overlay-card--mon-1000-tech-story",
        "file": "examples/story-headline-overlay-card/mon-1000-tech-story.jpg",
        "originalFileName": "mon-1000-tech-story.jpg",
        "categories": [
          "ai"
        ],
        "gold": false,
        "source": "verified-kit"
      }
    ],
    "builtIn": true,
    "source": "verified-kit"
  },
  {
    "templateId": "vintage-bw-multicolor-quote-card",
    "formatName": "Vintage BW Multi-Color Quote Card",
    "categories": [
      "business",
      "quotes"
    ],
    "keywords": [
      "black and white",
      "business",
      "lesson",
      "mindset",
      "motivation",
      "multicolor",
      "quote",
      "vintage",
      "wisdom"
    ],
    "niches": [
      "business",
      "humor",
      "motivation",
      "quotes",
      "sports"
    ],
    "drive": {
      "folderId": "1312eX5cI6wXMWCVtGmYLlif6up73hlmQ",
      "folderName": "Vintage BW Multi-Color Quote Card format kit",
      "link": "https://drive.google.com/drive/folders/1312eX5cI6wXMWCVtGmYLlif6up73hlmQ"
    },
    "layers": {
      "words": {
        "folder": "Words",
        "summary": "Four-line ALL-CAPS serif quote with a rotating white / gold / purple line-color rhythm and a large opening quote mark.",
        "typography": {
          "family": "Playfair Display",
          "weight": "Bold",
          "case": "ALL CAPS",
          "lines": 4,
          "alignment": "center"
        },
        "formulas": [
          "[PERSON TYPE] WHO [ACTION] / [CONTEXT] / [HIDDEN TRUTH] / [TIME PHRASE].",
          "[GROUP] REMEMBERS / [VISIBLE THING], / BUT [WINNERS] REMEMBER / [INVISIBLE THING].",
          "[SETUP] / [COMMON EXCUSE] / [TWIST] / [PUNCHLINE].",
          "NEVER [ACTION] / [WHO] [BETRAYAL], / BECAUSE [LESSON] / [CONSEQUENCE].",
          "THE [NOUN] YOU / [VERB] IN SILENCE / WILL [RESULT] / [TIME]."
        ]
      },
      "background": {
        "folder": "Background ",
        "summary": "Vintage textured backdrop with the black-and-white portrait fading into the quote zone.",
        "canvas": "1080x1350",
        "templates": [
          "vintage grey texture",
          "vintage charcoal texture",
          "vintage light texture"
        ]
      },
      "character": {
        "folder": "Character ",
        "summary": "One person in a black-and-white vintage studio portrait, centered, head in the upper half.",
        "present": true
      }
    },
    "captionBlueprint": {
      "formulas": [
        "[emoji][emoji] [TEASER OF THE QUOTE'S IDEA].... / Do you agree?",
        "[emoji][emoji] [QUOTE LINE].... / Who needs to hear this?",
        "[emoji][emoji] READ THIS BEFORE YOU TRUST [PERSON TYPE]....",
        "[emoji][emoji] [RELATABLE SETUP].... / Tag someone who does this."
      ],
      "standardBlock": "opener + 7 single-dot spacer lines + #fyp #reels #trendingpost + niche/brand hashtags"
    },
    "goldExample": null,
    "examples": [
      {
        "exampleId": "vintage-bw-multicolor-quote-card--mon-0600-boxing-quote",
        "file": "examples/vintage-bw-multicolor-quote-card/mon-0600-boxing-quote.jpg",
        "originalFileName": "mon-0600-boxing-quote.jpg",
        "categories": [
          "quotes"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "vintage-bw-multicolor-quote-card--mon-1400-dad-quote",
        "file": "examples/vintage-bw-multicolor-quote-card/mon-1400-dad-quote.jpg",
        "originalFileName": "mon-1400-dad-quote.jpg",
        "categories": [
          "humor",
          "quotes"
        ],
        "gold": false,
        "source": "verified-kit"
      }
    ],
    "builtIn": true,
    "source": "verified-kit"
  },
  {
    "templateId": "seo-annotated-dashboard-update-card",
    "formatName": "SEO Annotated Dashboard Update Card",
    "categories": [
      "aeo",
      "ai",
      "geo",
      "news",
      "seo"
    ],
    "keywords": [
      "aeo",
      "ai",
      "ai search",
      "annotated",
      "annotation",
      "dashboard",
      "generative ai",
      "geo",
      "news",
      "reporting",
      "seo",
      "update",
      "visibility"
    ],
    "niches": [
      "ai",
      "geo",
      "local business",
      "news",
      "seo",
      "tech"
    ],
    "drive": {
      "folderId": "1yvQh00nZ6AU5UUoEWPexsMvMP-z4ijZI",
      "folderName": "SEO Annotated Dashboard Update format kit",
      "link": "https://drive.google.com/drive/folders/1yvQh00nZ6AU5UUoEWPexsMvMP-z4ijZI"
    },
    "layers": {
      "words": {
        "folder": "Words",
        "summary": "Thought-leadership caption: observation opener, four audience questions, an 'until recently' contrast, a numbered 1-4 feature list, a strategic take, a discussion question and #SEO #GEO #AEO hashtags.",
        "formulas": [
          "For [AUDIENCE], one of the biggest challenges with [TOPIC] has been [PROBLEM].",
          "Many [AUDIENCE] want to know: [QUESTION] x4",
          "Until recently, [OLD WAY]. [PLATFORM] is changing that.",
          "[NEW REPORTING] adds: 1. [FEATURE] 2. [FEATURE] 3. [FEATURE] 4. [FEATURE]",
          "The bigger question: [STRATEGIC QUESTION]",
          "Our approach: [3-4 STEP APPROACH].",
          "[AUDIENCE]: [DISCUSSION QUESTION]?",
          "#SEO #GEO #AEO #AISearch [NICHE TAGS]"
        ]
      },
      "background": {
        "folder": "Background ",
        "summary": "Clean dashboard post frame (light blue gradient, white or soft lavender) with the caption block on top (0-58%) and an analytics dashboard zone at the bottom.",
        "canvas": "1080x1350",
        "templates": [
          "light blue gradient dashboard frame",
          "clean white dashboard frame",
          "soft lavender dashboard frame"
        ]
      },
      "character": {
        "folder": "Character ",
        "summary": "No people; the focal layer is blue pill callout badges with curved blue arrows pointing at the new sidebar feature and the new metric cards.",
        "present": false
      }
    },
    "captionBlueprint": {
      "formulas": [
        "For [AUDIENCE], one of the biggest challenges with [TOPIC] has been [PROBLEM].",
        "Many [AUDIENCE] want to know: [QUESTION] x4",
        "Until recently, [OLD WAY]. [PLATFORM] is changing that.",
        "[NEW REPORTING] adds: 1. [FEATURE] 2. [FEATURE] 3. [FEATURE] 4. [FEATURE]",
        "The bigger question: [STRATEGIC QUESTION]",
        "Our approach: [3-4 STEP APPROACH].",
        "[AUDIENCE]: [DISCUSSION QUESTION]?",
        "#SEO #GEO #AEO #AISearch [NICHE TAGS]"
      ],
      "standardBlock": "opener + 7 single-dot spacer lines + #fyp #reels #trendingpost + niche/brand hashtags"
    },
    "goldExample": null,
    "examples": [
      {
        "exampleId": "seo-annotated-dashboard-update-card--contact-sheet-batch-01",
        "file": "examples/seo-annotated-dashboard-update-card/contact-sheet-batch-01.jpg",
        "originalFileName": "contact-sheet-batch-01.png",
        "categories": [
          "aeo",
          "ai",
          "geo",
          "news",
          "seo"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "seo-annotated-dashboard-update-card--wed-0600-quantum-aidashboard",
        "file": "examples/seo-annotated-dashboard-update-card/wed-0600-quantum-aidashboard.jpg",
        "originalFileName": "wed-0600-quantum-aidashboard.png",
        "categories": [
          "aeo",
          "ai",
          "geo",
          "seo"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "seo-annotated-dashboard-update-card--wed-1000-tech-aidashboard",
        "file": "examples/seo-annotated-dashboard-update-card/wed-1000-tech-aidashboard.jpg",
        "originalFileName": "wed-1000-tech-aidashboard.png",
        "categories": [
          "aeo",
          "ai",
          "geo",
          "seo"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "seo-annotated-dashboard-update-card--wed-1400-tsbr-aidashboard",
        "file": "examples/seo-annotated-dashboard-update-card/wed-1400-tsbr-aidashboard.jpg",
        "originalFileName": "wed-1400-tsbr-aidashboard.png",
        "categories": [
          "aeo",
          "ai",
          "geo",
          "seo"
        ],
        "gold": false,
        "source": "verified-kit"
      }
    ],
    "builtIn": true,
    "source": "verified-kit"
  },
  {
    "templateId": "seo-traffic-drop-checklist-card",
    "formatName": "SEO Traffic-Drop Checklist Card",
    "categories": [
      "lead-magnet",
      "seo"
    ],
    "keywords": [
      "analytics",
      "checklist",
      "drop",
      "free checklist",
      "lead magnet",
      "lost traffic",
      "recovery",
      "seo",
      "traffic",
      "traffic drop",
      "update"
    ],
    "niches": [
      "agency",
      "local business",
      "memory",
      "seo",
      "startup"
    ],
    "drive": {
      "folderId": "1OvDdz_jiWGkeHCBcsSPinmoWzaQUHF2X",
      "folderName": "SEO Traffic-Drop Checklist format kit",
      "link": "https://drive.google.com/drive/folders/1OvDdz_jiWGkeHCBcsSPinmoWzaQUHF2X"
    },
    "layers": {
      "words": {
        "folder": "Words",
        "summary": "Pain-point opener, context about recent updates, a free checklist offer, hyphen bullets of what the checks do, an AI-prompt bonus line, a link CTA and a hopeful closer.",
        "formulas": [
          "If [PAIN: lost traffic / rankings] recently, [OFFER LINE].",
          "[CONTEXT: recent updates / changes].",
          "So I turned [EXPERIENCE] into a free [RESOURCE].",
          "It takes you through [N] checks that help you: - [CHECK] x 7-9",
          "Every check explains what to look for, where to find it and why it matters.",
          "Work through it manually or connect [DATA SOURCE] to [AI ASSISTANT] and use the included prompt.",
          "Get the free [RESOURCE]: [CTA]",
          "[HOPEFUL CLOSER]"
        ]
      },
      "background": {
        "folder": "Background ",
        "summary": "Clean analytics post frame (white, soft grey or pale blue) with the caption block on top (0-64%), a KPI strip and a line chart zone at the bottom.",
        "canvas": "1080x1350",
        "templates": [
          "clean white analytics frame",
          "soft grey analytics frame",
          "pale blue analytics frame"
        ]
      },
      "character": {
        "folder": "Character ",
        "summary": "No people; the focal layer is a bold red downward arrow over the line chart that drops sharply at the right.",
        "present": false
      }
    },
    "captionBlueprint": {
      "formulas": [
        "If [PAIN: lost traffic / rankings] recently, [OFFER LINE].",
        "[CONTEXT: recent updates / changes].",
        "So I turned [EXPERIENCE] into a free [RESOURCE].",
        "It takes you through [N] checks that help you: - [CHECK] x 7-9",
        "Every check explains what to look for, where to find it and why it matters.",
        "Work through it manually or connect [DATA SOURCE] to [AI ASSISTANT] and use the included prompt.",
        "Get the free [RESOURCE]: [CTA]",
        "[HOPEFUL CLOSER]"
      ],
      "standardBlock": "opener + 7 single-dot spacer lines + #fyp #reels #trendingpost + niche/brand hashtags"
    },
    "goldExample": null,
    "examples": [
      {
        "exampleId": "seo-traffic-drop-checklist-card--contact-sheet-batch-01",
        "file": "examples/seo-traffic-drop-checklist-card/contact-sheet-batch-01.jpg",
        "originalFileName": "contact-sheet-batch-01.png",
        "categories": [
          "lead-magnet",
          "seo"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "seo-traffic-drop-checklist-card--tue-0600-memory-trafficdrop",
        "file": "examples/seo-traffic-drop-checklist-card/tue-0600-memory-trafficdrop.jpg",
        "originalFileName": "tue-0600-memory-trafficdrop.png",
        "categories": [
          "lead-magnet",
          "seo"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "seo-traffic-drop-checklist-card--tue-1000-tsbr-trafficdrop",
        "file": "examples/seo-traffic-drop-checklist-card/tue-1000-tsbr-trafficdrop.jpg",
        "originalFileName": "tue-1000-tsbr-trafficdrop.png",
        "categories": [
          "lead-magnet",
          "seo"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "seo-traffic-drop-checklist-card--tue-1400-social-trafficdrop",
        "file": "examples/seo-traffic-drop-checklist-card/tue-1400-social-trafficdrop.jpg",
        "originalFileName": "tue-1400-social-trafficdrop.png",
        "categories": [
          "lead-magnet",
          "seo"
        ],
        "gold": false,
        "source": "verified-kit"
      }
    ],
    "builtIn": true,
    "source": "verified-kit"
  },
  {
    "templateId": "seo-two-step-hack-proof-card",
    "formatName": "SEO 2-Step Hack Proof Card",
    "categories": [
      "ai",
      "geo",
      "seo"
    ],
    "keywords": [
      "ai",
      "callout",
      "copy paste",
      "geo",
      "hack",
      "impressions",
      "proof",
      "query",
      "regex",
      "search console",
      "seo",
      "steps",
      "two step"
    ],
    "niches": [
      "ai",
      "daycare",
      "geo",
      "local business",
      "seo",
      "tech"
    ],
    "drive": {
      "folderId": "11YZlJVW9Eqiuk_lRghPcUf4pyWQ6RZwm",
      "folderName": "SEO 2-Step Hack Proof format kit",
      "link": "https://drive.google.com/drive/folders/11YZlJVW9Eqiuk_lRghPcUf4pyWQ6RZwm"
    },
    "layers": {
      "words": {
        "folder": "Words",
        "summary": "Short copy-paste 'hack' caption on top: hook line, step list with a regex or prompt to paste, what the result shows, how to act on it, and a soft first-comment CTA.",
        "formulas": [
          "[HOOK: simple/quick SEO win for AUDIENCE]",
          "Open [PROPERTY] in Search Console / Performance -> Search results / Add filter -> Query -> Custom (regex) / Paste this: [PATTERN] / It surfaces [WHAT IT REVEALS].",
          "Pick the ones with [HIGH METRIC] and [LOW METRIC]. [ACTION] on the page that already ranks.",
          "I run this [WHEN]. You show up with [DELIVERABLE] from [OWN DATA].",
          "[AI FOLLOW-UP QUESTION]? [CTA: link in the first comment]"
        ]
      },
      "background": {
        "folder": "Background ",
        "summary": "Clean LinkedIn-style post frame (white, soft grey or pale blue) with a caption zone on top (0-38%) and a two-panel stacked analytics proof zone below.",
        "canvas": "1080x1350",
        "templates": [
          "clean white post frame",
          "soft grey post frame",
          "pale blue post frame"
        ]
      },
      "character": {
        "folder": "Character ",
        "summary": "No people; the focal layer is a pair of bold orange callout frames, one around the filter input (step 1) and one around the resulting query table (step 2).",
        "present": false
      }
    },
    "captionBlueprint": {
      "formulas": [
        "[HOOK: simple/quick SEO win for AUDIENCE]",
        "Open [PROPERTY] in Search Console / Performance -> Search results / Add filter -> Query -> Custom (regex) / Paste this: [PATTERN] / It surfaces [WHAT IT REVEALS].",
        "Pick the ones with [HIGH METRIC] and [LOW METRIC]. [ACTION] on the page that already ranks.",
        "I run this [WHEN]. You show up with [DELIVERABLE] from [OWN DATA].",
        "[AI FOLLOW-UP QUESTION]? [CTA: link in the first comment]"
      ],
      "standardBlock": "opener + 7 single-dot spacer lines + #fyp #reels #trendingpost + niche/brand hashtags"
    },
    "goldExample": null,
    "examples": [
      {
        "exampleId": "seo-two-step-hack-proof-card--contact-sheet-batch-01",
        "file": "examples/seo-two-step-hack-proof-card/contact-sheet-batch-01.jpg",
        "originalFileName": "contact-sheet-batch-01.png",
        "categories": [
          "ai",
          "geo",
          "seo"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "seo-two-step-hack-proof-card--mon-0600-quantum-twostephack",
        "file": "examples/seo-two-step-hack-proof-card/mon-0600-quantum-twostephack.jpg",
        "originalFileName": "mon-0600-quantum-twostephack.png",
        "categories": [
          "ai",
          "geo",
          "seo"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "seo-two-step-hack-proof-card--mon-1000-cellstop-twostephack",
        "file": "examples/seo-two-step-hack-proof-card/mon-1000-cellstop-twostephack.jpg",
        "originalFileName": "mon-1000-cellstop-twostephack.png",
        "categories": [
          "geo",
          "seo"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "seo-two-step-hack-proof-card--mon-1400-chrystal-twostephack",
        "file": "examples/seo-two-step-hack-proof-card/mon-1400-chrystal-twostephack.jpg",
        "originalFileName": "mon-1400-chrystal-twostephack.png",
        "categories": [
          "geo",
          "seo"
        ],
        "gold": false,
        "source": "verified-kit"
      }
    ],
    "builtIn": true,
    "source": "verified-kit"
  },
  {
    "templateId": "sports-full-bleed-masthead-headline-card",
    "formatName": "Sports Full-Bleed Masthead Headline Card",
    "categories": [
      "news",
      "sports"
    ],
    "keywords": [
      "athlete",
      "boxing",
      "coach",
      "full bleed",
      "headline",
      "masthead",
      "nba",
      "portrait",
      "sports",
      "sports news",
      "vignette"
    ],
    "niches": [
      "boxing",
      "mma",
      "nba",
      "sports",
      "sports news"
    ],
    "drive": {
      "folderId": "1HIXNd7IEtftGQ0AAhK6bhNsZEC8a9nx-",
      "folderName": "Sports Full-Bleed Masthead Headline format kit",
      "link": "https://drive.google.com/drive/folders/1HIXNd7IEtftGQ0AAhK6bhNsZEC8a9nx-"
    },
    "layers": {
      "words": {
        "folder": "Words",
        "summary": "One-sentence caption on the top white band, a bright red italic masthead pill at bottom-left and a crisp bold white left-aligned 3-line headline below the badge.",
        "formulas": [
          "[SUBJECT] did not [TAKE LONG / WAIT LONG] to [OUTCOME].",
          "[OWN MASTHEAD]",
          "[SUBJECT] [ACTION VERB]",
          "[CONTEXT PHRASE]",
          "[PAYOFF PHRASE]"
        ]
      },
      "background": {
        "folder": "Background ",
        "summary": "White, warm or cool caption band above a full-bleed hero photo plate with a deep bottom dark gradient vignette; dashed guides mark the caption, masthead and headline slots.",
        "canvas": "1080x1350",
        "templates": [
          "cool caption dark vignette",
          "hero plate",
          "hero plate 2",
          "hero plate 3",
          "warm caption dark vignette",
          "white caption dark vignette"
        ]
      },
      "character": {
        "folder": "Character ",
        "summary": "single full-bleed hero subject: athlete, coach, or arena portrait. No inset circles.",
        "present": true
      }
    },
    "captionBlueprint": {
      "formulas": [
        "[SUBJECT] did not [TAKE LONG / WAIT LONG] to [OUTCOME].",
        "[ONE FOLLOW-UP SENTENCE WITH THE NEW DETAIL].",
        "[DISCUSSION QUESTION]"
      ],
      "standardBlock": "opener + 7 single-dot spacer lines + #fyp #reels #trendingpost + niche/brand hashtags"
    },
    "goldExample": null,
    "examples": [
      {
        "exampleId": "sports-full-bleed-masthead-headline-card--contact-sheet-batch-01",
        "file": "examples/sports-full-bleed-masthead-headline-card/contact-sheet-batch-01.jpg",
        "originalFileName": "contact-sheet-batch-01.png",
        "categories": [
          "news",
          "sports"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "sports-full-bleed-masthead-headline-card--thu-0600-boxingresults-masthead",
        "file": "examples/sports-full-bleed-masthead-headline-card/thu-0600-boxingresults-masthead.jpg",
        "originalFileName": "thu-0600-boxingresults-masthead.png",
        "categories": [
          "news",
          "sports"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "sports-full-bleed-masthead-headline-card--thu-1000-nbaplayoffs-masthead",
        "file": "examples/sports-full-bleed-masthead-headline-card/thu-1000-nbaplayoffs-masthead.jpg",
        "originalFileName": "thu-1000-nbaplayoffs-masthead.png",
        "categories": [
          "news",
          "sports"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "sports-full-bleed-masthead-headline-card--thu-1400-tsbrsports-masthead",
        "file": "examples/sports-full-bleed-masthead-headline-card/thu-1400-tsbrsports-masthead.jpg",
        "originalFileName": "thu-1400-tsbrsports-masthead.png",
        "categories": [
          "news",
          "sports"
        ],
        "gold": false,
        "source": "verified-kit"
      }
    ],
    "builtIn": true,
    "source": "verified-kit"
  },
  {
    "templateId": "sports-two-panel-action-sequence-strip",
    "formatName": "Sports 2-Panel Action Sequence Strip",
    "categories": [
      "news",
      "sports"
    ],
    "keywords": [
      "action",
      "boxing",
      "broadcast",
      "highlight",
      "knockout",
      "nba",
      "play",
      "reaction",
      "sequence",
      "sports",
      "two panel"
    ],
    "niches": [
      "boxing",
      "mma",
      "nba",
      "sports",
      "sports highlights"
    ],
    "drive": {
      "folderId": "1IlJ4RScllXYty4dvuL4_DiFM5SCB2xMt",
      "folderName": "Sports 2-Panel Action Sequence Strip format kit",
      "link": "https://drive.google.com/drive/folders/1IlJ4RScllXYty4dvuL4_DiFM5SCB2xMt"
    },
    "layers": {
      "words": {
        "folder": "Words",
        "summary": "Ultra-short high-energy exclamation caption above the panels; the action stills themselves carry zero text overlay.",
        "formulas": [
          "[ULTRA-SHORT HIGH-ENERGY ACTION]!!",
          "[MOMENT] + [RESULT]!!"
        ]
      },
      "background": {
        "folder": "Background ",
        "summary": "White, warm or cool two-panel frame stacking two live-action stills separated by a crisp thin white horizontal bar; frame labels are guides only.",
        "canvas": "1080x1350",
        "templates": [
          "cool two panel frame",
          "warm two panel frame",
          "white two panel frame"
        ]
      },
      "character": {
        "folder": "Character ",
        "summary": "two live-action broadcast stills: top = decisive impact/shot/play, bottom = immediate reaction/aftermath",
        "present": true
      }
    },
    "captionBlueprint": {
      "formulas": [
        "[ULTRA-SHORT HIGH-ENERGY ACTION]!!",
        "[MOMENT] + [RESULT]!!"
      ],
      "standardBlock": "opener + 7 single-dot spacer lines + #fyp #reels #trendingpost + niche/brand hashtags"
    },
    "goldExample": null,
    "examples": [
      {
        "exampleId": "sports-two-panel-action-sequence-strip--contact-sheet-batch-01",
        "file": "examples/sports-two-panel-action-sequence-strip/contact-sheet-batch-01.jpg",
        "originalFileName": "contact-sheet-batch-01.png",
        "categories": [
          "news",
          "sports"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "sports-two-panel-action-sequence-strip--fri-0600-boxingresults-sequence",
        "file": "examples/sports-two-panel-action-sequence-strip/fri-0600-boxingresults-sequence.jpg",
        "originalFileName": "fri-0600-boxingresults-sequence.png",
        "categories": [
          "news",
          "sports"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "sports-two-panel-action-sequence-strip--fri-1000-nbaplayoffs-sequence",
        "file": "examples/sports-two-panel-action-sequence-strip/fri-1000-nbaplayoffs-sequence.jpg",
        "originalFileName": "fri-1000-nbaplayoffs-sequence.png",
        "categories": [
          "news",
          "sports"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "sports-two-panel-action-sequence-strip--fri-1400-tsbrsports-sequence",
        "file": "examples/sports-two-panel-action-sequence-strip/fri-1400-tsbrsports-sequence.jpg",
        "originalFileName": "fri-1400-tsbrsports-sequence.png",
        "categories": [
          "news",
          "sports"
        ],
        "gold": false,
        "source": "verified-kit"
      }
    ],
    "builtIn": true,
    "source": "verified-kit"
  },
  {
    "templateId": "news-multi-photo-collage-masthead-card",
    "formatName": "News Multi-Photo Collage Masthead Card",
    "categories": [
      "business",
      "lifestyle",
      "news"
    ],
    "keywords": [
      "collage",
      "headline",
      "local news",
      "masthead",
      "multi photo",
      "news",
      "photo strip",
      "story"
    ],
    "niches": [
      "history",
      "lifestyle",
      "local news",
      "news",
      "true crime"
    ],
    "drive": {
      "folderId": "1lQdjI-40jQqTx_m_RO0cvk080eXv1Osc",
      "folderName": "News Multi-Photo Collage Masthead format kit",
      "link": "https://drive.google.com/drive/folders/1lQdjI-40jQqTx_m_RO0cvk080eXv1Osc"
    },
    "layers": {
      "words": {
        "folder": "Words",
        "summary": "Short emotional or curiosity-gap caption on the white header, a bright red italic brand masthead badge at bottom-left and a bold white left-aligned headline.",
        "formulas": [
          "[CAPTION: short curiosity-gap or emotional line about the story]",
          "[TOP STRIP: 2-3 supporting story photos, optional yellow circle on the key detail]",
          "[RED MASTHEAD BADGE: BRAND NAME]",
          "[HEADLINE: subject + surprising event + concrete detail]"
        ]
      },
      "background": {
        "folder": "Background ",
        "summary": "Layout templates show photo slots and vignette zones on white, soft-grey and warm-cream post frames; drop story photos into the slots.",
        "canvas": "1080x1350",
        "templates": [
          "collage layout soft grey",
          "collage layout warm cream",
          "collage layout white"
        ]
      },
      "character": {
        "folder": "Character ",
        "summary": "Story subjects and scenes: hero subject plus 2-3 supporting context photos. Original AI-generated editorial photos, no real people, no third-party logos.",
        "present": true
      }
    },
    "captionBlueprint": {
      "formulas": [
        "[CAPTION: short curiosity-gap or emotional line about the story]",
        "[TOP STRIP: 2-3 supporting story photos, optional yellow circle on the key detail]",
        "[RED MASTHEAD BADGE: BRAND NAME]",
        "[HEADLINE: subject + surprising event + concrete detail]"
      ],
      "standardBlock": "opener + 7 single-dot spacer lines + #fyp #reels #trendingpost + niche/brand hashtags"
    },
    "goldExample": null,
    "examples": [
      {
        "exampleId": "news-multi-photo-collage-masthead-card--contact-sheet-batch-01",
        "file": "examples/news-multi-photo-collage-masthead-card/contact-sheet-batch-01.jpg",
        "originalFileName": "contact-sheet-batch-01.png",
        "categories": [
          "business",
          "lifestyle",
          "news"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "news-multi-photo-collage-masthead-card--mon-0600-heist-collage",
        "file": "examples/news-multi-photo-collage-masthead-card/mon-0600-heist-collage.jpg",
        "originalFileName": "mon-0600-heist-collage.png",
        "categories": [
          "business",
          "lifestyle",
          "news"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "news-multi-photo-collage-masthead-card--mon-1000-arlington-collage",
        "file": "examples/news-multi-photo-collage-masthead-card/mon-1000-arlington-collage.jpg",
        "originalFileName": "mon-1000-arlington-collage.png",
        "categories": [
          "business",
          "lifestyle",
          "news"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "news-multi-photo-collage-masthead-card--mon-1400-prayer-collage",
        "file": "examples/news-multi-photo-collage-masthead-card/mon-1400-prayer-collage.jpg",
        "originalFileName": "mon-1400-prayer-collage.png",
        "categories": [
          "business",
          "lifestyle",
          "news"
        ],
        "gold": false,
        "source": "verified-kit"
      }
    ],
    "builtIn": true,
    "source": "verified-kit"
  },
  {
    "templateId": "news-split-screen-versus-photo-card",
    "formatName": "News Split-Screen Versus Photo Card",
    "categories": [
      "business",
      "lifestyle",
      "news"
    ],
    "keywords": [
      "comparison",
      "headline",
      "masthead",
      "news",
      "split screen",
      "versus",
      "vs"
    ],
    "niches": [
      "boxing",
      "business",
      "nba",
      "news",
      "sports"
    ],
    "drive": {
      "folderId": "1o1R6-5l1FcDTlt4LAHKE2iifenvSsxWQ",
      "folderName": "News Split-Screen Versus Photo format kit",
      "link": "https://drive.google.com/drive/folders/1o1R6-5l1FcDTlt4LAHKE2iifenvSsxWQ"
    },
    "layers": {
      "words": {
        "folder": "Words",
        "summary": "Short setup caption on white, a bright red masthead pill bottom-left and a bold white left-aligned headline spanning both halves of the split.",
        "formulas": [
          "[CAPTION: two sides, one stakes line]",
          "[LEFT PHOTO: side A] | [RIGHT PHOTO: side B]",
          "[RED MASTHEAD PILL: BRAND NAME]",
          "[HEADLINE: side A vs side B + the deciding factor]"
        ]
      },
      "background": {
        "folder": "Background ",
        "summary": "Layout templates show photo slots and vignette zones on white, soft-grey and warm-cream post frames; drop story photos into the slots.",
        "canvas": "1080x1350",
        "templates": [
          "versus layout soft grey",
          "versus layout warm cream",
          "versus layout white"
        ]
      },
      "character": {
        "folder": "Character ",
        "summary": "Two opposing subjects (fighters, players, creators) facing or looking toward the seam. Original AI-generated editorial photos.",
        "present": true
      }
    },
    "captionBlueprint": {
      "formulas": [
        "[CAPTION: two sides, one stakes line]",
        "[LEFT PHOTO: side A] | [RIGHT PHOTO: side B]",
        "[RED MASTHEAD PILL: BRAND NAME]",
        "[HEADLINE: side A vs side B + the deciding factor]"
      ],
      "standardBlock": "opener + 7 single-dot spacer lines + #fyp #reels #trendingpost + niche/brand hashtags"
    },
    "goldExample": null,
    "examples": [
      {
        "exampleId": "news-split-screen-versus-photo-card--contact-sheet-batch-01",
        "file": "examples/news-split-screen-versus-photo-card/contact-sheet-batch-01.jpg",
        "originalFileName": "contact-sheet-batch-01.png",
        "categories": [
          "business",
          "lifestyle",
          "news"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "news-split-screen-versus-photo-card--tue-0600-boxing-versus",
        "file": "examples/news-split-screen-versus-photo-card/tue-0600-boxing-versus.jpg",
        "originalFileName": "tue-0600-boxing-versus.png",
        "categories": [
          "business",
          "lifestyle",
          "news"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "news-split-screen-versus-photo-card--tue-1000-nba-versus",
        "file": "examples/news-split-screen-versus-photo-card/tue-1000-nba-versus.jpg",
        "originalFileName": "tue-1000-nba-versus.png",
        "categories": [
          "business",
          "lifestyle",
          "news"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "news-split-screen-versus-photo-card--tue-1400-social-versus",
        "file": "examples/news-split-screen-versus-photo-card/tue-1400-social-versus.jpg",
        "originalFileName": "tue-1400-social-versus.png",
        "categories": [
          "business",
          "lifestyle",
          "news"
        ],
        "gold": false,
        "source": "verified-kit"
      }
    ],
    "builtIn": true,
    "source": "verified-kit"
  },
  {
    "templateId": "news-circular-inset-hero-photo-card",
    "formatName": "News Circular-Inset Hero Photo Card",
    "categories": [
      "business",
      "news",
      "sports"
    ],
    "keywords": [
      "circular inset",
      "headline",
      "hero",
      "inset",
      "masthead",
      "news",
      "photo"
    ],
    "niches": [
      "boxing",
      "business",
      "nba",
      "news",
      "sports",
      "tech"
    ],
    "drive": {
      "folderId": "1fdZkQ5qxv1u69rOZltDCPfNd2ejjsJC-",
      "folderName": "News Circular-Inset Hero Photo format kit",
      "link": "https://drive.google.com/drive/folders/1fdZkQ5qxv1u69rOZltDCPfNd2ejjsJC-"
    },
    "layers": {
      "words": {
        "folder": "Words",
        "summary": "Short teaser caption on white, a red masthead badge bottom-left and a bold white left-aligned headline over the bottom vignette.",
        "formulas": [
          "[CAPTION: teaser that points to the inset detail]",
          "[HERO PHOTO] + [1-2 WHITE-RING CIRCULAR INSETS on the right]",
          "[RED MASTHEAD BADGE: BRAND NAME]",
          "[HEADLINE: subject + claim + specific moment]"
        ]
      },
      "background": {
        "folder": "Background ",
        "summary": "Layout templates show photo slots and vignette zones on white, soft-grey and warm-cream post frames; drop story photos into the slots.",
        "canvas": "1080x1350",
        "templates": [
          "circular layout soft grey",
          "circular layout warm cream",
          "circular layout white"
        ]
      },
      "character": {
        "folder": "Character ",
        "summary": "Hero subject plus inset details (action, object, context, product). Original AI-generated editorial photos.",
        "present": true
      }
    },
    "captionBlueprint": {
      "formulas": [
        "[CAPTION: teaser that points to the inset detail]",
        "[HERO PHOTO] + [1-2 WHITE-RING CIRCULAR INSETS on the right]",
        "[RED MASTHEAD BADGE: BRAND NAME]",
        "[HEADLINE: subject + claim + specific moment]"
      ],
      "standardBlock": "opener + 7 single-dot spacer lines + #fyp #reels #trendingpost + niche/brand hashtags"
    },
    "goldExample": null,
    "examples": [
      {
        "exampleId": "news-circular-inset-hero-photo-card--contact-sheet-batch-01",
        "file": "examples/news-circular-inset-hero-photo-card/contact-sheet-batch-01.jpg",
        "originalFileName": "contact-sheet-batch-01.png",
        "categories": [
          "business",
          "news",
          "sports"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "news-circular-inset-hero-photo-card--wed-0600-boxing-circular",
        "file": "examples/news-circular-inset-hero-photo-card/wed-0600-boxing-circular.jpg",
        "originalFileName": "wed-0600-boxing-circular.png",
        "categories": [
          "business",
          "news",
          "sports"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "news-circular-inset-hero-photo-card--wed-1000-nba-circular",
        "file": "examples/news-circular-inset-hero-photo-card/wed-1000-nba-circular.jpg",
        "originalFileName": "wed-1000-nba-circular.png",
        "categories": [
          "business",
          "news",
          "sports"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "news-circular-inset-hero-photo-card--wed-1400-tech-circular",
        "file": "examples/news-circular-inset-hero-photo-card/wed-1400-tech-circular.jpg",
        "originalFileName": "wed-1400-tech-circular.png",
        "categories": [
          "business",
          "news",
          "sports"
        ],
        "gold": false,
        "source": "verified-kit"
      }
    ],
    "builtIn": true,
    "source": "verified-kit"
  },
  {
    "templateId": "news-breaking-exclusive-red-divider-card",
    "formatName": "News Breaking-Exclusive Red-Divider Card",
    "categories": [
      "business",
      "news",
      "sports"
    ],
    "keywords": [
      "breaking",
      "breaking news",
      "divider",
      "exclusive",
      "headline",
      "just in",
      "news",
      "red divider"
    ],
    "niches": [
      "business",
      "news",
      "sports",
      "tech",
      "true crime"
    ],
    "drive": {
      "folderId": "1TMMrO_TDKpfrEzj2ibA9dhu8DB1venLT",
      "folderName": "News Breaking-Exclusive Red-Divider format kit",
      "link": "https://drive.google.com/drive/folders/1TMMrO_TDKpfrEzj2ibA9dhu8DB1venLT"
    },
    "layers": {
      "words": {
        "folder": "Words",
        "summary": "Short 'JUST IN...' / 'BREAKING...' caption on white, a centered red horizontal divider flanking a bold white all-caps BREAKING or EXCLUSIVE label, a centered bold white headline and a crisp italic brand wordmark centered at the bottom.",
        "formulas": [
          "[CAPTION: JUST IN... / BREAKING... / exclusive teaser]",
          "[SCENE PHOTO] + [1-2 INSETS: white-framed squares top-left or circles right]",
          "—— [BREAKING | EXCLUSIVE] ——",
          "[CENTERED HEADLINE: who + news + context]",
          "[CENTERED ITALIC BRAND WORDMARK]"
        ]
      },
      "background": {
        "folder": "Background ",
        "summary": "Layout templates show photo slots and vignette zones on white, soft-grey and warm-cream post frames; drop story photos into the slots.",
        "canvas": "1080x1350",
        "templates": [
          "divider layout soft grey",
          "divider layout warm cream",
          "divider layout white"
        ]
      },
      "character": {
        "folder": "Character ",
        "summary": "Scene plus supporting inset subjects. Original AI-generated editorial photos. Distinct from the AI breaking-news divider kit (ai-breaking-news-divider-photo-card), which is not duplicated here.",
        "present": true
      }
    },
    "captionBlueprint": {
      "formulas": [
        "[CAPTION: JUST IN... / BREAKING... / exclusive teaser]",
        "[SCENE PHOTO] + [1-2 INSETS: white-framed squares top-left or circles right]",
        "—— [BREAKING | EXCLUSIVE] ——",
        "[CENTERED HEADLINE: who + news + context]",
        "[CENTERED ITALIC BRAND WORDMARK]"
      ],
      "standardBlock": "opener + 7 single-dot spacer lines + #fyp #reels #trendingpost + niche/brand hashtags"
    },
    "goldExample": null,
    "examples": [
      {
        "exampleId": "news-breaking-exclusive-red-divider-card--contact-sheet-batch-01",
        "file": "examples/news-breaking-exclusive-red-divider-card/contact-sheet-batch-01.jpg",
        "originalFileName": "contact-sheet-batch-01.png",
        "categories": [
          "business",
          "news",
          "sports"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "news-breaking-exclusive-red-divider-card--thu-0600-heist-breaking",
        "file": "examples/news-breaking-exclusive-red-divider-card/thu-0600-heist-breaking.jpg",
        "originalFileName": "thu-0600-heist-breaking.png",
        "categories": [
          "business",
          "news",
          "sports"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "news-breaking-exclusive-red-divider-card--thu-1000-boxing-breaking",
        "file": "examples/news-breaking-exclusive-red-divider-card/thu-1000-boxing-breaking.jpg",
        "originalFileName": "thu-1000-boxing-breaking.png",
        "categories": [
          "business",
          "news",
          "sports"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "news-breaking-exclusive-red-divider-card--thu-1400-tech-exclusive",
        "file": "examples/news-breaking-exclusive-red-divider-card/thu-1400-tech-exclusive.jpg",
        "originalFileName": "thu-1400-tech-exclusive.png",
        "categories": [
          "business",
          "news",
          "sports"
        ],
        "gold": false,
        "source": "verified-kit"
      }
    ],
    "builtIn": true,
    "source": "verified-kit"
  },
  {
    "templateId": "news-split-screen-commentary-reaction-card",
    "formatName": "News Split-Screen Commentary Reaction Card",
    "categories": [
      "ai",
      "business",
      "news"
    ],
    "keywords": [
      "commentary",
      "hook",
      "news",
      "reaction",
      "split screen",
      "subtitle",
      "talking head"
    ],
    "niches": [
      "ai",
      "business",
      "local news",
      "news",
      "tech"
    ],
    "drive": {
      "folderId": "17ATF2H0zS916-aHGpyOoZ6bsqlPPogfU",
      "folderName": "News Split-Screen Commentary Reaction format kit",
      "link": "https://drive.google.com/drive/folders/17ATF2H0zS916-aHGpyOoZ6bsqlPPogfU"
    },
    "layers": {
      "words": {
        "folder": "Words",
        "summary": "Punchy 2-paragraph commentary caption on white, plus a bold 2-line hook subtitle across the center seam: a clean white setup line and a huge high-contrast yellow accent keyword line.",
        "formulas": [
          "[CAPTION: contrarian observation + why it matters]",
          "[TOP: story visual] / [BOTTOM: host reaction]",
          "[WHITE SETUP LINE]",
          "[YELLOW KEYWORD LINE]"
        ]
      },
      "background": {
        "folder": "Background ",
        "summary": "White, soft-grey or warm-cream post frame with a horizontal 50/50 split: news/story visual on top, talking-head host reaction below.",
        "canvas": "1080x1350",
        "templates": [
          "commentary layout soft grey",
          "commentary layout warm cream",
          "commentary layout white"
        ]
      },
      "character": {
        "folder": "Character ",
        "summary": "Top story visual plus bottom talking-head host. Original AI-generated editorial photos.",
        "present": true
      }
    },
    "captionBlueprint": {
      "formulas": [
        "[CAPTION: contrarian observation + why it matters]",
        "[TOP: story visual] / [BOTTOM: host reaction]",
        "[WHITE SETUP LINE]",
        "[YELLOW KEYWORD LINE]"
      ],
      "standardBlock": "opener + 7 single-dot spacer lines + #fyp #reels #trendingpost + niche/brand hashtags"
    },
    "goldExample": null,
    "examples": [
      {
        "exampleId": "news-split-screen-commentary-reaction-card--contact-sheet-batch-01",
        "file": "examples/news-split-screen-commentary-reaction-card/contact-sheet-batch-01.jpg",
        "originalFileName": "contact-sheet-batch-01.png",
        "categories": [
          "ai",
          "business",
          "news"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "news-split-screen-commentary-reaction-card--fri-0600-social-commentary",
        "file": "examples/news-split-screen-commentary-reaction-card/fri-0600-social-commentary.jpg",
        "originalFileName": "fri-0600-social-commentary.png",
        "categories": [
          "ai",
          "business",
          "news"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "news-split-screen-commentary-reaction-card--fri-1000-tech-commentary",
        "file": "examples/news-split-screen-commentary-reaction-card/fri-1000-tech-commentary.jpg",
        "originalFileName": "fri-1000-tech-commentary.png",
        "categories": [
          "ai",
          "business",
          "news"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "news-split-screen-commentary-reaction-card--fri-1400-tsbr-commentary",
        "file": "examples/news-split-screen-commentary-reaction-card/fri-1400-tsbr-commentary.jpg",
        "originalFileName": "fri-1400-tsbr-commentary.png",
        "categories": [
          "ai",
          "business",
          "news"
        ],
        "gold": false,
        "source": "verified-kit"
      }
    ],
    "builtIn": true,
    "source": "verified-kit"
  },
  {
    "templateId": "startup-curated-directory-grid-card",
    "formatName": "Startup Curated Directory Grid Card",
    "categories": [
      "ai",
      "business",
      "seo",
      "startups"
    ],
    "keywords": [
      "builders",
      "curated",
      "directory",
      "follow",
      "founders",
      "grid",
      "listicle",
      "startup",
      "startups",
      "to follow"
    ],
    "niches": [
      "business",
      "creators",
      "founders",
      "saas",
      "startups",
      "tech"
    ],
    "drive": {
      "folderId": "1ZGWMLYEXziELYcHWbSl6KnVfmxHbTOPU",
      "folderName": "Startup Curated Directory Grid format kit",
      "link": "https://drive.google.com/drive/folders/1ZGWMLYEXziELYcHWbSl6KnVfmxHbTOPU"
    },
    "layers": {
      "words": {
        "folder": "Words",
        "summary": "Large white two-line title top-left with a neon-lime accent phrase, a huge neon-lime year top-right, numbered 01-16 badges with bold white names and muted role subtitles, and a footer with the brand and its domain.",
        "formulas": [
          "[N] [GROUP: builders / creators / founders] to follow",
          "in [NICHE / TOPIC]",
          "[YEAR]",
          "Tile [NN]: [FICTIONAL NAME] / [ROLE OR FOCUS]",
          "Footer: [BRAND] ... [OWN DOMAIN]"
        ]
      },
      "background": {
        "folder": "Background ",
        "summary": "Dark charcoal, deep navy or graphite card with title and year zones on top, a 4x4 portrait grid and a small brand footer.",
        "canvas": "1080x1350",
        "templates": [
          "charcoal directory grid",
          "deep navy directory grid",
          "graphite directory grid"
        ]
      },
      "character": {
        "folder": "Character ",
        "summary": "Fictional grayscale portrait tiles (generated) + neon-lime numbered badges; never the source's people",
        "present": true
      }
    },
    "captionBlueprint": {
      "formulas": [
        "[OPTIONAL OPENER: why this list matters now]",
        "1. [NAME] ([FOCUS]) [1-2 line reason to follow]",
        "... repeat through [N]. [NAME] ([FOCUS]) [reason]",
        "[PERSONAL LINE: why the author reads these people]",
        "Who am I missing?",
        "[3-6 niche hashtags]"
      ],
      "standardBlock": "opener + 7 single-dot spacer lines + #fyp #reels #trendingpost + niche/brand hashtags"
    },
    "goldExample": null,
    "examples": [
      {
        "exampleId": "startup-curated-directory-grid-card--contact-sheet-batch-01",
        "file": "examples/startup-curated-directory-grid-card/contact-sheet-batch-01.jpg",
        "originalFileName": "contact-sheet-batch-01.png",
        "categories": [
          "ai",
          "business",
          "seo",
          "startups"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "startup-curated-directory-grid-card--thu-0600-techlaunchers-directorygrid",
        "file": "examples/startup-curated-directory-grid-card/thu-0600-techlaunchers-directorygrid.jpg",
        "originalFileName": "thu-0600-techlaunchers-directorygrid.png",
        "categories": [
          "ai",
          "business",
          "seo",
          "startups"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "startup-curated-directory-grid-card--thu-1000-social-directorygrid",
        "file": "examples/startup-curated-directory-grid-card/thu-1000-social-directorygrid.jpg",
        "originalFileName": "thu-1000-social-directorygrid.png",
        "categories": [
          "ai",
          "business",
          "seo",
          "startups"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "startup-curated-directory-grid-card--thu-1400-quantum-directorygrid",
        "file": "examples/startup-curated-directory-grid-card/thu-1400-quantum-directorygrid.jpg",
        "originalFileName": "thu-1400-quantum-directorygrid.png",
        "categories": [
          "ai",
          "business",
          "seo",
          "startups"
        ],
        "gold": false,
        "source": "verified-kit"
      }
    ],
    "builtIn": true,
    "source": "verified-kit"
  },
  {
    "templateId": "startup-founder-milestone-timeline-card",
    "formatName": "Startup 3-Panel Founder Milestone Timeline Card",
    "categories": [
      "business",
      "quotes",
      "startups"
    ],
    "keywords": [
      "founder",
      "founder story",
      "milestone",
      "milestones",
      "startup",
      "startups",
      "story",
      "three panel",
      "timeline"
    ],
    "niches": [
      "business",
      "entrepreneurship",
      "founders",
      "startups"
    ],
    "drive": {
      "folderId": "1LXclXkA977fUuglBOwS0ED0-F8Z-CIK-",
      "folderName": "Startup 3-Panel Founder Milestone Timeline format kit",
      "link": "https://drive.google.com/drive/folders/1LXclXkA977fUuglBOwS0ED0-F8Z-CIK-"
    },
    "layers": {
      "words": {
        "folder": "Words",
        "summary": "Each panel carries a dark translucent ribbon with bold all-caps white milestone copy and a bright yellow age/year/metric punchline: humble start, rejection or setback, breakthrough.",
        "formulas": [
          "Panel 1: [HUMBLE START VERB PHRASE] AT [AGE]",
          "Panel 2: [N] [GATEKEEPERS] SAID NO / [SETBACK] AT [AGE]",
          "Panel 3: [BREAKTHROUGH METRIC] [VERB] AT/BY [AGE]",
          "Punchline (age / year / metric) in bright yellow; rest bold white caps"
        ]
      },
      "background": {
        "folder": "Background ",
        "summary": "White, warm-white or cool-grey strip frame stacking three wide horizontal story photos separated by crisp white borders.",
        "canvas": "1080x1350",
        "templates": [
          "cool grey 3panel strip",
          "warm white 3panel strip",
          "white border 3panel strip"
        ]
      },
      "character": {
        "folder": "Character ",
        "summary": "Fictional founder story photos, one consistent fictional founder per card across 3 chronological frames",
        "present": true
      }
    },
    "captionBlueprint": {
      "formulas": [
        "[SETUP: the moment the opportunity appeared, and the catch]",
        "[SETBACK: who said no, how many times]",
        "[TURNING POINT: the person or decision that kept it alive]",
        "[BREAKTHROUGH: the result, with a concrete metric]",
        "[LESSON: what the founder learned]",
        "Every founder remembers the first person who believed before the numbers did.",
        "[REFLECTIVE QUESTION: Who believed in you before there was any proof it would work?]",
        "[3-5 niche hashtags]"
      ],
      "standardBlock": "opener + 7 single-dot spacer lines + #fyp #reels #trendingpost + niche/brand hashtags"
    },
    "goldExample": null,
    "examples": [
      {
        "exampleId": "startup-founder-milestone-timeline-card--contact-sheet-batch-01",
        "file": "examples/startup-founder-milestone-timeline-card/contact-sheet-batch-01.jpg",
        "originalFileName": "contact-sheet-batch-01.png",
        "categories": [
          "business",
          "quotes",
          "startups"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "startup-founder-milestone-timeline-card--fri-0600-techlaunchers-timeline",
        "file": "examples/startup-founder-milestone-timeline-card/fri-0600-techlaunchers-timeline.jpg",
        "originalFileName": "fri-0600-techlaunchers-timeline.png",
        "categories": [
          "business",
          "quotes",
          "startups"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "startup-founder-milestone-timeline-card--fri-1000-tsbr-timeline",
        "file": "examples/startup-founder-milestone-timeline-card/fri-1000-tsbr-timeline.jpg",
        "originalFileName": "fri-1000-tsbr-timeline.png",
        "categories": [
          "business",
          "quotes",
          "startups"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "startup-founder-milestone-timeline-card--fri-1400-social-timeline",
        "file": "examples/startup-founder-milestone-timeline-card/fri-1400-social-timeline.jpg",
        "originalFileName": "fri-1400-social-timeline.png",
        "categories": [
          "business",
          "quotes",
          "startups"
        ],
        "gold": false,
        "source": "verified-kit"
      }
    ],
    "builtIn": true,
    "source": "verified-kit"
  },
  {
    "templateId": "startup-whiteboard-sketch-lead-magnet-card",
    "formatName": "Startup Whiteboard Marker Sketch Lead-Magnet Card",
    "categories": [
      "business",
      "lead-magnet",
      "startups"
    ],
    "keywords": [
      "freebie",
      "lead magnet",
      "marker",
      "playbook",
      "sketch",
      "startup",
      "startups",
      "whiteboard"
    ],
    "niches": [
      "business",
      "lead magnet",
      "marketing",
      "startups",
      "tech"
    ],
    "drive": {
      "folderId": "18QDeSK7kQMQTX7iAr5Ijz_332RYa9JT6",
      "folderName": "Startup Whiteboard Marker Sketch Lead-Magnet format kit",
      "link": "https://drive.google.com/drive/folders/18QDeSK7kQMQTX7iAr5Ijz_332RYa9JT6"
    },
    "layers": {
      "words": {
        "folder": "Words",
        "summary": "Hand-drawn black dry-erase marker display headline in two lines with a hand-sketched blue accent keyword; no comment pill or mock comment bar below the frame, the comment CTA stays in the caption text only.",
        "formulas": [
          "[LINE 1: THE PLAYBOOK / THE BUILDER / THE FOUNDER]",
          "[LINE 2: THAT FILLED / WHO SCALED / WHO CRACKED]",
          "[ACCENT: niche or platform keyword in blue marker]",
          "Caption CTA only (not on the image): Comment [KEYWORD] to get it for free"
        ]
      },
      "background": {
        "folder": "Background ",
        "summary": "Cool, warm or office wall behind a realistic aluminum-framed whiteboard with a marker tray; the framed whiteboard and tray fill the card, with nothing drawn below the frame.",
        "canvas": "1080x1350",
        "templates": [
          "cool wall whiteboard frame",
          "office wall whiteboard frame",
          "warm wall whiteboard frame"
        ]
      },
      "character": {
        "folder": "Character ",
        "summary": "Hand-drawn black marker sketch of a fictional founder/builder + red curved arrow and green growth graph overlay",
        "present": true
      }
    },
    "captionBlueprint": {
      "formulas": [
        "[HOOK: bold result or promise tied to the brand]",
        "([CURIOSITY TAG: Strategy revealed])",
        "[WHAT THE FREE RESOURCE IS: a detailed playbook about TOPIC]",
        "No \"[MYTH]\" nonsense.",
        "Here's exactly what's inside:",
        "-> [PLAYBOOK ITEM] x 5-7",
        "[PROOF / EXPERIENCE LINE]",
        "[RESULT LINE]",
        "Want the full playbook?",
        "[repeat CTA: Comment [KEYWORD] and we'll send it]"
      ],
      "standardBlock": "opener + 7 single-dot spacer lines + #fyp #reels #trendingpost + niche/brand hashtags"
    },
    "goldExample": null,
    "examples": [
      {
        "exampleId": "startup-whiteboard-sketch-lead-magnet-card--contact-sheet-batch-01",
        "file": "examples/startup-whiteboard-sketch-lead-magnet-card/contact-sheet-batch-01.jpg",
        "originalFileName": "contact-sheet-batch-01.png",
        "categories": [
          "business",
          "lead-magnet",
          "startups"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "startup-whiteboard-sketch-lead-magnet-card--sat-0600-social-whiteboard",
        "file": "examples/startup-whiteboard-sketch-lead-magnet-card/sat-0600-social-whiteboard.jpg",
        "originalFileName": "sat-0600-social-whiteboard.png",
        "categories": [
          "business",
          "lead-magnet",
          "startups"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "startup-whiteboard-sketch-lead-magnet-card--sat-1000-quantum-whiteboard",
        "file": "examples/startup-whiteboard-sketch-lead-magnet-card/sat-1000-quantum-whiteboard.jpg",
        "originalFileName": "sat-1000-quantum-whiteboard.png",
        "categories": [
          "business",
          "lead-magnet",
          "startups"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "startup-whiteboard-sketch-lead-magnet-card--sat-1400-techlaunchers-whiteboard",
        "file": "examples/startup-whiteboard-sketch-lead-magnet-card/sat-1400-techlaunchers-whiteboard.jpg",
        "originalFileName": "sat-1400-techlaunchers-whiteboard.png",
        "categories": [
          "business",
          "lead-magnet",
          "startups"
        ],
        "gold": false,
        "source": "verified-kit"
      }
    ],
    "builtIn": true,
    "source": "verified-kit"
  },
  {
    "templateId": "ai-agent-workflow-dashboard-card",
    "formatName": "AI Agent Workflow Dashboard Card",
    "categories": [
      "ai",
      "business",
      "lead-magnet"
    ],
    "keywords": [
      "agent",
      "agents",
      "ai",
      "automation",
      "dashboard",
      "kpi",
      "workflow"
    ],
    "niches": [
      "ai",
      "automation",
      "business",
      "saas",
      "tech"
    ],
    "drive": {
      "folderId": "147i4w6VwHCjCSc3FYybC9IKcPl-_syUr",
      "folderName": "AI Agent Workflow Dashboard format kit",
      "link": "https://drive.google.com/drive/folders/147i4w6VwHCjCSc3FYybC9IKcPl-_syUr"
    },
    "layers": {
      "words": {
        "folder": "Words",
        "summary": "Two-tone headline, top KPI bar, circular multi-platform hub on the left, 8 agent status cards on the right, outlier bars and approval queue at the bottom, and a bright CTA pill.",
        "formulas": [
          "[BRAND] Can Now Run / Your Entire [SYSTEM]",
          "[KPI LABEL] + [EXAMPLE NUMBER] x5",
          "[AGENT NAME] + [WHAT IT DOES] + [STATUS]",
          "Comment \"[KEYWORD]\" For Free Access"
        ]
      },
      "background": {
        "folder": "Background ",
        "summary": "Dark grid, deep navy or charcoal dashboard backdrop for the agent-workflow dashboard card.",
        "canvas": "1080x1350",
        "templates": [
          "charcoal dashboard",
          "dark grid dashboard",
          "deep navy dashboard"
        ]
      },
      "character": {
        "folder": "Character ",
        "summary": "No people; focal layer is the circular multi-platform hub.",
        "present": false
      }
    },
    "captionBlueprint": {
      "formulas": [
        "[BRAND] can now run your entire [SYSTEM]. Free access",
        "[N] AI agents that work as one [TEAM]. Each one finishes its job and hands the result to the next, from [FIRST STEP] to [LAST STEP].",
        "You add [INPUT]. The agents sort, score, write and check. Nothing is scheduled or published until you approve it.",
        "The [N] agents: (one line per agent)",
        "What your first week looks like: (day-by-day list)",
        "Inside the setup: (what's included)",
        "One honest limit: [LIMIT].",
        "Comment \"[KEYWORD]\" for free access."
      ],
      "standardBlock": "opener + 7 single-dot spacer lines + #fyp #reels #trendingpost + niche/brand hashtags"
    },
    "goldExample": null,
    "examples": [
      {
        "exampleId": "ai-agent-workflow-dashboard-card--contact-sheet-batch-01",
        "file": "examples/ai-agent-workflow-dashboard-card/contact-sheet-batch-01.jpg",
        "originalFileName": "contact-sheet-batch-01.png",
        "categories": [
          "ai",
          "business",
          "lead-magnet"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "ai-agent-workflow-dashboard-card--mon-0600-social-agentdashboard",
        "file": "examples/ai-agent-workflow-dashboard-card/mon-0600-social-agentdashboard.jpg",
        "originalFileName": "mon-0600-social-agentdashboard.png",
        "categories": [
          "ai",
          "business",
          "lead-magnet"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "ai-agent-workflow-dashboard-card--mon-1000-quantum-agentdashboard",
        "file": "examples/ai-agent-workflow-dashboard-card/mon-1000-quantum-agentdashboard.jpg",
        "originalFileName": "mon-1000-quantum-agentdashboard.png",
        "categories": [
          "ai",
          "business",
          "lead-magnet"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "ai-agent-workflow-dashboard-card--mon-1400-ghost-agentdashboard",
        "file": "examples/ai-agent-workflow-dashboard-card/mon-1400-ghost-agentdashboard.jpg",
        "originalFileName": "mon-1400-ghost-agentdashboard.png",
        "categories": [
          "ai",
          "business",
          "lead-magnet"
        ],
        "gold": false,
        "source": "verified-kit"
      }
    ],
    "builtIn": true,
    "source": "verified-kit"
  },
  {
    "templateId": "ai-tabbed-binder-guide-card",
    "formatName": "AI Tabbed Binder Guide Card",
    "categories": [
      "ai",
      "geo",
      "lead-magnet",
      "seo"
    ],
    "keywords": [
      "ai",
      "binder",
      "chapters",
      "guide",
      "lead magnet",
      "tabs"
    ],
    "niches": [
      "ai",
      "geo",
      "lead magnet",
      "seo",
      "tech"
    ],
    "drive": {
      "folderId": "1BRjdxG8XCJssMcv4eAIk53OmVuWDqfPP",
      "folderName": "AI Tabbed Binder Guide format kit",
      "link": "https://drive.google.com/drive/folders/1BRjdxG8XCJssMcv4eAIk53OmVuWDqfPP"
    },
    "layers": {
      "words": {
        "folder": "Words",
        "summary": "2-tone white/orange title, 10 color-coded chapter cards in a 2x5 grid, colored index tabs along the right edge, retro icons top-right and an orange comment-for-free-access CTA bar.",
        "formulas": [
          "The [TOPIC] Guide [YEAR]: / [BRAND] for [TOPIC]",
          "[N] chapters, [N] prompts, [N] templates, [N] checklists",
          "[ROMAN] [CHAPTER] + 4 items",
          "COMMENT [KEYWORD] FOR FREE ACCESS"
        ]
      },
      "background": {
        "folder": "Background ",
        "summary": "Cream paper, soft grey or pale blue backdrop behind the dark spiral-ring binder notebook card.",
        "canvas": "1080x1350",
        "templates": [
          "cream paper binder",
          "pale blue binder",
          "soft grey binder"
        ]
      },
      "character": {
        "folder": "Character ",
        "summary": "No people; the focal layer is the format's signature graphic element.",
        "present": false
      }
    },
    "captionBlueprint": {
      "formulas": [
        "I put together an end-to-end [TOPIC] guide for [AUDIENCE] using AI.",
        "[N] chapters. [N] prompts. [N] templates. [N] checklists. 1 four-week plan.",
        "In the guide: (arrow list of chapters)",
        "Each chapter gives clear steps, copy-paste prompts and checklists your team can use today.",
        "AI handles the research and drafts. You and your team make the decisions.",
        "One guide. Free.",
        "Comment \"[KEYWORD]\" for free access."
      ],
      "standardBlock": "opener + 7 single-dot spacer lines + #fyp #reels #trendingpost + niche/brand hashtags"
    },
    "goldExample": null,
    "examples": [
      {
        "exampleId": "ai-tabbed-binder-guide-card--contact-sheet-batch-01",
        "file": "examples/ai-tabbed-binder-guide-card/contact-sheet-batch-01.jpg",
        "originalFileName": "contact-sheet-batch-01.png",
        "categories": [
          "ai",
          "geo",
          "lead-magnet",
          "seo"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "ai-tabbed-binder-guide-card--tue-0600-quantum-binder",
        "file": "examples/ai-tabbed-binder-guide-card/tue-0600-quantum-binder.jpg",
        "originalFileName": "tue-0600-quantum-binder.png",
        "categories": [
          "ai",
          "geo",
          "lead-magnet",
          "seo"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "ai-tabbed-binder-guide-card--tue-1000-social-binder",
        "file": "examples/ai-tabbed-binder-guide-card/tue-1000-social-binder.jpg",
        "originalFileName": "tue-1000-social-binder.png",
        "categories": [
          "ai",
          "geo",
          "lead-magnet",
          "seo"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "ai-tabbed-binder-guide-card--tue-1400-ghost-binder",
        "file": "examples/ai-tabbed-binder-guide-card/tue-1400-ghost-binder.jpg",
        "originalFileName": "tue-1400-ghost-binder.png",
        "categories": [
          "ai",
          "geo",
          "lead-magnet",
          "seo"
        ],
        "gold": false,
        "source": "verified-kit"
      }
    ],
    "builtIn": true,
    "source": "verified-kit"
  },
  {
    "templateId": "ai-minimal-vector-lead-magnet-card",
    "formatName": "AI Minimal Vector Lead-Magnet Card",
    "categories": [
      "ai",
      "business",
      "lead-magnet"
    ],
    "keywords": [
      "ai",
      "illustration",
      "lead magnet",
      "minimal",
      "minimalist",
      "vector"
    ],
    "niches": [
      "ai",
      "business",
      "lead magnet",
      "local business",
      "tech"
    ],
    "drive": {
      "folderId": "1FhAZJL4K3XjxpoiI09TKKSXGsMV6Qctb",
      "folderName": "AI Minimal Vector Lead-Magnet format kit",
      "link": "https://drive.google.com/drive/folders/1FhAZJL4K3XjxpoiI09TKKSXGsMV6Qctb"
    },
    "layers": {
      "words": {
        "folder": "Words",
        "summary": "Bright pill badge top-left, huge bold dark display headline, high-contrast CTA button and a link footer.",
        "formulas": [
          "[FREE BADGE]",
          "[NUMBER] AI [TOPIC] / [PROMPTS/SCRIPTS] for / [AUDIENCE]",
          "[CTA BUTTON]",
          "[BRAND MARK]",
          "[FOOTER TITLE] / [DOMAIN]"
        ]
      },
      "background": {
        "folder": "Background ",
        "summary": "Warm cream, soft white or pale mint grid backdrop for the minimalist lead-magnet ad card.",
        "canvas": "1080x1350",
        "templates": [
          "pale mint grid",
          "soft white grid",
          "warm cream grid"
        ]
      },
      "character": {
        "folder": "Character ",
        "summary": "No people; focal layer is the 2-color line-art vector illustration (robot arm + object).",
        "present": false
      }
    },
    "captionBlueprint": {
      "formulas": [
        "Transform your work with AI.",
        "Get [N]+ free customizable [RESOURCE] for [USE CASES].",
        "[BRAND] put together [WHAT IT INCLUDES] for [AUDIENCE].",
        "Download it free: [LINK]"
      ],
      "standardBlock": "opener + 7 single-dot spacer lines + #fyp #reels #trendingpost + niche/brand hashtags"
    },
    "goldExample": null,
    "examples": [
      {
        "exampleId": "ai-minimal-vector-lead-magnet-card--contact-sheet-batch-01",
        "file": "examples/ai-minimal-vector-lead-magnet-card/contact-sheet-batch-01.jpg",
        "originalFileName": "contact-sheet-batch-01.png",
        "categories": [
          "ai",
          "business",
          "lead-magnet"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "ai-minimal-vector-lead-magnet-card--wed-0600-quantum-minimalvector",
        "file": "examples/ai-minimal-vector-lead-magnet-card/wed-0600-quantum-minimalvector.jpg",
        "originalFileName": "wed-0600-quantum-minimalvector.png",
        "categories": [
          "ai",
          "business",
          "lead-magnet"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "ai-minimal-vector-lead-magnet-card--wed-1000-cellstop-minimalvector",
        "file": "examples/ai-minimal-vector-lead-magnet-card/wed-1000-cellstop-minimalvector.jpg",
        "originalFileName": "wed-1000-cellstop-minimalvector.png",
        "categories": [
          "ai",
          "business",
          "lead-magnet"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "ai-minimal-vector-lead-magnet-card--wed-1400-memory-minimalvector",
        "file": "examples/ai-minimal-vector-lead-magnet-card/wed-1400-memory-minimalvector.jpg",
        "originalFileName": "wed-1400-memory-minimalvector.png",
        "categories": [
          "ai",
          "business",
          "lead-magnet"
        ],
        "gold": false,
        "source": "verified-kit"
      }
    ],
    "builtIn": true,
    "source": "verified-kit"
  },
  {
    "templateId": "ai-department-role-matrix-card",
    "formatName": "AI Department Role-Matrix Card",
    "categories": [
      "aeo",
      "ai",
      "geo",
      "lead-magnet",
      "seo"
    ],
    "keywords": [
      "agents",
      "ai",
      "department",
      "lead magnet",
      "matrix",
      "roles"
    ],
    "niches": [
      "aeo",
      "ai",
      "business",
      "geo",
      "seo"
    ],
    "drive": {
      "folderId": "16v7o-SnnU_rauwkUdJHV64yStuPkZwxu",
      "folderName": "AI Department Role-Matrix format kit",
      "link": "https://drive.google.com/drive/folders/16v7o-SnnU_rauwkUdJHV64yStuPkZwxu"
    },
    "layers": {
      "words": {
        "folder": "Words",
        "summary": "Huge 2-tone headline, file-chip row, 7-row department x 5-role-icon x useful-output grid table and a bright bottom comment-for-the-pack CTA bar.",
        "formulas": [
          "[N] AI Agents / for [AUDIENCE].",
          "[N] departments. [N] role prompts.",
          "[DEPARTMENT] | [5 ROLES] | [USEFUL OUTPUT]",
          "Comment \"[KEYWORD]\" for the pack."
        ]
      },
      "background": {
        "folder": "Background ",
        "summary": "Dark grid, deep navy or charcoal command-center backdrop for the department role-matrix infographic.",
        "canvas": "1080x1350",
        "templates": [
          "charcoal command",
          "dark grid command",
          "deep navy command"
        ]
      },
      "character": {
        "folder": "Character ",
        "summary": "No people; focal layer is the flat bot war-room illustration.",
        "present": false
      }
    },
    "captionBlueprint": {
      "formulas": [
        "[N] AI role prompts for your [TEAM]",
        "Cover [AREA 1], [AREA 2] and [AREA 3] in 7 focused departments",
        "(numbered department list with 2-line description)",
        "The handoff matters more than the number of roles in the library.",
        "Comment \"[KEYWORD]\" for the pack."
      ],
      "standardBlock": "opener + 7 single-dot spacer lines + #fyp #reels #trendingpost + niche/brand hashtags"
    },
    "goldExample": null,
    "examples": [
      {
        "exampleId": "ai-department-role-matrix-card--contact-sheet-batch-01",
        "file": "examples/ai-department-role-matrix-card/contact-sheet-batch-01.jpg",
        "originalFileName": "contact-sheet-batch-01.png",
        "categories": [
          "aeo",
          "ai",
          "geo",
          "lead-magnet",
          "seo"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "ai-department-role-matrix-card--thu-0600-social-rolematrix",
        "file": "examples/ai-department-role-matrix-card/thu-0600-social-rolematrix.jpg",
        "originalFileName": "thu-0600-social-rolematrix.png",
        "categories": [
          "aeo",
          "ai",
          "geo",
          "lead-magnet",
          "seo"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "ai-department-role-matrix-card--thu-1000-quantum-rolematrix",
        "file": "examples/ai-department-role-matrix-card/thu-1000-quantum-rolematrix.jpg",
        "originalFileName": "thu-1000-quantum-rolematrix.png",
        "categories": [
          "aeo",
          "ai",
          "geo",
          "lead-magnet",
          "seo"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "ai-department-role-matrix-card--thu-1400-tsbr-rolematrix",
        "file": "examples/ai-department-role-matrix-card/thu-1400-tsbr-rolematrix.jpg",
        "originalFileName": "thu-1400-tsbr-rolematrix.png",
        "categories": [
          "aeo",
          "ai",
          "geo",
          "lead-magnet",
          "seo"
        ],
        "gold": false,
        "source": "verified-kit"
      }
    ],
    "builtIn": true,
    "source": "verified-kit"
  },
  {
    "templateId": "ai-pdf-viewer-course-syllabus-card",
    "formatName": "AI PDF-Viewer Course Syllabus Card",
    "categories": [
      "ai",
      "business",
      "lead-magnet"
    ],
    "keywords": [
      "ai",
      "course",
      "lead magnet",
      "modules",
      "pdf",
      "syllabus"
    ],
    "niches": [
      "ai",
      "business",
      "courses",
      "lead magnet",
      "tech"
    ],
    "drive": {
      "folderId": "1JqODN4SxaGFavoqZglmFzK-xVWppGnr8",
      "folderName": "AI PDF-Viewer Course Syllabus format kit",
      "link": "https://drive.google.com/drive/folders/1JqODN4SxaGFavoqZglmFzK-xVWppGnr8"
    },
    "layers": {
      "words": {
        "folder": "Words",
        "summary": "Clean light-cream yellow-accented 6-module folder-tree course syllabus (01-06 cards with folder rows) and a bold yellow comment-for-free-access bottom bar.",
        "formulas": [
          "[BRAND] COURSE / FOR [TOPIC]",
          "[N] Modules · Complete [TOPIC] Funnel",
          "[NN] [MODULE] + folder rows",
          "Comment \"[KEYWORD]\" For Free Access"
        ]
      },
      "background": {
        "folder": "Background ",
        "summary": "Dark, slate or black PDF-viewer frame with a thumbnail sidebar on the left.",
        "canvas": "1080x1350",
        "templates": [
          "black pdf viewer frame",
          "dark pdf viewer frame",
          "slate pdf viewer frame"
        ]
      },
      "character": {
        "folder": "Character ",
        "summary": "No people; the focal layer is the format's signature graphic element.",
        "present": false
      }
    },
    "captionBlueprint": {
      "formulas": [
        "I built an entire AI course to help [AUDIENCE] [OUTCOME].",
        "Free access",
        "[N] modules covering the entire [TOPIC] funnel.",
        "(module list)",
        "You'll get ready-to-use AI prompts, templates and a complete worked example.",
        "Built for [AUDIENCE].",
        "Comment \"[KEYWORD]\" for free access."
      ],
      "standardBlock": "opener + 7 single-dot spacer lines + #fyp #reels #trendingpost + niche/brand hashtags"
    },
    "goldExample": null,
    "examples": [
      {
        "exampleId": "ai-pdf-viewer-course-syllabus-card--contact-sheet-batch-01",
        "file": "examples/ai-pdf-viewer-course-syllabus-card/contact-sheet-batch-01.jpg",
        "originalFileName": "contact-sheet-batch-01.png",
        "categories": [
          "ai",
          "business",
          "lead-magnet"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "ai-pdf-viewer-course-syllabus-card--fri-0600-quantum-pdfsyllabus",
        "file": "examples/ai-pdf-viewer-course-syllabus-card/fri-0600-quantum-pdfsyllabus.jpg",
        "originalFileName": "fri-0600-quantum-pdfsyllabus.png",
        "categories": [
          "ai",
          "business",
          "lead-magnet"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "ai-pdf-viewer-course-syllabus-card--fri-1000-social-pdfsyllabus",
        "file": "examples/ai-pdf-viewer-course-syllabus-card/fri-1000-social-pdfsyllabus.jpg",
        "originalFileName": "fri-1000-social-pdfsyllabus.png",
        "categories": [
          "ai",
          "business",
          "lead-magnet"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "ai-pdf-viewer-course-syllabus-card--fri-1400-ghost-pdfsyllabus",
        "file": "examples/ai-pdf-viewer-course-syllabus-card/fri-1400-ghost-pdfsyllabus.jpg",
        "originalFileName": "fri-1400-ghost-pdfsyllabus.png",
        "categories": [
          "ai",
          "business",
          "lead-magnet"
        ],
        "gold": false,
        "source": "verified-kit"
      }
    ],
    "builtIn": true,
    "source": "verified-kit"
  },
  {
    "templateId": "ai-multi-track-agent-roadmap-card",
    "formatName": "AI Multi-Track Agent Roadmap Card",
    "categories": [
      "ai",
      "business",
      "lead-magnet"
    ],
    "keywords": [
      "agent",
      "agents",
      "ai",
      "milestones",
      "roadmap",
      "tracks"
    ],
    "niches": [
      "ai",
      "automation",
      "business",
      "saas",
      "tech"
    ],
    "drive": {
      "folderId": "13FzmaCc4JJNSngwsvV49HkZA7KUsLrvB",
      "folderName": "AI Multi-Track Agent Roadmap format kit",
      "link": "https://drive.google.com/drive/folders/13FzmaCc4JJNSngwsvV49HkZA7KUsLrvB"
    },
    "layers": {
      "words": {
        "folder": "Words",
        "summary": "Color-coded department track labels on the left with milestone labels on the glowing nodes across each track.",
        "formulas": [
          "The Complete / [BRAND] [TEAM]",
          "[N] AI agents · [N] departments · [PROMISE]",
          "[DEPARTMENT] + [N] agents | node 1..8 labels"
        ]
      },
      "background": {
        "folder": "Background ",
        "summary": "Dark, deep navy or charcoal backdrop for the subway-map multi-track roadmap.",
        "canvas": "1080x1350",
        "templates": [
          "charcoal roadmap",
          "dark roadmap",
          "deep navy roadmap"
        ]
      },
      "character": {
        "folder": "Character ",
        "summary": "No people; the focal layer is the format's signature graphic element.",
        "present": false
      }
    },
    "captionBlueprint": {
      "formulas": [
        "I built a complete AI team to [GOAL].",
        "For [AUDIENCE] going from [START] to [RESULT].",
        "[N] AI agents, organized into the [N] departments every [BUSINESS] needs.",
        "Here's what's inside: (arrow list)",
        "Choose the department you need this week and run its 8 agents in sequence.",
        "Each agent gives you a finished piece of work: [EXAMPLES]."
      ],
      "standardBlock": "opener + 7 single-dot spacer lines + #fyp #reels #trendingpost + niche/brand hashtags"
    },
    "goldExample": null,
    "examples": [
      {
        "exampleId": "ai-multi-track-agent-roadmap-card--contact-sheet-batch-01",
        "file": "examples/ai-multi-track-agent-roadmap-card/contact-sheet-batch-01.jpg",
        "originalFileName": "contact-sheet-batch-01.png",
        "categories": [
          "ai",
          "business",
          "lead-magnet"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "ai-multi-track-agent-roadmap-card--sat-0600-ghost-roadmap",
        "file": "examples/ai-multi-track-agent-roadmap-card/sat-0600-ghost-roadmap.jpg",
        "originalFileName": "sat-0600-ghost-roadmap.png",
        "categories": [
          "ai",
          "business",
          "lead-magnet"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "ai-multi-track-agent-roadmap-card--sat-1000-social-roadmap",
        "file": "examples/ai-multi-track-agent-roadmap-card/sat-1000-social-roadmap.jpg",
        "originalFileName": "sat-1000-social-roadmap.png",
        "categories": [
          "ai",
          "business",
          "lead-magnet"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "ai-multi-track-agent-roadmap-card--sat-1400-quantum-roadmap",
        "file": "examples/ai-multi-track-agent-roadmap-card/sat-1400-quantum-roadmap.jpg",
        "originalFileName": "sat-1400-quantum-roadmap.png",
        "categories": [
          "ai",
          "business",
          "lead-magnet"
        ],
        "gold": false,
        "source": "verified-kit"
      }
    ],
    "builtIn": true,
    "source": "verified-kit"
  },
  {
    "templateId": "ai-trending-news-photo-card",
    "formatName": "AI Trending News Photo Card",
    "categories": [
      "ai",
      "news"
    ],
    "keywords": [
      "ai",
      "ai news",
      "headline",
      "news",
      "trending"
    ],
    "niches": [
      "ai",
      "news",
      "tech"
    ],
    "drive": {
      "folderId": "1mihFRsqI_ee3ReVQa55LjPopoRfbqcV4",
      "folderName": "AI Trending News Photo format kit",
      "link": "https://drive.google.com/drive/folders/1mihFRsqI_ee3ReVQa55LjPopoRfbqcV4"
    },
    "layers": {
      "words": {
        "folder": "Words",
        "summary": "Red 'TRENDING' pill badge centered above a bold condensed all-caps white headline, with a subtle brand wordmark top-left.",
        "formulas": [
          "TRENDING",
          "[SUBJECT] ARE [SURPRISING ACTION] / [CONTEXT] / [OUTCOME]",
          "[BRAND WORDMARK]"
        ]
      },
      "background": {
        "folder": "Background ",
        "summary": "Dramatic full-bleed editorial scene photos with a dark bottom gradient vignette.",
        "canvas": "1080x1350",
        "templates": [
          "trending photo",
          "trending photo 2",
          "trending photo 3"
        ]
      },
      "character": {
        "folder": "Character ",
        "summary": "Focal subjects are the people inside the original generated scene photos.",
        "present": true
      }
    },
    "captionBlueprint": {
      "formulas": [
        "TRENDING: [NEWS SUMMARY].",
        "[CONTEXT PARAGRAPH].",
        "[DETAIL]... See more"
      ],
      "standardBlock": "opener + 7 single-dot spacer lines + #fyp #reels #trendingpost + niche/brand hashtags"
    },
    "goldExample": null,
    "examples": [
      {
        "exampleId": "ai-trending-news-photo-card--contact-sheet-batch-01",
        "file": "examples/ai-trending-news-photo-card/contact-sheet-batch-01.jpg",
        "originalFileName": "contact-sheet-batch-01.png",
        "categories": [
          "ai",
          "news"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "ai-trending-news-photo-card--sun-0600-tech-trending",
        "file": "examples/ai-trending-news-photo-card/sun-0600-tech-trending.jpg",
        "originalFileName": "sun-0600-tech-trending.png",
        "categories": [
          "ai",
          "news"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "ai-trending-news-photo-card--sun-1000-tech-trending",
        "file": "examples/ai-trending-news-photo-card/sun-1000-tech-trending.jpg",
        "originalFileName": "sun-1000-tech-trending.png",
        "categories": [
          "ai",
          "news"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "ai-trending-news-photo-card--sun-1400-tsbr-trending",
        "file": "examples/ai-trending-news-photo-card/sun-1400-tsbr-trending.jpg",
        "originalFileName": "sun-1400-tsbr-trending.png",
        "categories": [
          "ai",
          "news"
        ],
        "gold": false,
        "source": "verified-kit"
      }
    ],
    "builtIn": true,
    "source": "verified-kit"
  },
  {
    "templateId": "ai-founder-quote-tweet-reaction-card",
    "formatName": "AI Founder Quote-Tweet Reaction Card",
    "categories": [
      "ai",
      "business",
      "quotes"
    ],
    "keywords": [
      "ai",
      "founder",
      "founder story",
      "quote tweet",
      "reaction",
      "tweet"
    ],
    "niches": [
      "ai",
      "business",
      "founders",
      "startups",
      "tech"
    ],
    "drive": {
      "folderId": "1jWpeoeSi3psp_AuoqC9U5byZvjPSXNbw",
      "folderName": "AI Founder Quote-Tweet Reaction format kit",
      "link": "https://drive.google.com/drive/folders/1jWpeoeSi3psp_AuoqC9U5byZvjPSXNbw"
    },
    "layers": {
      "words": {
        "folder": "Words",
        "summary": "Punchy founder-story caption above a dark quote-tweet mockup with avatar, handle, verified badge, nested parent tweet and engagement footer.",
        "formulas": [
          "Can confirm. [FOUNDER STORY OPENER].",
          "[EARLY DAYS PARAGRAPH]",
          "[TURNING POINT]",
          "Couldn't have [RESULT] without [LESSON].",
          "[REACTION] / [OPINION] / Then leveled up."
        ]
      },
      "background": {
        "folder": "Background ",
        "summary": "Light, white or warm caption area above a dark quote-tweet card zone.",
        "canvas": "1080x1350",
        "templates": [
          "light caption dark tweet",
          "warm caption dark tweet",
          "white caption dark tweet"
        ]
      },
      "character": {
        "folder": "Character ",
        "summary": "No photos of people; focal layer is the avatar set (initial circles) for the poster and quoted accounts.",
        "present": false
      }
    },
    "captionBlueprint": {
      "formulas": [
        "Can confirm. [FOUNDER STORY].",
        "[CONTEXT].",
        "[TURNING POINT].",
        "[LESSON]."
      ],
      "standardBlock": "opener + 7 single-dot spacer lines + #fyp #reels #trendingpost + niche/brand hashtags"
    },
    "goldExample": null,
    "examples": [
      {
        "exampleId": "ai-founder-quote-tweet-reaction-card--contact-sheet-batch-01",
        "file": "examples/ai-founder-quote-tweet-reaction-card/contact-sheet-batch-01.jpg",
        "originalFileName": "contact-sheet-batch-01.png",
        "categories": [
          "ai",
          "business",
          "quotes"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "ai-founder-quote-tweet-reaction-card--mon-0600-tsbr-quotetweet",
        "file": "examples/ai-founder-quote-tweet-reaction-card/mon-0600-tsbr-quotetweet.jpg",
        "originalFileName": "mon-0600-tsbr-quotetweet.png",
        "categories": [
          "ai",
          "business",
          "quotes"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "ai-founder-quote-tweet-reaction-card--mon-1000-social-quotetweet",
        "file": "examples/ai-founder-quote-tweet-reaction-card/mon-1000-social-quotetweet.jpg",
        "originalFileName": "mon-1000-social-quotetweet.png",
        "categories": [
          "ai",
          "business",
          "quotes"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "ai-founder-quote-tweet-reaction-card--mon-1400-ghost-quotetweet",
        "file": "examples/ai-founder-quote-tweet-reaction-card/mon-1400-ghost-quotetweet.jpg",
        "originalFileName": "mon-1400-ghost-quotetweet.png",
        "categories": [
          "ai",
          "business",
          "quotes"
        ],
        "gold": false,
        "source": "verified-kit"
      }
    ],
    "builtIn": true,
    "source": "verified-kit"
  },
  {
    "templateId": "ai-breaking-news-divider-photo-card",
    "formatName": "AI Breaking-News Divider Photo Card",
    "categories": [
      "ai",
      "business",
      "news"
    ],
    "keywords": [
      "ai",
      "ai news",
      "breaking",
      "breaking news",
      "divider",
      "headline",
      "news"
    ],
    "niches": [
      "ai",
      "business",
      "news",
      "tech"
    ],
    "drive": {
      "folderId": "1ZVm7zW42KndxEOQqbEzZOIKMkT0to4JT",
      "folderName": "AI Breaking-News Divider Photo format kit",
      "link": "https://drive.google.com/drive/folders/1ZVm7zW42KndxEOQqbEzZOIKMkT0to4JT"
    },
    "layers": {
      "words": {
        "folder": "Words",
        "summary": "Crisp white horizontal divider line with centered brand/creator name and a bold all-caps white sans-serif breaking-news headline below.",
        "formulas": [
          "——— [BRAND NAME] ———",
          "[SUBJECT] [ACTION] / [DETAIL] / [OUTCOME]."
        ]
      },
      "background": {
        "folder": "Background ",
        "summary": "Full-bleed subject scene photos with a deep black bottom vignette.",
        "canvas": "1080x1350",
        "templates": [
          "breaking news photo",
          "breaking news photo 2",
          "breaking news photo 3"
        ]
      },
      "character": {
        "folder": "Character ",
        "summary": "Focal subjects are the people/objects inside the original generated scene photos; circular product/tech inset cutouts included.",
        "present": true
      }
    },
    "captionBlueprint": {
      "formulas": [
        "[BREAKING NEWS SUMMARY].",
        "[CONTEXT PARAGRAPH].",
        "[DETAIL]... See more"
      ],
      "standardBlock": "opener + 7 single-dot spacer lines + #fyp #reels #trendingpost + niche/brand hashtags"
    },
    "goldExample": null,
    "examples": [
      {
        "exampleId": "ai-breaking-news-divider-photo-card--contact-sheet-batch-01",
        "file": "examples/ai-breaking-news-divider-photo-card/contact-sheet-batch-01.jpg",
        "originalFileName": "contact-sheet-batch-01.png",
        "categories": [
          "ai",
          "business",
          "news"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "ai-breaking-news-divider-photo-card--tue-0600-tech-breakingnews",
        "file": "examples/ai-breaking-news-divider-photo-card/tue-0600-tech-breakingnews.jpg",
        "originalFileName": "tue-0600-tech-breakingnews.png",
        "categories": [
          "ai",
          "business",
          "news"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "ai-breaking-news-divider-photo-card--tue-1000-quantum-breakingnews",
        "file": "examples/ai-breaking-news-divider-photo-card/tue-1000-quantum-breakingnews.jpg",
        "originalFileName": "tue-1000-quantum-breakingnews.png",
        "categories": [
          "ai",
          "business",
          "news"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "ai-breaking-news-divider-photo-card--tue-1400-ghost-breakingnews",
        "file": "examples/ai-breaking-news-divider-photo-card/tue-1400-ghost-breakingnews.jpg",
        "originalFileName": "tue-1400-ghost-breakingnews.png",
        "categories": [
          "ai",
          "business",
          "news"
        ],
        "gold": false,
        "source": "verified-kit"
      }
    ],
    "builtIn": true,
    "source": "verified-kit"
  },
  {
    "templateId": "ai-neon-highlight-builder-promo-card",
    "formatName": "AI Neon-Highlight Builder Promo Card",
    "categories": [
      "ai",
      "business",
      "lead-magnet"
    ],
    "keywords": [
      "ai",
      "builder",
      "highlight",
      "neon",
      "program",
      "promo"
    ],
    "niches": [
      "ai",
      "business",
      "lead magnet",
      "tech"
    ],
    "drive": {
      "folderId": "18nGQcudipvC3G8KAiywrJJga4ZLgEovl",
      "folderName": "AI Neon-Highlight Builder Promo format kit",
      "link": "https://drive.google.com/drive/folders/18nGQcudipvC3G8KAiywrJJga4ZLgEovl"
    },
    "layers": {
      "words": {
        "folder": "Words",
        "summary": "Bright neon-lime pill logo top-left, crisp white tech headline with a neon-lime highlight bar behind the hero phrase and 3 punchy bullet lines bottom-left.",
        "formulas": [
          "[LOGO PILL] [PROGRAM NAME]",
          "[LINE 1] / [LINE 2] / [HIGHLIGHTED HERO PHRASE]",
          "[BENEFIT 1]. / [BENEFIT 2]. / [BENEFIT 3]."
        ]
      },
      "background": {
        "folder": "Background ",
        "summary": "Moody architectural photo or gradient backdrops.",
        "canvas": "1080x1350",
        "templates": [
          "neon promo photo",
          "neon promo photo 2",
          "neon promo photo 3"
        ]
      },
      "character": {
        "folder": "Character ",
        "summary": "Focal subjects are the people inside the original generated scene photos.",
        "present": true
      }
    },
    "captionBlueprint": {
      "formulas": [
        "[OFFER] for [AUDIENCE]: [BENEFIT LIST]. Join the [BRAND] [PROGRAM]."
      ],
      "standardBlock": "opener + 7 single-dot spacer lines + #fyp #reels #trendingpost + niche/brand hashtags"
    },
    "goldExample": null,
    "examples": [
      {
        "exampleId": "ai-neon-highlight-builder-promo-card--contact-sheet-batch-01",
        "file": "examples/ai-neon-highlight-builder-promo-card/contact-sheet-batch-01.jpg",
        "originalFileName": "contact-sheet-batch-01.png",
        "categories": [
          "ai",
          "business",
          "lead-magnet"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "ai-neon-highlight-builder-promo-card--wed-0600-quantum-neonpromo",
        "file": "examples/ai-neon-highlight-builder-promo-card/wed-0600-quantum-neonpromo.jpg",
        "originalFileName": "wed-0600-quantum-neonpromo.png",
        "categories": [
          "ai",
          "business",
          "lead-magnet"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "ai-neon-highlight-builder-promo-card--wed-1000-social-neonpromo",
        "file": "examples/ai-neon-highlight-builder-promo-card/wed-1000-social-neonpromo.jpg",
        "originalFileName": "wed-1000-social-neonpromo.png",
        "categories": [
          "ai",
          "business",
          "lead-magnet"
        ],
        "gold": false,
        "source": "verified-kit"
      },
      {
        "exampleId": "ai-neon-highlight-builder-promo-card--wed-1400-ghost-neonpromo",
        "file": "examples/ai-neon-highlight-builder-promo-card/wed-1400-ghost-neonpromo.jpg",
        "originalFileName": "wed-1400-ghost-neonpromo.png",
        "categories": [
          "ai",
          "business",
          "lead-magnet"
        ],
        "gold": false,
        "source": "verified-kit"
      }
    ],
    "builtIn": true,
    "source": "verified-kit"
  }
]);

function repoRoot() { return path.resolve(__dirname, '../../../../../'); }
function registryPath() {
  const env = process.env.SI_VIRAL_TEMPLATE_REGISTRY;
  if (env && String(env).trim()) return path.resolve(String(env).trim());
  return path.join(repoRoot(), REGISTRY_REL);
}
function examplesRoot() { return path.dirname(registryPath()); }

// ---------------------------------------------------------------- categories
function normalizeCategory(raw) {
  if (raw == null) throw createHttpError(400, 'INVALID_CATEGORY', 'Category is required');
  if (typeof raw !== 'string' && typeof raw !== 'number') throw createHttpError(400, 'INVALID_CATEGORY', 'Category must be a string');
  let s = String(raw).normalize('NFKC').trim().toLowerCase();
  s = s.replace(/&/g, ' and ').replace(/[\s_./\\]+/g, '-').replace(/[^a-z0-9-]/g, '').replace(/-{2,}/g, '-').replace(/^-+|-+$/g, '');
  if (!s) throw createHttpError(400, 'INVALID_CATEGORY', 'Category is empty or has no letters or digits');
  if (s.length > 40) throw createHttpError(400, 'INVALID_CATEGORY', 'Category must be 40 characters or fewer');
  if (CATEGORY_ALIASES[s]) s = CATEGORY_ALIASES[s];
  if (['__proto__', 'constructor', 'prototype'].includes(s)) throw createHttpError(400, 'INVALID_CATEGORY', 'Category name is reserved');
  return s;
}

function normalizeCategories(list, { required = false } = {}) {
  if (list == null) {
    if (required) throw createHttpError(400, 'CATEGORIES_REQUIRED', 'categories must be a non-empty array');
    return null;
  }
  const arr = Array.isArray(list) ? list : (typeof list === 'string' ? list.split(',') : null);
  if (!arr) throw createHttpError(400, 'INVALID_CATEGORIES', 'categories must be an array of strings');
  if (arr.length > MAX_CATEGORIES_PER_TEMPLATE) throw createHttpError(400, 'TOO_MANY_CATEGORIES', 'At most ' + MAX_CATEGORIES_PER_TEMPLATE + ' categories per template');
  const out = [];
  for (const c of arr) {
    if (typeof c === 'string' && !c.trim()) continue;
    const n = normalizeCategory(c);
    if (!out.includes(n)) out.push(n);
  }
  if (required && !out.length) throw createHttpError(400, 'CATEGORIES_REQUIRED', 'categories must be a non-empty array');
  return out.sort();
}

// ---------------------------------------------------------------- guards
function assertDepth(payload) {
  if (cs.jsonDepth(payload) > MAX_JSON_DEPTH) throw createHttpError(400, 'PAYLOAD_TOO_DEEP', 'JSON nesting deeper than ' + MAX_JSON_DEPTH + ' is not allowed');
}
function assertNotFrozen(scope, opts = {}) {
  cs.security.assertAutomationNotFrozen({ ...scope, store: opts.store });
}
function scopeOf(scope) { return cs.scopeOf(scope || {}); }

// ---------------------------------------------------------------- registry (built-in)
let registryCache = { file: null, mtime: -1, data: null };
function emptyRegistry() { return { schema: 'viral-template-registry/v1', categories: [...FIRST_CLASS_CATEGORIES].sort(), templates: [] }; }
function loadRegistry() {
  const file = registryPath();
  let st;
  try { st = fs.statSync(file); } catch (_) { return { ...emptyRegistry(), templates: BUILTIN_TEMPLATES.map((t) => ({ ...t })) }; }
  if (registryCache.file === file && registryCache.mtime === st.mtimeMs && registryCache.data) return registryCache.data;
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { throw createHttpError(500, 'REGISTRY_UNREADABLE', 'Viral template registry could not be parsed'); }
  if (!data || typeof data !== 'object' || !Array.isArray(data.templates)) data = emptyRegistry();
  registryCache = { file, mtime: st.mtimeMs, data };
  return data;
}

// ---------------------------------------------------------------- tenant overlay
function loadOverlay(scope) {
  const valid = scopeOf(scope);
  const state = cs.loadScoped(KIND, valid, () => ({ templates: [], overrides: {}, examples: {} }));
  if (!Array.isArray(state.templates)) state.templates = [];
  if (!state.overrides || typeof state.overrides !== 'object' || Array.isArray(state.overrides)) state.overrides = {};
  if (!state.examples || typeof state.examples !== 'object' || Array.isArray(state.examples)) state.examples = {};
  return state;
}
function saveOverlay(state) { return cs.saveScoped(KIND, state); }

function indexLoad() {
  const idx = cs.loadGlobal('viral-template-index', { ids: {} });
  if (!idx.ids || typeof idx.ids !== 'object') idx.ids = {};
  return idx;
}
function indexPut(id, scope) {
  const idx = indexLoad();
  idx.ids[id] = scopeOf(scope).scopeKey;
  cs.saveGlobal('viral-template-index', idx);
}

function safeTemplateId(id) {
  const s = String(id || '').trim();
  if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(s)) throw createHttpError(400, 'INVALID_TEMPLATE_ID', 'templateId must be a lowercase slug (a-z, 0-9, hyphens)');
  return s;
}

function slugify(s) {
  return String(s || '').normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64);
}

/** Resolve a template id within the caller scope; 403 when another tenant owns it. */
function locate(scope, templateId) {
  const valid = scopeOf(scope);
  const id = safeTemplateId(templateId);
  const builtin = loadRegistry().templates.find((t) => t.templateId === id) || null;
  const overlay = loadOverlay(valid);
  const own = overlay.templates.find((t) => t.templateId === id) || null;
  if (!builtin && !own) {
    const owner = indexLoad().ids[id];
    if (owner && owner !== valid.scopeKey) throw createHttpError(403, 'TENANT_SCOPE_MISMATCH', 'templateId belongs to a different tenant or campaign');
    throw createHttpError(404, 'TEMPLATE_NOT_FOUND', 'Viral template not found');
  }
  return { valid, id, builtin, own, overlay };
}

// ---------------------------------------------------------------- previews
function safeExampleFile(rel) {
  const root = path.resolve(examplesRoot());
  const abs = path.resolve(root, String(rel || ''));
  if (!abs.startsWith(root + path.sep)) return null;
  return abs;
}
function tenantExamplesDir(scope) {
  const valid = scopeOf(scope);
  return path.join(cs.baseDir(), 'viral-template-examples', cs.persistence.scopeToFileSlug(valid.scopeKey));
}
function mimeForFile(name) {
  const ext = path.extname(String(name)).toLowerCase();
  return { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.heic': 'image/heic' }[ext] || 'application/octet-stream';
}
function previewDataUrl(abs, mime) {
  try {
    const st = fs.statSync(abs);
    if (!st.isFile() || st.size > 400 * 1024) return null;
    return 'data:' + mime + ';base64,' + fs.readFileSync(abs).toString('base64');
  } catch (_) { return null; }
}

function publicExample(scope, ex, opts = {}) {
  const out = {
    exampleId: ex.exampleId,
    fileName: ex.originalFileName || ex.fileName || path.basename(String(ex.file || '')),
    categories: [...(ex.categories || [])].sort(),
    gold: Boolean(ex.gold),
    source: ex.source || 'upload',
    mime: ex.mime || mimeForFile(ex.file || ex.fileName || ''),
    width: ex.width ?? null,
    height: ex.height ?? null,
    label: ex.label || null,
    sourceUrl: ex.sourceUrl || null,
  };
  if (opts.previews !== false) {
    let abs = null;
    if (ex.storage === 'tenant') abs = path.join(tenantExamplesDir(scope), path.basename(String(ex.fileName || '')));
    else if (ex.file) abs = safeExampleFile(ex.file);
    const url = abs ? previewDataUrl(abs, out.mime) : null;
    if (url) out.previewDataUrl = url;
  }
  return cs.redactCommando(out);
}

function mergeTemplate(scope, base, overlay, opts = {}) {
  const id = base.templateId;
  const ov = (overlay.overrides && overlay.overrides[id]) || {};
  const extraExamples = (overlay.examples && overlay.examples[id]) || [];
  const examples = [...(base.examples || []), ...extraExamples].map((e) => publicExample(scope, e, opts));
  const categories = Array.isArray(ov.categories) ? ov.categories : (base.categories || []);
  return cs.redactCommando({
    templateId: id,
    formatName: ov.formatName || base.formatName || id,
    categories: [...categories].sort(),
    keywords: [...(ov.keywords || base.keywords || [])],
    niches: [...(ov.niches || base.niches || [])],
    drive: base.drive ? { folderId: base.drive.folderId || null, folderName: base.drive.folderName || null, link: base.drive.link || (base.drive.folderId ? 'https://drive.google.com/drive/folders/' + base.drive.folderId : null) } : null,
    layers: base.layers || null,
    captionBlueprint: base.captionBlueprint || null,
    goldExample: base.goldExample || null,
    builtIn: Boolean(base.builtIn),
    source: base.source || (base.builtIn ? 'verified-kit' : 'tenant'),
    kitId: base.kitId || null,
    examples,
    exampleCount: examples.length,
    hasGoldExample: examples.some((e) => e.gold) || Boolean(base.goldExample),
  });
}

function allTemplates(scope, opts = {}) {
  const valid = scopeOf(scope);
  const overlay = loadOverlay(valid);
  const reg = loadRegistry();
  const out = [];
  const seen = new Set();
  for (const t of reg.templates) {
    if (!t || !t.templateId) continue;
    seen.add(t.templateId);
    out.push(mergeTemplate(valid, t, overlay, opts));
  }
  for (const t of overlay.templates) {
    if (!t || !t.templateId || seen.has(t.templateId)) continue;
    seen.add(t.templateId);
    out.push(mergeTemplate(valid, t, overlay, opts));
  }
  return out.sort((a, b) => a.templateId.localeCompare(b.templateId));
}

function listCategories(scope) {
  const set = new Set(FIRST_CLASS_CATEGORIES);
  for (const c of loadRegistry().categories || []) { try { set.add(normalizeCategory(c)); } catch (_) { /* skip invalid */ } }
  for (const t of allTemplates(scope, { previews: false })) for (const c of t.categories) set.add(c);
  const first = FIRST_CLASS_CATEGORIES.filter((c) => set.has(c));
  const custom = [...set].filter((c) => !FIRST_CLASS_CATEGORIES.includes(c)).sort();
  return [...first, ...custom];
}

// ---------------------------------------------------------------- read API
function tokenize(s) {
  return String(s || '').toLowerCase().normalize('NFKC').split(/[^a-z0-9]+/).filter((w) => w.length >= 2 && !STOP.has(w));
}
const STOP = new Set(['the', 'and', 'for', 'with', 'post', 'posts', 'make', 'create', 'viral', 'template', 'templates', 'format', 'card', 'that', 'this', 'from', 'about', 'our', 'your', 'please', 'want', 'need', 'some', 'give', 'show', 'recommend', 'best']);

function searchScore(t, tokens) {
  if (!tokens.length) return 0;
  const hay = {
    name: tokenize(t.formatName + ' ' + t.templateId),
    cats: t.categories.flatMap((c) => tokenize(c.replace(/-/g, ' '))),
    kw: [...t.keywords, ...t.niches].flatMap((k) => tokenize(k)),
    text: tokenize(JSON.stringify([t.layers, t.captionBlueprint])),
  };
  let score = 0;
  for (const tok of tokens) {
    if (hay.name.includes(tok)) score += 6;
    if (hay.cats.includes(tok)) score += 5;
    if (hay.kw.includes(tok)) score += 4;
    else if (hay.kw.some((k) => k.startsWith(tok) || tok.startsWith(k))) score += 2;
    if (hay.text.includes(tok)) score += 1;
  }
  return score;
}

/**
 * List templates with optional category filter, text search and topic/niche ranking.
 * opts: { category, search, topic, niche, limit, previews }
 */
function listTemplatesByCategory(category, opts = {}) {
  const valid = scopeOf(opts.scope || opts);
  assertDepth(opts);
  const cat = category != null && String(category).trim() && String(category).trim().toLowerCase() !== 'all' ? normalizeCategory(category) : null;
  let list = allTemplates(valid, { previews: opts.previews !== false });
  const total = list.length;
  if (cat) list = list.filter((t) => t.categories.includes(cat));
  const search = typeof opts.search === 'string' ? opts.search.trim().slice(0, 200) : '';
  if (search) {
    const tokens = tokenize(search);
    list = list.map((t) => ({ t, s: searchScore(t, tokens.length ? tokens : [search.toLowerCase()]) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s || a.t.templateId.localeCompare(b.t.templateId)).map((x) => x.t);
  }
  const topic = typeof opts.topic === 'string' ? opts.topic.trim().slice(0, 300) : '';
  const niche = typeof opts.niche === 'string' ? opts.niche.trim().slice(0, 120) : '';
  let recommended = null;
  if (topic || niche) {
    recommended = recommendTemplatesForTopic(topic, cat, niche, { scope: valid, previews: opts.previews !== false, limit: 3 });
  }
  const limit = Math.max(1, Math.min(200, Number(opts.limit) || 100));
  return cs.redactCommando({
    ok: true,
    category: cat,
    search: search || null,
    total,
    count: Math.min(list.length, limit),
    categories: listCategories(valid),
    firstClassCategories: [...FIRST_CLASS_CATEGORIES],
    templates: list.slice(0, limit),
    ...(recommended ? { recommendations: recommended.recommendations, recommendationQuery: recommended.query } : {}),
  });
}

function getTemplate(scope, templateId, opts = {}) {
  const { valid, id, builtin, own, overlay } = locate(scope, templateId);
  return { ok: true, template: mergeTemplate(valid, builtin || own, overlay, opts) };
}

// ---------------------------------------------------------------- mutations
function cleanText(v, max = 200) {
  if (v == null) return null;
  return cs.redactCommando(String(v)).replace(/\s+/g, ' ').trim().slice(0, max) || null;
}
function cleanList(v, max = 30) {
  if (!Array.isArray(v)) return [];
  return cs.cleanStrings(v, { max, maxLen: 80 });
}
function cleanLayers(layers) {
  if (!layers || typeof layers !== 'object' || Array.isArray(layers)) return null;
  const pick = (l, folder) => {
    const src = l && typeof l === 'object' ? l : {};
    return {
      folder,
      summary: cleanText(src.summary, 600) || '',
      formulas: Array.isArray(src.formulas) ? src.formulas.map((f) => cleanText(f, 300)).filter(Boolean).slice(0, 12) : [],
      templates: Array.isArray(src.templates) ? src.templates.map((f) => cleanText(f, 120)).filter(Boolean).slice(0, 20) : [],
    };
  };
  return {
    words: pick(layers.words, 'Words'),
    background: pick(layers.background || layers.backgrounds, 'Background '),
    character: pick(layers.character || layers.characters, 'Character '),
  };
}

/**
 * Create or update a template. Built-in templates accept tenant-local overrides
 * (formatName, categories, keywords, niches). New templates are tenant-owned.
 */
function upsertTemplate(template, opts = {}) {
  const valid = scopeOf(opts.scope || (template && template.scope) || {});
  const input = template && typeof template === 'object' ? template : {};
  assertDepth(input);
  cs.assertNoScopeOverride(valid, input);
  assertNotFrozen(valid, opts);
  const name = cleanText(input.formatName || input.name, 160);
  let id = input.templateId || input.id ? safeTemplateId(input.templateId || input.id) : slugify(name);
  if (!id) throw createHttpError(400, 'TEMPLATE_ID_REQUIRED', 'templateId or formatName is required');
  const cats = normalizeCategories(input.categories);
  const overlay = loadOverlay(valid);
  const builtin = loadRegistry().templates.find((t) => t.templateId === id) || null;
  const ownIdx = overlay.templates.findIndex((t) => t.templateId === id);
  if (!builtin && ownIdx < 0) {
    const owner = indexLoad().ids[id];
    if (owner && owner !== valid.scopeKey) throw createHttpError(403, 'TENANT_SCOPE_MISMATCH', 'templateId belongs to a different tenant or campaign');
  }
  let created = false;
  if (builtin) {
    const ov = { ...(overlay.overrides[id] || {}) };
    if (name) ov.formatName = name;
    if (cats) ov.categories = cats;
    if (Array.isArray(input.keywords)) ov.keywords = cleanList(input.keywords);
    if (Array.isArray(input.niches)) ov.niches = cleanList(input.niches);
    overlay.overrides[id] = ov;
  } else if (ownIdx >= 0) {
    const cur = overlay.templates[ownIdx];
    overlay.templates[ownIdx] = {
      ...cur,
      formatName: name || cur.formatName,
      categories: cats || cur.categories,
      keywords: Array.isArray(input.keywords) ? cleanList(input.keywords) : cur.keywords,
      niches: Array.isArray(input.niches) ? cleanList(input.niches) : cur.niches,
      layers: input.layers ? cleanLayers(input.layers) : cur.layers,
      captionBlueprint: input.captionBlueprint && typeof input.captionBlueprint === 'object' ? { formulas: cleanList(input.captionBlueprint.formulas, 12) } : cur.captionBlueprint,
    };
  } else {
    if (!name) throw createHttpError(400, 'FORMAT_NAME_REQUIRED', 'formatName is required for a new template');
    if (overlay.templates.length >= MAX_TENANT_TEMPLATES) throw createHttpError(409, 'TEMPLATE_LIMIT', 'Template limit reached for this scope');
    overlay.templates.push({
      templateId: id,
      formatName: name,
      categories: cats || [],
      keywords: cleanList(input.keywords),
      niches: cleanList(input.niches),
      drive: null,
      layers: cleanLayers(input.layers),
      captionBlueprint: input.captionBlueprint && typeof input.captionBlueprint === 'object' ? { formulas: cleanList(input.captionBlueprint.formulas, 12) } : null,
      goldExample: null,
      builtIn: false,
      source: input.source === 'deconstructor' ? 'deconstructor' : 'tenant',
      ...(input.distributionMechanic ? { distributionMechanic: input.distributionMechanic } : {}),
      kitId: input.kitId ? validateSafeId(String(input.kitId), 'kitId') : null,
      examples: [],
    });
    created = true;
  }
  saveOverlay(overlay);
  if (!builtin) indexPut(id, valid);
  return cs.redactCommando({ ok: true, created, template: getTemplate(valid, id).template });
}

function assignCategories(templateId, categories, opts = {}) {
  const valid = scopeOf(opts.scope || {});
  assertDepth(categories);
  assertNotFrozen(valid, opts);
  const { id, overlay } = locate(valid, templateId);
  const cats = normalizeCategories(categories, { required: false }) || [];
  const mode = String(opts.mode || 'replace').toLowerCase();
  if (!['replace', 'add', 'remove'].includes(mode)) throw createHttpError(400, 'INVALID_MODE', 'mode must be replace, add or remove');
  const current = getTemplate(valid, id, { previews: false }).template.categories;
  let next;
  if (mode === 'add') next = [...new Set([...current, ...cats])];
  else if (mode === 'remove') next = current.filter((c) => !cats.includes(c));
  else next = cats;
  if (next.length > MAX_CATEGORIES_PER_TEMPLATE) throw createHttpError(400, 'TOO_MANY_CATEGORIES', 'At most ' + MAX_CATEGORIES_PER_TEMPLATE + ' categories per template');
  next = next.sort();
  const ownIdx = overlay.templates.findIndex((t) => t.templateId === id);
  if (ownIdx >= 0 && !loadRegistry().templates.some((t) => t.templateId === id)) overlay.templates[ownIdx].categories = next;
  else overlay.overrides[id] = { ...(overlay.overrides[id] || {}), categories: next };
  saveOverlay(overlay);
  return cs.redactCommando({ ok: true, templateId: id, categories: next, template: getTemplate(valid, id).template });
}

/**
 * Attach a categorized example image. example: { bytesBase64 | bytes | url, mimeType, fileName, categories, label, gold }
 */
async function addExampleToTemplate(templateId, example, opts = {}) {
  const valid = scopeOf(opts.scope || {});
  const input = example && typeof example === 'object' ? example : {};
  assertDepth(input);
  cs.assertNoScopeOverride(valid, input);
  assertNotFrozen(valid, opts);
  const { id } = locate(valid, templateId);
  const cats = normalizeCategories(input.categories) || [];
  let result;
  let sourceUrl = null;
  if (input.url && !input.bytesBase64 && !input.bytes) {
    result = await ingest.ingestUrl({ url: String(input.url) }, opts.runtime || {});
    if (result.status !== 'ingested') throw createHttpError(422, 'EXAMPLE_URL_NO_IMAGE', 'No usable image found at the example URL (' + (result.reason || 'unknown') + ')');
    sourceUrl = String(input.url);
  } else {
    result = ingest.ingestUpload({ bytes: input.bytes, bytesBase64: input.bytesBase64, mimeType: input.mimeType, fileName: input.fileName });
  }
  const image = result.image;
  const overlay = loadOverlay(valid);
  const list = Array.isArray(overlay.examples[id]) ? overlay.examples[id] : [];
  const sha = crypto.createHash('sha256').update(image.bytes).digest('hex');
  const dup = list.find((e) => e.sha256 === sha);
  if (dup) {
    if (cats.length) dup.categories = [...new Set([...(dup.categories || []), ...cats])].sort();
    overlay.examples[id] = list;
    saveOverlay(overlay);
    return cs.redactCommando({ ok: true, duplicate: true, templateId: id, example: publicExample(valid, dup), template: getTemplate(valid, id).template });
  }
  if (list.length >= MAX_EXAMPLES_PER_TEMPLATE) throw createHttpError(409, 'EXAMPLE_LIMIT', 'Example limit reached for this template');
  const exampleId = 'ex_' + sha.slice(0, 12);
  const fileName = id + '--' + exampleId + '.' + ingest.extFor(image.mime);
  const dir = tenantExamplesDir(valid);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, fileName), image.bytes);
  const rec = {
    exampleId,
    storage: 'tenant',
    fileName,
    originalFileName: ingest.safeFileName(cs.redactCommando(String(input.fileName || '')), 'example.' + ingest.extFor(image.mime)),
    categories: cats.length ? cats : getTemplate(valid, id, { previews: false }).template.categories,
    gold: input.gold === true,
    source: sourceUrl ? 'url' : 'upload',
    sourceUrl: sourceUrl ? cs.redactCommando(sourceUrl) : null,
    label: cleanText(input.label, 160),
    mime: image.mime,
    width: image.width,
    height: image.height,
    sizeBytes: image.bytes.length,
    metadataStripped: Boolean(image.metadataStripped),
    sha256: sha,
  };
  list.push(rec);
  overlay.examples[id] = list;
  saveOverlay(overlay);
  return cs.redactCommando({ ok: true, duplicate: false, templateId: id, example: publicExample(valid, rec), template: getTemplate(valid, id).template });
}

// ---------------------------------------------------------------- recommendation
const CATEGORY_HINTS = Object.freeze({
  seo: ['seo', 'ranking', 'rank', 'google', 'serp', 'keyword', 'keywords', 'backlink', 'backlinks', 'traffic', 'search'],
  ai: ['ai', 'artificial', 'intelligence', 'automation', 'agent', 'agents', 'gpt', 'machine', 'chatbot', 'llm'],
  news: ['news', 'headline', 'breaking', 'update', 'report', 'announcement', 'story'],
  puzzles: ['puzzle', 'puzzles', 'riddle', 'quiz', 'teaser', 'trivia', 'guess'],
  quotes: ['quote', 'quotes', 'motivation', 'motivational', 'wisdom', 'mindset', 'inspiration'],
  'lead-magnet': ['lead', 'magnet', 'freebie', 'checklist', 'ebook', 'download', 'free', 'guide'],
  sports: ['sports', 'boxing', 'nba', 'basketball', 'football', 'fight', 'playoffs', 'game', 'athlete'],
  faith: ['faith', 'prayer', 'pray', 'bible', 'god', 'church', 'christian', 'jesus'],
  business: ['business', 'startup', 'entrepreneur', 'sales', 'money', 'founder', 'company'],
  startups: ['startup', 'startups', 'founder', 'founders'],
  humor: ['humor', 'humour', 'funny', 'joke', 'dad', 'meme', 'laugh'],
  lifestyle: ['lifestyle', 'fashion', 'beauty', 'wellness', 'travel', 'style'],
  geo: ['geo'],
  aeo: ['aeo'],
});

// Multi-word search-optimization phrases that single-token hints cannot see.
const CATEGORY_PHRASE_HINTS = Object.freeze({
  geo: /\bgenerative[- ]engine\b/,
  aeo: /\banswer[- ]engine\b/,
});
const SEARCH_CATEGORIES = Object.freeze(['seo', 'geo', 'aeo']);
// Dedicated SEO/GEO/AEO format kits (ids prefixed "seo-") rank ahead of general templates that merely carry the seo tag.
const DEDICATED_SEARCH_PREFIX = 'seo-';
// 72 keeps the 3 dedicated seo- kits ahead of newer seo/geo/aeo-tagged kits (AI role-matrix, binder) for generic SEO/GEO/AEO prompts.
const DEDICATED_SEARCH_BONUS = 72;

function inferCategories(text) {
  const lower = String(text || '').toLowerCase();
  const toks = new Set(lower.split(/[^a-z0-9-]+/).filter(Boolean));
  const out = [];
  for (const [cat, hints] of Object.entries(CATEGORY_HINTS)) if (hints.some((h) => toks.has(h))) out.push(cat);
  for (const [cat, re] of Object.entries(CATEGORY_PHRASE_HINTS)) if (!out.includes(cat) && re.test(lower)) out.push(cat);
  return out;
}

/**
 * Rank templates for a topic. Score = explicit category match (50) + inferred category
 * match (20 each) + topic/niche keyword overlap + gold-example coverage bonus.
 * recommendTemplatesForTopic(topic, category, niche, opts?)
 */
function recommendTemplatesForTopic(topic, category, niche, opts = {}) {
  const valid = scopeOf(opts.scope || {});
  const topicStr = String(topic || '').slice(0, 300);
  const nicheStr = String(niche || '').slice(0, 120);
  let cat = null;
  if (category != null && String(category).trim() && String(category).toLowerCase() !== 'all') cat = normalizeCategory(category);
  const inferred = [...new Set([...inferCategories(topicStr), ...inferCategories(nicheStr), ...(cat ? [] : [])])];
  const topicTokens = tokenize(topicStr);
  const nicheTokens = tokenize(nicheStr);
  const ranked = allTemplates(valid, { previews: opts.previews !== false }).map((t) => {
    let score = 0;
    const reasons = [];
    if (cat && t.categories.includes(cat)) { score += 50; reasons.push('category:' + cat); }
    for (const c of inferred) if (t.categories.includes(c) && c !== cat) { score += 20; reasons.push('topic-category:' + c); }
    const searchIntent = (cat && SEARCH_CATEGORIES.includes(cat)) || inferred.some((c) => SEARCH_CATEGORIES.includes(c));
    const dedicatedSearch = searchIntent && String(t.templateId).startsWith(DEDICATED_SEARCH_PREFIX) && t.categories.includes('seo');
    if (dedicatedSearch) { score += DEDICATED_SEARCH_BONUS; reasons.push('dedicated-search-format'); }
    const ts = searchScore(t, topicTokens);
    if (ts) { score += Math.min(ts, 30); reasons.push('topic-keywords'); }
    const ns = searchScore(t, nicheTokens);
    if (ns) { score += Math.min(ns, 20); reasons.push('niche-keywords'); }
    if (t.hasGoldExample) { score += 6; reasons.push('gold-example'); }
    const catExamples = t.examples.filter((e) => (cat && e.categories.includes(cat)) || e.categories.some((c) => inferred.includes(c))).length;
    score += Math.min(t.exampleCount, 5) + Math.min(catExamples, 3) * 2;
    if (!dedicatedSearch && cat && !t.categories.includes(cat) && !inferred.some((c) => t.categories.includes(c)) && !ts && !ns) score = Math.min(score, 5);
    return { templateId: t.templateId, formatName: t.formatName, categories: t.categories, score, reasons, drive: t.drive, layers: t.layers, captionBlueprint: t.captionBlueprint, examples: t.examples, hasGoldExample: t.hasGoldExample };
  }).sort((a, b) => b.score - a.score || a.templateId.localeCompare(b.templateId));
  const limit = Math.max(1, Math.min(20, Number(opts.limit) || 3));
  return cs.redactCommando({
    ok: true,
    query: { topic: cs.redactCommando(topicStr) || null, category: cat, niche: cs.redactCommando(nicheStr) || null, inferredCategories: inferred },
    recommendations: ranked.slice(0, limit),
  });
}

/** Summary for THEE_MICHAEL / sidebar / diagnostics. */
function librarySummary(scope) {
  const valid = scopeOf(scope);
  const list = allTemplates(valid, { previews: false });
  return {
    templates: list.length,
    builtIn: list.filter((t) => t.builtIn).length,
    examples: list.reduce((n, t) => n + t.exampleCount, 0),
    categories: listCategories(valid),
    items: list.map((t) => ({ templateId: t.templateId, formatName: t.formatName, categories: t.categories, examples: t.exampleCount, driveFolderId: t.drive && t.drive.folderId })),
  };
}

/**
 * Auto-update hook: every kit built by the Viral Format Deconstructor is registered as a
 * tenant template (categories inferred from the format name, caption and caller niches).
 * Never throws into the pipeline; skipped while automation is frozen.
 */
function registerKitFromDeconstruction(scope, kit, opts = {}) {
  try {
    const valid = scopeOf(scope);
    if (!kit || !kit.kitId) return null;
    try { assertNotFrozen(valid, opts); } catch (_) { return { skipped: 'frozen' }; }
    const study = kit.study || {};
    const text = [kit.formatName, study.formatName, study.formatFamily, (study.hook && study.hook.text) || '', (kit.source && kit.source.caption) || '', ...(Array.isArray(opts.niches) ? opts.niches : [])].join(' ');
    const cats = inferCategories(text);
    const dec = kit.decomposition || {};
    const id = 'kit-' + slugify(kit.kitId);
    const overlay = loadOverlay(valid);
    const existing = overlay.templates.find((t) => t.templateId === id);
    if (existing) return { templateId: id, created: false };
    const res = upsertTemplate({
      templateId: id,
      formatName: kit.formatName || study.formatName || 'Viral format',
      categories: cats,
      keywords: tokenize(text).slice(0, 20),
      niches: Array.isArray(opts.niches) ? opts.niches : [],
      layers: {
        words: { summary: ((dec.words && dec.words.blocks) || []).map((b) => b.text).filter(Boolean).join(' / ').slice(0, 600), formulas: ((dec.words && dec.words.formulas) || []).map((f) => f.pattern || '').filter(Boolean) },
        background: { summary: [dec.backgrounds && dec.backgrounds.style, dec.backgrounds && dec.backgrounds.texture].filter(Boolean).join('; '), templates: [] },
        character: { summary: dec.characters && dec.characters.present ? (dec.characters.items || []).map((c) => c.subject).filter(Boolean).join(', ') : 'characters: none' },
      },
      captionBlueprint: { formulas: (kit.captionBlueprint && kit.captionBlueprint.structure) || [] },
      source: 'deconstructor',
      distributionMechanic: kit.distributionMechanic || null,
      kitId: kit.kitId,
    }, { scope: valid, store: opts.store });
    return { templateId: id, created: res.created };
  } catch (err) {
    return { skipped: (err && err.code) || 'error' };
  }
}

const characterVault = require('./characterVault');

module.exports = {
  characterVault,
  getCharacterVaultSummary: characterVault.getCharacterVaultSummary,
  getCharacterForTemplate: characterVault.getCharacterForTemplate,
  FIRST_CLASS_CATEGORIES, BUILTIN_TEMPLATES, REGISTRY_REL, MAX_JSON_DEPTH,
  normalizeCategory, normalizeCategories, inferCategories,
  registryPath, loadRegistry,
  listTemplatesByCategory, getTemplate, listCategories,
  upsertTemplate, assignCategories, addExampleToTemplate,
  recommendTemplatesForTopic, librarySummary, registerKitFromDeconstruction,
};

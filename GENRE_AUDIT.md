# Video Genre Audit

Audit of the six Edit Your Video tabs in Social Imperialism and the fixes applied.

## Summary

| Tab | Endpoint | Before | After |
|---|---|---|---|
| Imperial Video Studio ★ | /video/produce-mode | 26 | 26 |
| Animated Doc | /video/produce-mode | 2 | 12 |
| Auto-Edit Video | /video/silence | 0 | 10 |
| Clip Viral Shorts | /video/clip-shorts | 0 | 10 |
| Audio to Video | /video/audiogram | 0 | 10 |
| Motion Explainer | /video/produce-mode | 6 | 24 |

## Imperial Video Studio ★

| Broken | Fixed |
|---|---|
| Auto genre stayed "auto" without an AI key; unknown ids silently became auto. | Auto now detects a genre from the topic; unknown ids are flagged as fallback. |
| API forced formatId to B-roll Grid, so auto layout never ran. | Auto layout uses the genre default format. |
| Fallback director output was generic and off-topic. | Off-topic fallback segments are rejected; offline scripts are genre-voiced and grounded in public reference facts. |
| Pacing was only used for scoring; every genre shared one soft-pad music bed. | Pacing drives word count and clip count; each genre has its own music bed. |
| User-chosen caption style and variety flag from produce-mode were dropped. | Chosen caption style and variety flag are honored. |
| Genres without a master prompt had no dedicated direction. | Every genre injects a genre brief and steers the variety engine. |

| Genre | Pipeline | Mood | Cut (s) | Captions | Voice | Music |
|---|---|---|---|---|---|---|
| Multi-Template Imperial 3D CGI Medical Explainer (`cgi_medical_3d`) | ai_scene_studio | tech | 3.2 | cyber_cyan | v_consultant_clear | clinical |
| Multi-Template Imperial 3D CGI Physics Explainer (`cgi_physics_3d`) | ai_scene_studio | tech | 3 | cyber_cyan | v_imperial_pro | pulse |
| Motion Director Editorial Kinetic Collage (S1–S8) (`motion_director`) | ai_scene_studio | bold | 2.4 | imperial_gold | v_creator_bright | kinetic |
| 3D Animated Bible Story (`bible_story_3d`) | ai_scene_studio | warm | 4.2 | imperial_gold | v_imperial_pro | epic |
| Car Edit Director (Speed-Ramp & VFX) (`car_edit_director`) | stock_studio | hype | 1.8 | cyber_cyan | v_imperial_pro | drive |
| Dark Archival Dossier Documentary (`dossier_documentary`) | ai_scene_studio | dark | 3.5 | imperial_gold | v_consultant_clear | tension |
| European Painterly Historical Documentary (`painterly_historical`) | ai_scene_studio | warm | 4.5 | imperial_gold | v_consultant_clear | orchestral |
| Stylized 3D Animated Documentary (`stylized_3d_doc`) | ai_scene_studio | pro | 3.8 | imperial_gold | v_imperial_pro | cinematic |
| Nature & Biology Cartoon Shorts (`nature_biology_cartoon`) | ai_scene_studio | playful | 2.8 | imperial_gold | v_creator_bright | playful |
| Deep Ocean & Prehistoric Mystery Doc (`ocean_documentary`) | ai_scene_studio | calm | 3.6 | cyber_cyan | v_imperial_pro | abyssal |
| Cinematic Video-to-Video Style Remix (`cinematic_remix_v2v`) | ai_scene_studio | dark | 2.8 | cyber_cyan | v_imperial_pro | drive |
| Stickman Educational Documentary (`stickman_documentary`) | ai_scene_studio | playful | 2.8 | clean_minimal | v_creator_bright | lofi |
| Clay Sculpting A-to-Z ASMR (No Music) (`clay_sculpting_asmr`) | stock_studio | warm | 3.5 | clean_minimal | v_consultant_clear | none |
| 3D Paper-Cutout Moral Fable (`paper_cutout_fable`) | ai_scene_studio | warm | 4 | imperial_gold | v_consultant_clear | storybook |
| 3D Vehicle Stunt Physics Sim (`vehicle_stunt_physics`) | stock_studio | hype | 2 | imperial_gold | v_creator_bright | drive |
| Felt Tales Needle-Felted Plush Shorts (`felt_tales_plush`) | ai_scene_studio | playful | 3.8 | imperial_gold | v_creator_bright | storybook |
| Product Reviews (Verdict-First) (`reviews`) | stock_studio | pro | 2.7 | imperial_gold | v_imperial_pro | lofi |
| Documentary / Essay (Dossier) (`documentary`) | ai_scene_studio | calm | 3.5 | imperial_gold | v_consultant_clear | cinematic |
| Educational / Explainer (`educational`) | stock_studio | tech | 3 | cyber_cyan | v_imperial_pro | pulse |
| Marketing / Branded (`marketing`) | ai_scene_studio | pro | 2.75 | imperial_gold | v_imperial_pro | upbeat |
| Affiliate / Direct-Response (`affiliate`) | stock_studio | hype | 2.4 | imperial_gold | v_creator_bright | upbeat |
| How-To / Tutorial (`howto`) | stock_studio | pro | 3.2 | cyber_cyan | v_creator_bright | lofi |
| Breaking News (0% Paid AI) (`news`) | stock_studio | bold | 2.2 | clean_minimal | v_consultant_clear | newsroom |
| Cinema / Narrative (`cinema`) | ai_scene_studio | dark | 4.2 | imperial_gold | v_imperial_pro | cinematic |
| Vlog / Lifestyle (`vlog`) | stock_studio | warm | 2.5 | imperial_gold | v_creator_bright | lofi |
| Advertising / Paid Social (`advertising`) | ai_scene_studio | hype | 2.1 | imperial_gold | v_creator_bright | kinetic |

## Animated Doc

| Broken | Fixed |
|---|---|
| Every render crashed: runProduceModeJob referenced an undefined req. | Crash fixed. |
| Only 2 styles; genreId was ignored. | 12 genres, each mapped to its own preset and visual bible. |
| artPrompt was never rendered, so docs used plain stock. | AI scene art is generated from each artPrompt, with stock as fallback. |
| Voice was hardcoded; offline storyboard was generic. | Per-genre voice, tone and music bed; grounded offline storyboard. |
| Start-from-a-Format passed the script tab genre. | Format cards pass a doc genre. |

| Genre | Pipeline | Mood | Cut (s) | Captions | Voice | Music |
|---|---|---|---|---|---|---|
| Stylized 3D Animated Documentary (`stylized_3d`) | animated_doc | pro | 3.8 | imperial_gold | v_narrator_doc | cinematic |
| European Painterly Art-House 3D (`painterly`) | animated_doc | warm | 4.5 | imperial_gold | v_narrator_doc | orchestral |
| Dark Archival Dossier Documentary (`dossier_documentary`) | animated_doc | dark | 3.5 | imperial_gold | v_narrator_doc | tension |
| Deep Ocean & Prehistoric Mystery Doc (`ocean_documentary`) | animated_doc | calm | 3.6 | cyber_cyan | v_narrator_doc | abyssal |
| 3D Animated Bible Story (`bible_story_3d`) | animated_doc | warm | 4.2 | imperial_gold | v_narrator_doc | epic |
| Multi-Template Imperial 3D CGI Medical Explainer (`cgi_medical_3d`) | animated_doc | tech | 3.2 | cyber_cyan | v_narrator_doc | clinical |
| Multi-Template Imperial 3D CGI Physics Explainer (`cgi_physics_3d`) | animated_doc | tech | 3 | cyber_cyan | v_narrator_doc | pulse |
| Nature & Biology Cartoon Shorts (`nature_biology_cartoon`) | animated_doc | playful | 2.8 | imperial_gold | v_creator_bright | playful |
| Stickman Educational Documentary (`stickman_documentary`) | animated_doc | playful | 2.8 | clean_minimal | v_creator_bright | lofi |
| 3D Paper-Cutout Moral Fable (`paper_cutout_fable`) | animated_doc | warm | 4 | imperial_gold | v_narrator_doc | storybook |
| Felt Tales Needle-Felted Plush Shorts (`felt_tales_plush`) | animated_doc | playful | 3.8 | imperial_gold | v_creator_bright | storybook |
| Documentary / Essay (Dossier) (`documentary`) | animated_doc | calm | 3.5 | imperial_gold | v_narrator_doc | cinematic |

## Auto-Edit Video

| Broken | Fixed |
|---|---|
| No genres. | 10 genres with grade, pace, captions and music. |
| Setup caption styles did not match backend ids. | Caption styles normalized to backend ids. |
| No captions were burned. | Transcribed speech is burned in as face-safe captions. |
| autoBroll was only stored in metadata. | Relevant full-frame B-roll cutaways are inserted when speech is transcribed. |
| Pace was only tight or off. | Genre sets natural, tight or extreme pace. |

| Genre | Pipeline | Mood | Cut (s) | Captions | Voice | Music |
|---|---|---|---|---|---|---|
| Talking Head Creator (`talking_head`) | auto_edit | pro | 3 | cyber_cyan | v_imperial_pro | lofi |
| Podcast Conversation (`podcast_edit`) | auto_edit | warm | 3.5 | clean_minimal | v_consultant_clear | none |
| Viral Reel Cut (`viral_reel`) | auto_edit | hype | 2.1 | imperial_gold | v_creator_bright | kinetic |
| Tutorial / Walkthrough (`tutorial_edit`) | auto_edit | tech | 3.2 | cyber_cyan | v_creator_bright | pulse |
| Lifestyle Vlog (`vlog_edit`) | auto_edit | warm | 2.5 | imperial_gold | v_creator_bright | warm |
| News & Commentary (`news_edit`) | auto_edit | bold | 2.2 | clean_minimal | v_consultant_clear | newsroom |
| Sales / UGC Ad (`sales_edit`) | auto_edit | bold | 2.4 | emerald_pop | v_creator_bright | upbeat |
| Cinematic Story (`cinematic_edit`) | auto_edit | dark | 4.2 | imperial_gold | v_imperial_pro | cinematic |
| Sermon / Faith Message (`faith_edit`) | auto_edit | calm | 4.2 | clean_minimal | v_imperial_pro | warm |
| Fitness & Sports (`fitness_edit`) | auto_edit | hype | 2.1 | crimson_bold | v_creator_bright | drive |

## Clip Viral Shorts

| Broken | Fixed |
|---|---|
| No genres. | 10 genres with grade, captions and music. |
| Fixed clip length. | Genre-specific clip lengths (15-45s). |
| Variety flag was not forwarded. | Variety flag forwarded and genre-steered. |
| Generic titles without AI. | Hooks come from the transcript or the genre; opt-in live trend research. |

| Genre | Pipeline | Mood | Cut (s) | Captions | Voice | Music |
|---|---|---|---|---|---|---|
| Podcast Highlights (`podcast_clips`) | clip_shorts | warm | 3.5 | imperial_gold | v_consultant_clear | none |
| Viral Hook Shorts (`viral_hooks`) | clip_shorts | hype | 2.1 | imperial_gold | v_creator_bright | kinetic |
| Educational Snippets (`education_clips`) | clip_shorts | tech | 3 | cyber_cyan | v_imperial_pro | pulse |
| Business & Founder (`business_clips`) | clip_shorts | pro | 2.75 | imperial_gold | v_imperial_pro | lofi |
| News Recap (`news_clips`) | clip_shorts | bold | 2.2 | clean_minimal | v_consultant_clear | newsroom |
| Sports Highlights (`sports_clips`) | clip_shorts | hype | 2 | crimson_bold | v_creator_bright | drive |
| Gaming Moments (`gaming_clips`) | clip_shorts | tech | 2.8 | cyber_cyan | v_imperial_pro | kinetic |
| Comedy Bits (`comedy_clips`) | clip_shorts | playful | 2.8 | imperial_gold | v_creator_bright | none |
| Sermon & Motivation (`sermon_clips`) | clip_shorts | calm | 4.2 | clean_minimal | v_imperial_pro | warm |
| Webinar & Demo (`webinar_clips`) | clip_shorts | pro | 2.7 | cyber_cyan | v_imperial_pro | none |

## Audio to Video

| Broken | Fixed |
|---|---|
| No genres. | 10 genres with waveform, kicker, grade and mood. |
| Caption was invented from the title instead of transcribed. | Speech is transcribed into timed captions (music visualizer skips this). |
| Placeholder caption text when no AI key. | Genre-voiced fallback caption. |
| Caption style hardcoded. | Per-genre caption style. |

| Genre | Pipeline | Mood | Cut (s) | Captions | Voice | Music |
|---|---|---|---|---|---|---|
| Podcast Episode (`podcast`) | audiogram | pro | 3.5 | imperial_gold | v_consultant_clear | none |
| Interview (`interview`) | audiogram | warm | 3.5 | imperial_gold | v_consultant_clear | none |
| Music Visualizer (`music_visualizer`) | audiogram | hype | 2.1 | imperial_gold | v_creator_bright | none |
| Audiobook & Story (`audiobook`) | audiogram | warm | 4 | clean_minimal | v_consultant_clear | none |
| Sermon & Prayer (`sermon`) | audiogram | calm | 4.2 | clean_minimal | v_imperial_pro | none |
| News Briefing (`news_brief`) | audiogram | bold | 2.2 | clean_minimal | v_consultant_clear | none |
| Meditation & Calm (`meditation`) | audiogram | calm | 3.6 | clean_minimal | v_imperial_pro | none |
| Motivation Speech (`motivation`) | audiogram | bold | 4.2 | imperial_gold | v_imperial_pro | none |
| Audio Lesson (`lesson`) | audiogram | tech | 3 | cyber_cyan | v_imperial_pro | none |
| Voice Note (`voice_note`) | audiogram | playful | 2.5 | imperial_gold | v_creator_bright | none |

## Motion Explainer

| Broken | Fixed |
|---|---|
| Only 6 of 24 styles exposed; only 4 had style directives. | All 24 styles exposed, each with its own directive. |
| Default renderer drew the same card for every style. | 13 distinct animated card layouts. |
| editorial_pulse music fell through to cyber_grid. | editorial_pulse has its own bed. |
| Voice fixed; offline storyboard was off-topic. | Per-genre voice and grounded offline scenes. |

| Genre | Pipeline | Mood | Cut (s) | Captions | Voice | Music |
|---|---|---|---|---|---|---|
| Spatial Glass Walkthrough (`spatial-glass-tour`) | code_motion | tech | 3 | cyber_cyan | v_consultant_clear | pulse |
| Command-K Spotlight (`command-k-spotlight`) | code_motion | tech | 3 | cyber_cyan | v_consultant_clear | pulse |
| Keynote Bento Grid (`keynote-bento-grid`) | code_motion | pro | 3 | cyber_cyan | v_consultant_clear | pulse |
| SaaS Pricing & Tier Spotlight (`pricing-tier-spotlight`) | code_motion | pro | 3 | cyber_cyan | v_consultant_clear | pulse |
| Before & After Split Wipe (`before-after-split`) | code_motion | bold | 3 | cyber_cyan | v_consultant_clear | pulse |
| Founder Revenue Milestone (`founder-mrr-milestone`) | code_motion | hype | 3 | cyber_cyan | v_consultant_clear | pulse |
| 3-Second Pattern-Interrupt Hook (`pattern-interrupt-hook`) | code_motion | hype | 3 | cyber_cyan | v_creator_bright | kinetic |
| Percussion Type Stomp (`percussion-type-stomp`) | code_motion | hype | 3 | cyber_cyan | v_creator_bright | kinetic |
| Thread & Chat Breakdown (`social-thread-breakdown`) | code_motion | pro | 3 | cyber_cyan | v_creator_bright | kinetic |
| Quiz Countdown Hook (`quiz-countdown-hook`) | code_motion | playful | 3 | cyber_cyan | v_creator_bright | kinetic |
| Quote Highlighter Reel (`quote-highlighter-reel`) | code_motion | warm | 3 | cyber_cyan | v_narrator_doc | kinetic |
| Stat Chart Race (`stat-chart-race`) | code_motion | pro | 3 | cyber_cyan | v_consultant_clear | pulse |
| Compounding Curve Reveal (`wealth-compounding-curve`) | code_motion | pro | 3 | cyber_cyan | v_consultant_clear | pulse |
| Purchasing Power Shrink (`inflation-shrink-visual`) | code_motion | pro | 3 | cyber_cyan | v_consultant_clear | pulse |
| 3D Isometric Data Columns (`3d-data-columns`) | code_motion | pro | 3 | cyber_cyan | v_consultant_clear | pulse |
| Halftone Editorial Magazine (`halftone-editorial`) | code_motion | warm | 3 | cyber_cyan | v_narrator_doc | tension |
| Noir Investigative Dossier (`noir-dossier-board`) | code_motion | dark | 3 | cyber_cyan | v_narrator_doc | tension |
| Evidence Wall & Red Strings (`corkboard-investigation`) | code_motion | dark | 3 | cyber_cyan | v_narrator_doc | tension |
| Editorial Cutout Collage (`vintage-cutout-collage`) | code_motion | warm | 3 | cyber_cyan | v_narrator_doc | tension |
| Isometric System Architecture (`system-arch-isometric`) | code_motion | tech | 3 | cyber_cyan | v_imperial_pro | pulse |
| Clean Vector Concept Flow (`clean-vector-explainer`) | code_motion | calm | 3 | cyber_cyan | v_imperial_pro | pulse |
| Spotlight Map & Route Flyover (`spotlight-map-flyover`) | code_motion | bold | 3 | cyber_cyan | v_narrator_doc | newsroom |
| Proof & Receipt Breakdown (`receipt-proof-scroll`) | code_motion | bold | 3 | cyber_cyan | v_creator_bright | upbeat |
| Wrapped Story & Milestone Deck (`year-wrapped-recap`) | code_motion | playful | 3 | cyber_cyan | v_creator_bright | upbeat |

## Provider, CLI and MCP wiring

| Broken | Fixed |
|---|---|
| preferCli:false skipped the CLI director entirely | CLI director is the last fallback (SI_VIDEO_PREFER_CLI=1 puts it first) |
| XAI_API_KEY was not in the text path | Text failover is primary, XAI, router, CLI |
| Text used the B-roll key first | Text prefers GEMINI_API_KEY; images prefer GEMINI_BROLL_API_KEY |
| Image failover tried FAL before XAI | Image failover follows the documented waterfall |
| AGY_CLI_PATH, FLICKR_BACKUP_KEY, FLICKR_KEY, FLICKR_API_KEY_2, UNSPLASH_API_KEY names were not read | Aliases accepted everywhere |
| Admin vault globalApiKeys never reached video engines | Platform-admin vault fills empty env slots |
| Still images ignored Pixabay and Flickr | Both are used; genre stock order is honored |
| KIE counted as an AI visual engine with no generator | Removed from the summary; XAI and CLI counted |
| System voice was Windows-only | espeak-ng and macOS say supported |
| MCP server was advertised but did not exist | si mcp starts a stdio MCP server using SI_API_KEY |
| si video genres only listed 10 canonical genres | Lists all six tabs, preflights and can produce |
| .env.example lacked most video keys | All provider env names documented |
| Compose pipeline used different genre ids | Aliases mapped and hidden compose genres exposed |

## Pipelines

| Pipeline | Stages | MCP tools |
|---|---|---|
| ai_scene_studio | render, inspect, script, voice, ai_visuals, stock_video, automation | generate_viral_video_manifest, evaluate_video_originality, video_genres |
| stock_studio | render, inspect, script, voice, stock_video, automation | search_free_stock_media, evaluate_video_originality, video_genres |
| animated_doc | render, inspect, script, voice, ai_visuals, stock_video, stock_stills, automation | generate_viral_video_manifest, video_pacing, video_genres |
| auto_edit | render, inspect, transcribe, cutaways, automation | video_pacing, search_free_stock_media, video_genres |
| clip_shorts | render, inspect, transcribe, script, research, automation | discover_viral_outliers, live_data_ads, video_genres |
| audiogram | render, inspect, transcribe, script, stock_video, automation | search_free_stock_media, video_genres |
| code_motion | render, inspect, script, voice, stock_video, frame_capture, automation | generate_code_motion_explainer, run_code_motion_readcheck, video_genres |

## Stages and fallbacks

| Stage | Chain | Fallback |
|---|---|---|
| render (required) | ffmpeg | none |
| inspect | ffprobe | Encoder-based duration probing |
| script | text_primary → text_secondary → text_router → director_cli | Built-in genre director with public reference facts |
| voice | voice_neural → voice_cli → voice_system | Captioned cut with a music bed and no narration |
| ai_visuals | image_broll → image_secondary → image_diffusion | Topic-matched stock footage or a styled motion backdrop |
| stock_video | stock_pexels → stock_pixabay | Styled procedural motion backdrop |
| stock_stills | stock_pexels → stock_unsplash → stock_pixabay → stock_flickr | Styled procedural motion backdrop |
| transcribe | transcribe_hosted → transcribe_primary | Title-based captions |
| cutaways (optional) | stock_pexels → stock_pixabay | Speaker footage only |
| frame_capture (optional) | frame_browser | Fast kinetic scene renderer |
| research (optional) | mcp_live_data | Genre-native hook writing |
| automation (optional) | mcp_studio | Studio web interface |

## Providers

| Provider | Kind | Env names | CLI / MCP |
|---|---|---|---|
| director_cli | cli | ANTIGRAVITY_CLI_BIN, AGY_CLI_PATH | agy |
| text_primary | key | GEMINI_API_KEY, GOOGLE_API_KEY, GEMINI_BROLL_API_KEY |  |
| text_secondary | key | XAI_API_KEY |  |
| text_router | key | OPENROUTER_API_KEY, OPENROUTER_API_KEY_2 |  |
| voice_neural | key | GEMINI_API_KEY, GOOGLE_API_KEY, GEMINI_BROLL_API_KEY |  |
| voice_cli | cli | EDGE_TTS_PATH | edge-tts |
| voice_system | cli | SI_SYSTEM_TTS_PATH | espeak-ng |
| image_broll | key | GEMINI_BROLL_API_KEY, GEMINI_API_KEY, GOOGLE_API_KEY |  |
| image_secondary | key | XAI_API_KEY |  |
| image_diffusion | key | FAL_API_KEY, FAL_KEY |  |
| stock_pexels | key | PEXELS_API_KEY |  |
| stock_pixabay | key | PIXABAY_API_KEY |  |
| stock_unsplash | key | UNSPLASH_ACCESS_KEY, UNSPLASH_API_KEY |  |
| stock_flickr | key | FLICKR_API_KEY, FLICKR_KEY, FLICKR_BACKUP_API_KEY, FLICKR_BACKUP_KEY, FLICKR_API_KEY_2 |  |
| transcribe_hosted | key | FAL_API_KEY, FAL_KEY |  |
| transcribe_primary | key | GEMINI_API_KEY, GOOGLE_API_KEY, GEMINI_BROLL_API_KEY |  |
| ffmpeg | cli | SI_FFMPEG_PATH, FFMPEG_PATH | ffmpeg |
| ffprobe | cli | SI_FFPROBE_PATH, FFPROBE_PATH | ffprobe |
| frame_browser | cli | CHROME_PATH | chromium |
| mcp_studio | mcp | SI_API_KEY, SI_API_TOKEN | imperial-studio |
| mcp_live_data | mcp | SCRAPIER_API_KEY, SI_LIVE_DATA_TOKEN, LIVE_DATA_GATEWAY_TOKEN | live-data-gateway |

## Design

- packages/core/src/videoGenres/catalog.json is the single source of truth, read by the API, CLI and web UI.
- providers.js declares providers, stages and pipelines and runs the per-genre preflight.
- style.js steers the variety engine toward each genre without editing it and builds genre music beds.
- director.js handles text failover, genre briefs and grounded offline scripts.
- transcribe.js, cutaways.js and explainerCards.js add captions, B-roll cutaways and explainer card layouts.
- Readiness: GET /api/studio/video/genres, GET /api/studio/video/genres/readiness, GET /api/admin/video-genres and the admin panel.
- Face-safe overlay placement and topic relevance checks remain in every path.

## Self-audit

- Reference facts now require an exact subject match, so look-alike pages are never narrated. Facts are trimmed at clause boundaries and headlines stop before the verb.
- The animated-doc AI art count was corrected to read aiCapPct as a fraction.
- Offline narration templates were rewritten to read naturally with singular and plural topics.
- The dedicated B-roll vault key is loaded even when the primary AI key is already set.
- Admin vault keys are not shared when PLATFORM_SHARED_AI_KEYS is false.
- CHROME_PATH is now used by the explainer frame renderer, and preflight checks that a browser binary exists.
- Camera-style file names such as IMG_1234 are no longer used as clip topics.
- The CLI director stays the last text fallback because the video planners previously disabled it; set SI_VIDEO_PREFER_CLI=1 to put it first as the failover doctrine lists.

## Samples

Run `node scripts/render-genre-samples.js samples` to render one short sample per tab with local fallbacks.

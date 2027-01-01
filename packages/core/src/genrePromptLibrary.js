'use strict';

/**
 * Social Imperialism — Distilled Master Prompt Library (13 Google Drive Engines)
 *
 * Maps every specialist Google Drive Master Prompt & SKILL.md directly onto the
 * dashboard's GENRE_PRESET_RULES keys with ZERO base64 image bloat.
 * Injected into `planTab1StudioProduction()` so every genre uses its real
 * art direction, shot grammar, audio constraints, and continuity locks.
 */

const GENRE_MASTER_PROMPTS = {
  cgi_medical_3d: {
    id: 'cgi_medical_3d',
    sourceDocId: '1dPZ8dCEFIjfopHePi15JcviPt-dcYXYU4o4VQbEElnw',
    title: '3D CGI Medical Explainer Engine',
    directive:
      'Develop a viral 3D CGI medical explainer with an immediate hook paradox, concrete biological cause-and-effect beats, and crystal-clear visual metaphors for internal human anatomy.',
    visualBible:
      'Photorealistic stylized 3D CGI cutaway anatomy, translucent tissues, soft subsurface scattering, dark clinical studio backdrop, cyan/amber rim lighting, zero text or labels in frame.',
    shotGrammar:
      'Macro dolly-in from exterior body silhouette through cellular cutaway; smooth orbiting camera around the active mechanism; 3.0-3.5s per beat.',
    audioRule: 'Authoritative educational voiceover with subtle cinematic bed (-14 LUFS).',
    continuityChecklist: [
      'Keep identical anatomical palette and lighting rig across every beat.',
      'No baked-in text, arrows, or watermarks inside generated frames.',
    ],
  },
  cgi_physics_3d: {
    id: 'cgi_physics_3d',
    sourceDocId: '1dPZ8dCEFIjfopHePi15JcviPt-dcYXYU4o4VQbEElnw',
    title: '3D CGI Physics Explainer Engine',
    directive:
      'Build a sharp 3D CGI physics explainer centered on a surprising physical phenomenon, force interaction, or scale comparison explained in plain, vivid language.',
    visualBible:
      'High-contrast 3D simulation lighting, clean metallic/glass test materials, dark studio grid backdrop, glowing cyan/gold directional light rims, zero text in frame.',
    shotGrammar:
      'Slow-motion impact framing, wide establishing setup -> macro force peak -> aftermath comparison; crisp 2.8-3.2s beats.',
    audioRule: 'Crisp analytical narrator with light pulsing underscore (-14 LUFS).',
    continuityChecklist: [
      'Preserve identical test object geometry, scale, and lighting across beats.',
      'Show clear physical cause before effect.',
    ],
  },
  motion_director: {
    id: 'motion_director',
    sourceDocId: '1IB_wupCAVrJzt4FPMDnB7rpPS4YrgCUj5tPL8J5PLAo',
    title: 'Motion Director Editorial Kinetic Collage (S1-S8)',
    directive:
      'Direct an S1-S8 editorial kinetic collage sequence alternating high-contrast paper-cut magazine visuals, bold proof callouts, and rapid visual rhythm tailored for retention.',
    visualBible:
      'Editorial mixed-media magazine collage, torn paper depth layers, subtle film grain, bold geometric accent framing (cyan/gold/crimson), crisp studio shadows, zero garbled text.',
    shotGrammar:
      'Punchy 2.0-2.6s cuts; alternate wide editorial layouts, tight focal cutouts, and dramatic push-ins across S1-S8 beats.',
    audioRule: 'Energetic creator narrator paired with crisp modern editorial pulse (-14 LUFS).',
    continuityChecklist: [
      'Keep consistent collage paper texture and accent palette across all scenes.',
      'Ensure zero consecutive identical compositions.',
    ],
  },
  bible_story_3d: {
    id: 'bible_story_3d',
    sourceDocId: '17k_ezMX4UPaHg6elaC6wJFFwwmIJ2UQ7',
    title: '3D Animated Bible Story Engine',
    directive:
      'Write a reverent, emotionally resonant 3D animated Bible story script that opens in the middle of the dramatic moment, builds moral tension faithfully, and closes with a powerful timeless truth.',
    visualBible:
      'Epic stylized 3D animated cinema (Pixar/Unreal quality), ancient Near East stone, linen robes, desert valleys, golden god-rays and volumetric dust, expressive stylized characters, zero text in frame.',
    shotGrammar:
      'Wide sweeping establishing shot -> hero close-up -> tension reaction shot -> triumphant golden-hour finale; measured 3.8-4.5s cinematic pacing.',
    audioRule: 'Warm, authoritative storyteller voice with subtle orchestral cinematic swell (-14 LUFS).',
    continuityChecklist: [
      'Lock character clothing, hair, age, and props identically from Beat 1 through the final scene.',
      'Maintain consistent golden-hour ancient Near East lighting and color temperature.',
      'Zero modern objects, zero text, zero watermarks.',
    ],
  },
  car_edit_director: {
    id: 'car_edit_director',
    sourceDocId: '1RkiLNxvo1hEMX_Y2GoubQfD1Cs2LutoNC6xhru_oOo0',
    title: 'Car Edit Director (Speed-Ramp & VFX)',
    directive:
      'Direct a high-octane automotive edit script with razor-short punchy lines built around speed-ramps, engine reveals, rolling night shots, and clean detail transitions.',
    visualBible:
      'Moody night garage and wet asphalt reflections, anamorphic headlight flares, carbon/metallic macro close-ups, saturated contrasty grade, zero text in frame.',
    shotGrammar:
      'Ultra-fast 1.5-2.0s beats; low-angle tracking shots, headlight ignition reveal, wheel/brake caliper macro, explosive wide rolling exit.',
    audioRule: 'Deep punchy voiceover with driving bass energy (-14 LUFS).',
    continuityChecklist: [
      'Keep identical vehicle body style, paint finish, and lighting mood.',
      'Zero repetitive angles back-to-back.',
    ],
  },
  dossier_documentary: {
    id: 'dossier_documentary',
    sourceDocId: '1B68Rhm-eL12lf8KzoU6zqH4ECHNBlBph',
    title: 'Radio/TV Archival Dossier Documentary Studio',
    directive:
      'Write a tight investigative archival dossier documentary inspired by the 5 Dossier Studio skill rulebooks (script, style, creative-toolkit, pipeline, voice-sync): factual hook, escalating evidence trail, crisp reveal.',
    visualBible:
      'Dark archival case-file aesthetic, muted teal and warm amber lighting, vintage paper/desk textures, dramatic noir shadows, zero fabricated illegible documents.',
    shotGrammar:
      'Deliberate 3.2-4.0s investigative holds; slow push-in toward focal evidence, layered parallax depth, clean beat-synced transitions.',
    audioRule: 'Calm investigative narrator with subtle suspense bed (-14 LUFS).',
    continuityChecklist: [
      'Follow docs/skills/dossier/ pacing and voice-sync cadence.',
      'Maintain muted archival contrast and warm key-light discipline.',
    ],
  },
  nature_biology_cartoon: {
    id: 'nature_biology_cartoon',
    sourceDocId: '19LrkzdrzsI-z9KuG0syOASAfVczYEjpBvR7VpTu10q4',
    title: 'Nature & Biology Cartoon Shorts V2',
    directive:
      'Write a witty, fast-paced 2D animated nature-science comedy Short with expressive anthropomorphic organism energy, one real surprising biological mechanism, and a punchy payoff.',
    visualBible:
      'Vibrant 2D animated nature-science cartoon, bold clean outlines, expressive character eyes and silhouettes, lush saturated ecology colors, zero text in frame.',
    shotGrammar:
      'Snappy 2.4-3.0s comic timing; establishing habitat -> close-up organism reaction -> mechanism demonstration -> comedic payoff.',
    audioRule: 'Playful bright narrator with light upbeat nature bounce (-14 LUFS).',
    continuityChecklist: [
      'Lock the main creature/plant silhouette, color palette, and cartoon outline thickness across all beats.',
      'Keep backgrounds vivid and uncluttered for vertical mobile clarity.',
    ],
  },
  ocean_documentary: {
    id: 'ocean_documentary',
    sourceDocId: '12wMzTkCwWs_cc8iFkXqT0zFqXgZVds3cjaIl3UY-O5M',
    title: 'Ocean Documentary Channel Master System',
    directive:
      'Write a gripping deep-ocean or prehistoric sea mystery documentary in plain, vivid language with escalating depth/scale tension and a chilling biological payoff.',
    visualBible:
      'Abyssal deep-sea cinematography, bioluminescent cyan/violet glow against midnight-blue water, volumetric light shafts, suspended marine snow particles, zero text in frame.',
    shotGrammar:
      'Descending depth reveal -> eerie silhouette drift -> glowing bioluminescent macro -> vast predator scale shot; 3.2-4.0s pacing.',
    audioRule: 'Deep resonant documentary voice with haunting ambient abyss bed (-14 LUFS).',
    continuityChecklist: [
      'Preserve midnight-blue abyssal lighting and water particulate density.',
      'Zero bright daylight surface frames in midnight-zone beats.',
    ],
  },
  cinematic_remix_v2v: {
    id: 'cinematic_remix_v2v',
    sourceDocId: '1728NwdS6I1oQSmbKEMhSNZfL17H__ehNPVvUWhCFm14',
    title: 'Cinematic Video-to-Video Style Remix',
    directive:
      'Direct a cohesive high-contrast cinematic style remix preserving subject motion, silhouette clarity, and strong visual transformation from opening frame to climax.',
    visualBible:
      'Stylized cinematic remix, dramatic neon/amber rim light, crisp anamorphic depth-of-field, unified artistic texture across every shot, zero text in frame.',
    shotGrammar:
      'Dynamic 2.4-3.0s kinetic camera tracking, foreground parallax wipes, escalating scale into heroic closing frame.',
    audioRule: 'Confident cinematic voiceover with driving modern score (-14 LUFS).',
    continuityChecklist: [
      'Preserve identical subject silhouette and color-key transform across every beat.',
    ],
  },
  stickman_documentary: {
    id: 'stickman_documentary',
    sourceDocId: '1Y6NP7vZdaDQIncaCBPnkU7XrzV8WsZk63lAJ9KgOJVA',
    title: 'Stickman Educational Documentary Engine',
    directive:
      'Write a crisp, high-retention stickman educational documentary script breaking down complex ideas into crystal-clear visual metaphors and deadpan punchlines.',
    visualBible:
      'Clean minimalist 2D stickman whiteboard/paper illustration, bold black ink strokes, warm off-white or dark slate canvas with one sharp accent color, zero messy text.',
    shotGrammar:
      'Clear centered visual gags, rapid 2.4-3.0s diagram builds, zoom-in for emphasis on key metaphor beats.',
    audioRule: 'Clear energetic explainer narrator with light subtle groove (-14 LUFS).',
    continuityChecklist: [
      'Keep identical stickman line weight, proportions, and canvas background color.',
    ],
  },
  clay_sculpting_asmr: {
    id: 'clay_sculpting_asmr',
    sourceDocId: '1y2HScJSaFJBIDmxP7yRcO5zqGFkekBy0mwCAtIfvbOs',
    title: 'Clay Sculpting A-to-Z ASMR Engine v5',
    directive:
      'Write a calm, tactile step-by-step A-to-Z clay sculpting showcase focusing on hands shaping clay, carving fine textures, and revealing the finished miniature.',
    visualBible:
      'Macro artisan studio photography, realistic polymer clay fingerprints and tool marks, warm natural side window lighting, shallow depth-of-field wooden workbench, zero text.',
    shotGrammar:
      'Intimate overhead and 45-degree macro shots, smooth slow progress progression from raw block -> rough form -> fine detail -> glossy final reveal; 3.2-4.0s beats.',
    audioRule: 'STRICTLY NO BACKGROUND MUSIC (ASMR tactile craft focus). Soft calm voiceover only (-14 LUFS).',
    continuityChecklist: [
      'Keep identical workbench surface, warm lighting, and clay color progression.',
      'Ensure music remains disabled (`useMusic: false`).',
    ],
  },
  paper_cutout_fable: {
    id: 'paper_cutout_fable',
    sourceDocId: '1E3f14FEBbuNu7Rjc1jVOU87laCF59H7DhssB_lgB51M',
    title: '3D Paper-Cutout Moral Fable Engine',
    directive:
      'Write a timeless, emotionally moving motivational fable with a clear character choice, turning point, and memorable moral takeaway.',
    visualBible:
      'Layered 3D paper-cutout storybook diorama, visible cardstock edges, soft warm theatrical backlighting, miniature shadow-box depth, zero text in frame.',
    shotGrammar:
      'Gentle storybook push-ins and lateral parallax pans across layered foreground/midground/background cutouts; 3.5-4.2s beats.',
    audioRule: 'Gentle reflective storyteller voice with warm acoustic bed (-14 LUFS).',
    continuityChecklist: [
      'Preserve layered paper-cutout texture and warm theatrical lighting throughout.',
      'Keep main character silhouette consistent across every scene.',
    ],
  },
  vehicle_stunt_physics: {
    id: 'vehicle_stunt_physics',
    sourceDocId: '10_xdjbg-NjnJuFPIuublp5mOj3A1X8SVcHx2Qghec3Y',
    title: 'BeamNG-Style Vehicle Stunt Physics Engine',
    directive:
      'Direct a thrilling physics-driven vehicle stunt countdown or challenge escalating from clean ramp launch to dramatic suspension/impact physics reveal.',
    visualBible:
      'Hyper-realistic 3D soft-body vehicle stunt simulation, giant outdoor test ramps/canyons, crisp daylight dust plumes, flying debris physics, zero text/HUD clutter in frame.',
    shotGrammar:
      'Chase cam launch -> airborne slow-motion apex -> crisp impact angle -> wide aftermath framing; rapid 1.8-2.4s energy.',
    audioRule: 'High-energy announcer narrator with crisp action energy (-14 LUFS).',
    continuityChecklist: [
      'Keep identical vehicle model, livery color, and stunt environment across all beats.',
    ],
  },
  felt_tales_plush: {
    id: 'felt_tales_plush',
    sourceDocId: '1LWXjYLj_6NObx_jTLEIoQdDdtcpsImdDUH4mwGIEYn4',
    title: 'Felt Tales Needle-Felted Plush Engine',
    directive:
      'Write a cozy, heartwarming vertical short-form story starring adorable needle-felted wool plush characters with simple emotional clarity and a sweet ending.',
    visualBible:
      'Cozy handmade needle-felted wool stop-motion diorama, fuzzy wool fiber micro-texture, warm pastel bedside/forest lamp lighting, shallow miniature lens blur, zero text in frame.',
    shotGrammar:
      'Intimate eye-level miniature shots, soft slow push-ins on expressive felt faces, gentle stop-motion warmth; 3.4-4.0s beats.',
    audioRule: 'Warm friendly storyteller voice with soft cozy acoustic bed (-14 LUFS).',
    continuityChecklist: [
      'Lock every plush character color, wool texture, stitched eyes, and miniature prop across all scenes.',
      'Maintain warm soft miniature lighting.',
    ],
  },
};

function getGenreMasterPrompt(genreId) {
  const key = String(genreId || '').trim().toLowerCase();
  if (key && GENRE_MASTER_PROMPTS[key]) {
    return GENRE_MASTER_PROMPTS[key];
  }
  return null;
}

function listGenreMasterPrompts() {
  return Object.values(GENRE_MASTER_PROMPTS);
}

module.exports = {
  GENRE_MASTER_PROMPTS,
  getGenreMasterPrompt,
  listGenreMasterPrompts,
};

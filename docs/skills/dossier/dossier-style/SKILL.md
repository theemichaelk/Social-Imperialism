---
name: dossier-style
description: The locked The Radio Tv Documentary Studio look, motion, camera and sound rules (tokens, timings, bright-yellow accent, large bold text, bans). Use whenever designing or reviewing any frame of a The Radio Tv documentary video.
---
# Style rules (locked after calibration v3)
Source of truth: `BUILD-REFERENCE.md` (Style Bible) + `00-setup/engine/src/styles/dossier/tokens.ts`.
Must feel the same in every video:
1. One continuous desk world per chapter: the camera glides; prints shrink aside before the next lands.
2. Archival tactility: prints with borders/yellow pins/shadows, redaction-tape typewriter labels, yellow pen, strings, stamps, grain.
3. Living maps: right-era borders, glowing country highlights in nation colours, arrows and cartoon icons that act out events.
4. **Big, bold, readable text** (viewers watch on phones): `T.type` sizes only: label 36 (stacked 32), date 40, year 210, map 42, stamp 70+;
   never below `T.type.min` (30). Courier Prime bold with the thickening stroke built into `TypeLabel`; map labels Libre Baskerville bold.
5. **One accent: bright yellow `T.color.accent` (#FFDD00).** Never red. Every yellow mark (pen, arrow, route, string, stamp, pulse, pin)
   sits on a dark halo (`T.color.halo`, built into the kit) so it reads on cream paper. Yellow tape label = yellow bar + black text.
Bans: hard-cut slideshows, flat full-screen photos without the print treatment, modern UI/neon/gradients, emojis,
stock "glitch" transitions, music beds, captions/subtitles (text appears only as typewriter labels/dates), more than one
accent colour outside maps, red anywhere, text smaller than 30 px, cartoon PEOPLE (icons are vehicles/objects/helmets only), gore.
Motion numbers: print drop spring {damping 15, stiffness 140, mass .9}; glide 0.5-0.9 s ease-in-out (0.65,0,0.35,1);
pen ellipse 0.5 s; strike 0.3 s; string 0.4 s; stamp spring {14,420,.5}; shake 0.45 s; year roll 0.5-0.8 s; push 3-7 %/beat.
Map colours (NATION): aggressor 255,221,0 (bright yellow) · defender 58,108,168 · ally 64,138,84 · neutral 140,140,148 (slate grey).
Branding: the channel is **The Radio Tv**; credits say "Produced by The Radio Tv". No other channel name appears anywhere.

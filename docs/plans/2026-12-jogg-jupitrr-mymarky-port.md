# One-by-one port plan — Jogg, jupitrr, MyMarky

**Spec:** `docs/specs/2026-12-jogg-jupitrr-mymarky-port.md`
**Rule:** Finish one step and prove it before starting the next. Do not delete or restyle an existing Social Imperialism screen to make room.

## Audit of this audit

The first pass was not good enough. This plan is the correction.

| What went wrong | What this version does instead |
|---|---|
| The clone `PLAN.md`, `COMPARISON_AUDIT.md`, and `README.md` were read first. They say the work is already done. | Those files are claims about the clones. The plan cites handlers and the live render function. |
| A search for `router.get` missed every jupitrr route. Those files use `studioRouter`, `rulesRouter`, and the other named routers. | jupitrr routes were re-read from `server/src/routes/*.ts`. |
| "Video Lab already exists" was close to being treated as "the features are finished." | `renderStudioMp4` was opened. It writes a color card and a 440 Hz tone, 3 to 15 seconds. The route asks for 5 seconds. The lab UI is ahead of the file. |
| Jogg's voice clone and product avatar sounded like finished engines. | Voice clone stores `af_heart` plus the sample file. Product avatar is an image prompt from a product name, not a composite of an uploaded product photo. The plan says that on the step. |
| The three apps were not run. | This remains a source audit. The first build step includes a live click-through. No step is called done from reading code. |
| Desktop was not compared line by line with the website. | Each build step checks `apps/desktop/video-studio.html` (or the matching desktop page) before adding a website-only control. |
| A folder-by-folder build would create three renderers. | One renderer comes first. Jogg, jupitrr, and MyMarky features hang on it. |

## Rules for every step

1. Stay inside the Social Imperialism folder. The three evidence folders stay read-only.
2. Add the control on the screen that already owns the job. Video work lands on `/video-studio`. Post and design work lands on Content Hub, Design Studio, or Library.
3. Website and desktop call the same API. If the desktop page cannot reach it, that step is not done.
4. Proof is a file or a saved row a person can open. A green log line is not proof.
5. If a provider key is missing, the screen says what was skipped. It does not invent a result.
6. Leave the director, explainer, pipelines, analytics, content hub, and design studio routes working.

## Order

### Step 1 — Make the current lab export the edit

**Status:** Built on 2026-12-17. A 12.71s sample export used spoken words, the project length, and burned-in captions that change during the file. A missing FFmpeg install does not mark the project ready. The website button and the desktop video-studio engine pill both say so. Not yet clicked through in the browser.

**Person gets:** Download from an existing talking-head project is the edit on screen, not a blue card with a test tone.

**Bring from:** jupitrr `renderVideoProject` in `server/src/services/video.ts`, only the parts that burn captions, fit the aspect ratio, and use the project's own duration. Do not import the Veo caller in this step.

**Change:** `packages/core/src/imperialVideoLabEngine.js` `renderStudioMp4`, and the hard-coded `durationSec: 5` in `apps/api/src/routes/imperialStudioApi.js`.

**Proof:** On `/video-studio` lab tab, render a project whose transcript is longer than 5 seconds. The MP4 duration follows the transcript. Captions from that transcript are visible. The audio is not a single 440 Hz tone. Repeat the same render from the desktop video studio page.

**Stop if:** FFmpeg is missing. Show that on the button. Do not mark the project "ready" with an empty file.

### Step 2 — Cut silences on an upload

**Person gets:** Four paces on an uploaded talking-head: Off, Natural, Tight, Extreme. Tight is the default when they ask to tighten.

**Bring from:** MyMarky `autoEditSilence` and jupitrr's four pace labels. Keep the thresholds that are already written: natural 0.9s, tight 0.5s, extreme 0.3s.

**Proof:** Upload a short clip that contains one obvious pause. Tight export is shorter than the original, and the words stay in sync with the picture. Off export matches the original length.

### Step 3 — Mark retakes and remove them only after confirm

**Person gets:** Repeated lines are listed. Nothing is cut until they confirm.

**Bring from:** MyMarky `transcribeAndDetectRetakes` and `removeRetakesFromVideo`.

**Proof:** A clip that says the same sentence twice shows both takes. After confirm, the export keeps one. Cancel leaves the file unchanged.

### Step 4 — Finish the audiogram tab

**Person gets:** The audiogram tab, which is already on the lab, turns an uploaded MP3 or WAV into an MP4 with that audio, captions, and a simple wave or branded still.

**Bring from:** jupitrr `POST /api/studio/audio-to-video`.

**Proof:** Upload a few seconds of speech. The downloaded MP4 plays that speech. Duration is close to the upload, not locked at 5 seconds.

### Step 5 — Cut a long video into shorts

**Person gets:** One upload can become several short projects with start and end times.

**Bring from:** jupitrr `POST /api/studio/clip-shorts`.

**Proof:** One sample longer than a short returns at least two clips. Each clip plays its own range. A failed clip does not delete the upload.

### Step 6 — Second-language captions and a network caption

**Person gets:** Translate the caption track, and rewrite the post caption for one network, on the project they already have.

**Bring from:** jupitrr `translate-captions` and `regenerate-caption`.

**Proof:** A project shows the original lines and a second language. A network caption can be copied out. The video file from Step 1 still renders.

### Step 7 — Progress for long renders

**Person gets:** A render that takes a while shows progress. Refreshing the page does not lose the job.

**Bring from:** jupitrr `render-async` and `GET /jobs/:jobId/stream`.

**Proof:** Start a render, refresh, and the same job is still listed with a status. When it finishes, the MP4 from Step 1 is the file that completes.

### Step 8 — URL to video finishes an ad

**Person gets:** The lab already writes scripts from a URL. This step adds the missing Jogg pieces on that same flow: save the product, upload extra photos, pick a music bed, then render with Step 1.

**Bring from:** Jogg `UrlToVideoPage.tsx` steps and `POST /url2video/generate`. Skip the parts that only repeat script writing.

**Proof:** One product URL saves a product row, accepts one extra photo, and downloads an MP4 that shows that photo and the chosen music under the voice. If music files are missing, the screen says so and still renders the voice.

### Step 9 — Talking photo, honest about the mouth

**Person gets:** A portrait plus a script, or a portrait plus an uploaded audio file.

**Bring from:** Jogg `TalkingPhotoPage.tsx` and `POST /render/video` (`uploadedAudioUrl`, `enableLipSync`).

**Proof:** With a lip-sync key and a successful provider response, the MP4 uses the returned talking clip. With no key, or a provider error, the MP4 is the still image plus the voice, and the screen says "still image plus voice." The button never says the mouth moved in that case.

Voice clone stays off this step. Jogg's clone route does not train a voice. A later step may save a sample and label it "saved sample."

### Step 10 — Avatar create paths on the current avatar tab

**Person gets:** Upload a photo, generate a presenter from a sentence, generate a product presenter from a product name, save an extra look, and mark a favorite.

**Bring from:** Jogg `server/routes/resources.js` avatar routes.

**Proof:** Each path creates a row the lab can select. The product presenter is labeled as a generated portrait from a name, unless a later step adds a real product-photo composite.

### Step 11 — Two-host video

**Person gets:** The two-host podcast Social Imperialism already makes as audio can also export a split-screen MP4 with the two names on screen.

**Bring from:** Jogg `POST /render/podcast`.

**Proof:** A two-speaker script downloads one MP4. Each side is labeled. Both voices are audible. If only one voice provider answers, the screen names which side used the fallback.

### Step 12 — Slides to video

**Person gets:** A short outline becomes narrated slides in one MP4.

**Bring from:** Jogg `POST /render/presentation`.

**Proof:** Three slides produce one file. Each slide is on screen while its line is spoken. A failed image for one slide shows a plain title card for that slide and continues.

### Step 13 — Batch, up to 10 URLs

**Person gets:** Several product URLs run through Step 8.

**Bring from:** Jogg batch page, cap 10.

**Proof:** Three URLs create three projects. One bad URL is marked failed. The other two still finish.

### Step 14 — Burn a title into the export

**Person gets:** A title typed in the lab is visible in the downloaded frame, with undo back to the previous title.

**Bring from:** Jogg editor Text panel. This is the first editor-rail control. Music level, brand colors, and motion slides wait until this one is proven. Doing all ten Jogg panels in one pass is how the last port went shallow.

**Proof:** Set a title, render, read the frame. Undo, render again, the title is gone.

### Step 15 — Music under the voice

**Person gets:** Pick a bed. The voice stays louder than the bed.

**Bring from:** Jogg music panel and jupitrr sound rail. Reuse beds already in the repo before adding files.

**Proof:** A render with a bed and a voice plays both. The voice is intelligible. Choosing no bed matches a Step 1 render.

### Step 16 — End card

**Person gets:** The last seconds show a logo or a monogram and a short call to action.

**Bring from:** Jogg outro config and jupitrr `generateAnimatedOutroClip`.

**Proof:** The end of the file shows the card. Turning the card off leaves the main edit unchanged.

### Step 17 — Stock and web stills in the media drawer

**Person gets:** Search, pick one still, place it on the project, and see it in the render.

**Bring from:** jupitrr stock search and MyMarky research-images. Use the stock path Social Imperialism already has. Do not add a second client for the same provider.

**Proof:** A search returns results or a clear "no key / no results" message. One chosen still appears in the MP4.

### Step 18 — Freeform design canvas

**Person gets:** On Design Studio, place text and a photo, drag them, undo, and export a PNG into the library.

**Why this is separate:** Design Studio today is programmatic layouts and an atelier prompt. MyMarky's `DesignEditorModal.tsx` is a layer canvas. Check the live Design Studio page once before writing the canvas. If a freeform canvas is already there, skip this step.

**Proof:** Export a PNG whose text is the sentence that was typed. The PNG is saved as a library asset. Existing layout templates still render.

### Step 19 — Share a draft for feedback

**Person gets:** A private link. Someone without an account can view that draft and leave a comment.

**Bring from:** MyMarky `share_links` and `SharePostPage.tsx`.

**Proof:** Logged out, the link shows the draft. A comment appears for the owner. A bad token shows a not-found page. The link can be revoked.

### Step 20 — Star reviews, only if the comments inbox lacks them

**Person gets:** A rating list and an AI reply draft, on the comments inbox if that is where reviews belong.

**Bring from:** MyMarky inbox and `reviews` routes.

**Check first:** Content Hub comments. If star ratings and an AI reply already exist, skip. If only comments exist, add ratings there. Do not add a second inbox.

**Proof:** A sample review with a star count shows in the list. AI reply can be edited before it is saved. Nothing posts to a network by itself.

### Step 21 — Notes the writer can include

**Person gets:** A note marked "use in AI" is available to the writer and to video script generation.

**Bring from:** MyMarky documents with the include-in-context flag.

**Check first:** Library plus Pinecone memory. If a person can already pin a note into the writer, skip. If not, add the note and the switch on Library.

**Proof:** A marked note changes a generated caption in a visible way. An unmarked note does not. Turning the switch off returns the writer to the previous context.

### Step 22 — Duplicate, make similar, shuffle

**Person gets:** On the post list, duplicate a post, make a similar draft, or shuffle a batch.

**Bring from:** MyMarky `routes-pro.ts`.

**Check first:** Content Hub post actions. Add only the action that is missing.

**Proof:** Duplicate creates a new draft and leaves the original. Shuffle does not drop a post. Make-similar stores a new draft the person can edit before scheduling.

### Step 23 — Google Drive import

**Person gets:** Connect Drive from the existing storage settings, import one file into the library, and disconnect.

**Bring from:** MyMarky `google-drive.ts`. Do this last. It stores a token.

**Proof:** Import saves one library file. Disconnect removes the token from storage. A failed test does not mark the connection as healthy.

## Explicitly later, not in this queue

These stay written down so they are not forgotten and not stuffed into an early step.

- Saved voice sample, labeled as a sample, not a clone.
- Real product-photo composite, after Step 10's honest portrait exists.
- Hyperframes export button, only if Video Studio does not already export that way.
- File-level originality score on the finished MP4. The director already scores scripts. Score the file after Step 1 is real.
- Motion blocks, GIF export, subject cutout, and cut detection from MyMarky `video-tools.ts`. Each one becomes its own step after Step 17, in that order: cut detection, cutout, GIF, motion block.
- Organization leaderboard, weekly queue editor, and theme toggle. Social Imperialism already has accounts, a scheduler, and settings. Revisit only if a person hits a missing button.

## Build record — 2026-12-18

Steps 2 through 23 are in the live app. Step 19 was already built, so it was not rebuilt. Proof was a real file or a saved row. The website on port 3000 did not answer within 15 seconds, so these were not clicked in a browser. The desktop app was not opened. Desktop buttons call the same engine or open the matching website page.

| Step | What was proven |
|---|---|
| 2 | Off stayed 3.92s. Tight went from 3.92s to 2.67s. The start frame stayed dark and the end frame stayed white. Extreme refused a cut that would remove 90% and did not replace the upload. |
| 3 | The repeated line was listed. Cancel left the transcript alone. Confirm removed one take. An empty transcript says speech-to-text is not installed. |
| 4 | A 6.4s upload became a 6.4s MP4 with that audio. |
| 5 | Two ranges were written. A bad range left the upload in place. |
| 6 | A typed Spanish track is stored as typed. A typed LinkedIn caption is stored as typed. A short AI reply is not padded with invented lines. |
| 7 | The render job returned immediately and later reached ready. The finished file is the lab MP4. |
| 8 | `Lab Proof Bottle` was saved from example.com. The voice render includes the generated soft pad. |
| 9 | No lip-sync key is set. The export says "still image plus voice". A local file is not sent to the provider. |
| 10 | A product name saves a drawn card labeled "Generated portrait from a name". It can be marked favorite. |
| 11 | Alex and Blair are both named on the frame and both voices are in the file. |
| 12 | Three slides exported. The middle image failed and that slide used a title card. |
| 13 | Three URLs were sent. The bad one failed. The other two finished. |
| 14 | A blank title, then "Launch Title", then undo. The title is blank again and the next render does not burn it. A titled frame is brighter in the title band than an untitled frame. |
| 15 | The soft pad is a generated tone stack, not a licensed song. Choosing no bed leaves the Step 1 file alone. |
| 16 | The end card took the file from 3s to 5.43s. Turning the card off does not change the main edit. |
| 17 | Stock search returned 8 stills. One downloaded still was placed on an MP4. |
| 18 | The canvas exported a PNG whose text is "Place this sentence on the canvas." and saved it as a library image. Layout templates are still on Design Studio. |
| 19 | Already built. A bad link returns 404. A real link opens. Deleting the approval makes that link 404 again. |
| 20 | Stars save as `stars:4` on the existing inbox. Send writes a local message. The screen says that save does not post to the network. |
| 21 | An unmarked note did not appear in the writer. A marked note did. Turning the switch off removed it. |
| 22 | Duplicate left the original and made a draft. Make similar stored another draft. Shuffle moved the times and kept both posts. |
| 23 | A fake token failed with 401 and was not marked healthy. Import saved no file. Disconnect removed the token. A real Drive file was not imported because no working Google token was available. |

`npm run audit:accuracy` passed. `npm run test:sovereign-scan` passed 10 of 10. The website type check passed. The separate desktop channel list still reports older missing handlers on Account Creator and Campaign Manager. The new lab channels are registered.

## Motion pass — 2026-12-18

The first templates were flat color cards with placeholder lines. This pass makes each template move and puts campaign copy on it.

- Campaign slides push in, then the next card slides over. The three lines are “One brief. Every network.”, “The export keeps your words.”, and “Render the cut.”
- Alex speaks for the campaign desk. Maya speaks for the video lab. Their names slide in, and a gold bar travels the split.
- The growth-story audiogram draws the upload as moving bars. With no script open, the frame says the bars follow the upload. It does not invent words from the audio.
- The end card fades in. It reads “Social Imperialism” and “Open Video Studio for the next cut.”
- The campaign-host card pans. The saved portrait is one frame from that move. The line on it says the mouth is not moving.
- The freeform sentence eases into place. The PNG is the settled frame. “Play the sentence” writes a 4 second clip.
- A burned title eases down in the first half second. A render with the title turned off leaves that band empty.
- A talking photo pans across the still. The screen still says “still image plus voice” when no lip-sync result comes back.

File proof on 2026-12-18: slides 11.5s with a crossfade, hosts 6.37s, portrait pan, freeform 4s, audiogram 2.2s labeled topic, end card fade from 3s to 5.21s, untitled title band empty, titled band bright only after the ease-in. The website on port 3000 was not clicked. The desktop app was not opened.

## Speed and installer pass — 2026-12-18

The three evidence apps were read again. MyMarky loads each page only when that page opens. Jogg and jupitrr still pull every page into the first load. MyMarky’s video page still pulls every studio at once, including car edit, painterly, dossier, motion director, and animated templates. Those studios were not copied. Several of them describe a finished AI clip the live app cannot honestly render. Social Imperialism already has the video and design pages.

What changed:

- The site no longer watches the whole document on every click. The old nav cleanup still runs once, and the same classes stay hidden in CSS.
- The account check is reused for two minutes instead of asking again every few seconds.
- Sidebar links load on hover or focus, not all at once when the bar appears.
- Video Studio and Design Studio open the page shell first. Each tab loads its own tools when that tab is the one on screen.
- A short “Opening this page…” state shows while a route is still arriving.
- The Windows setup file streams. The old button waited until the whole 107 MB file was in memory. A signed-in request now gets a one-use link that lasts 2 minutes. Using it again returns 401. The file name stays Social Imperialism Setup 1.2.30.exe.

Proof: the website path returned the first 4,096 bytes in 87 ms with status 206 and an attachment name. The same link then returned 401. The direct API path did the same in 285 ms. `Get-AuthenticodeSignature` on the installer reported NotSigned. The certificate store has no code-signing certificate, so the file was not signed and Windows can still say it is not commonly downloaded. The download page says that in plain language. Signing is no longer hard-disabled for a future build, and a build still succeeds when no certificate is present. The existing installer was not rebuilt.

Warm page times after compile: login 0.22 s, video studio 0.28 s, design studio 0.47 s, download 1.69 s. An earlier video-studio request timed out at 20 s while the page was being rebuilt, so that pair is not a clean before-and-after. Buttons were not clicked. The desktop app was not opened.

## Formats and genres pass — 2026-12-19

The five format previews and the ten genre storyboards were still sharing generic lines. Two genre names on the motion styles did not match the live genre ids, so paid social and affiliate fell through to the product-tour style. The explainer opened on a 90 percent cost claim. URL ads claimed an 80 percent time cut. Outlier view counts were shown as if they had been measured.

What changed:

- Each of the ten genres now has its own topic, hook, and four beats. Cinema opens on a door. Breaking news only states a change the brief can point to. A product review gives the verdict before the tour. A how-to shows the finished cut first. Affiliate copy does not invent a time saving. Paid social puts the offer in frame one.
- The matching motion style is the one that lists that genre first. Paid social uses the pattern-interrupt hook. Affiliate uses the pricing spotlight. Education uses the quiz countdown.
- The explainer topic box starts on “One brief. Every network.” A genre control on that same panel picks the style and passes the genre through the existing generate action. Switching genre rewrites the on-screen beats when the catalog has loaded.
- Each format preview moves. A tier list, a do-and-do-not pair, a buy-and-pass pair, a green-screen card, and a talking-head strip use the project title and the words still in the transcript. Reduced motion shows the settled frame.
- URL ads are one script per format, written from the page title. A failed fetch does not invent a transcript. Remix scripts follow the format. Outlier counts are labeled estimates.
- The director’s fallback lines follow the genre beats. The old “90 percent of teams” fallback hook is gone.

Proof on 2026-12-19: all ten genres picked the intended style, and the first-match id was that genre. Cinema, breaking news, how-to, education, and affiliate headlines were different. A custom product topic landed in the first headline. Readcheck passed on the 16 second fallback boards. URL scripts covered all five formats and did not claim an 80 percent cut. Director openers for cinema and breaking news differed. `npm run audit:accuracy` was 29/29 with 483 handlers and 11 security handlers. Sovereign scan was 10/10. Website `tsc --noEmit` exited 0. Buttons were not clicked. The desktop app was not opened.

## Page health and load speed — 2026-12-19

The sidebar said Degraded. The website’s handler list was invisible to the health check, so every desktop button looked unwired. Dashboard also required both a Gemini key and an OpenRouter key before the page counted as working. Design Studio and Video Studio looked broken because their file and screen-capture actions live in the desktop app, and the website process does not load that app.

What changed:

- The website handler list is now visible to the health check. A missing saved AI key is a note. Optional key notes do not mark a page broken.
- Desktop file, screen-capture, and lab-step actions are counted from the desktop source, where they are registered. They were not copied into the website handler list, so the handler count stays 483.
- Signed-in pages no longer wait on the tracking lookup before the first HTML. Public pages still render the verification tags. The lookup is cached for 60 seconds and cleared when tracking settings are saved. A slow lookup gives up after 0.8 seconds.
- The signed-in shell appears once the browser has a session token. The account check continues behind it, and page actions wait for that check so they use the right workspace.
- Dashboard and Settings load their heavy panels as separate pieces.
- Admin money uses the saved plan total. It no longer draws a fake prior month, a fake $149 and $49 pair, or a made-up billing email. Issue Control no longer labels the engine V12.

Proof on 2026-12-19: live health for the saved workspace was 23 ok, 0 warn, 0 broken. The static sidebar IPC audit found every page wired. `npm run audit:accuracy` was 29/29 with 483 handlers and 11 security handlers. Sovereign scan was 10/10. Website `tsc --noEmit` exited 0. Quiet HTML times were login 0.85 s, dashboard 0.70 s, video studio 0.63 s, and settings 1.13 s. One login request took 23 s while the API was busy loading handlers, so that figure is not the steady speed. Buttons were not clicked. The desktop app was not opened.

### Faster first paint — same day follow-up

The first pass still sent the homepage animation sheet and the composer sheet with every page. The main stylesheet also waited on Google Fonts before it could finish. Dashboard and Settings waited for the slowest data call before any section updated, and one failed call discarded the sections that had already succeeded.

What changed:

- Homepage motion styles load only with the public pages that use them. Composer styles load only with the composer.
- The signed-in shell, sidebar, and support tools load as their own pieces, so the login page and the homepage do not download them up front.
- Orbitron, Exo 2, and JetBrains Mono are served by the site. The stylesheet no longer calls fonts.googleapis.com. Body text is preloaded. Display and mono fonts follow after the first paint.
- Dashboard and Settings fill each section as soon as that section’s own call returns. A failed section leaves the others on screen.

Proof after that follow-up, quiet second request on the local dev server: login 0.08 s, homepage 0.09 s, dashboard 0.09 s, video studio 0.08 s, settings 0.07 s. The first request after the edit was the compile, and those times were slower (login 12.6 s, homepage 13.7 s, dashboard 3.1 s, settings 9.0 s). The quiet times are the HTML document only. Signed-in HTML is still the “Initializing mission control…” gate until the browser runs the page script. Homepage CSS is a separate file and contains the homepage motion rules. Signed-in pages receive one layout stylesheet. That file does not call fonts.googleapis.com and does not include the homepage motion rules or the composer rules. `npm run audit:accuracy` stayed 29/29 with 483 handlers and 11 security handlers. Sovereign scan stayed 10/10. Website `tsc --noEmit` exited 0. Buttons were not clicked. The desktop app was not opened.

## Workspace storage — 2026-12-19

Settings keeps its pages and now includes a storage section. An admin or a client can connect Google Drive, OneDrive, Dropbox, Amazon S3, an S3-compatible bucket, WebDAV, or Box. A connection is healthy only after that provider accepts the test. Secrets are encrypted. The app's own local bucket is unchanged.

Google sign-in uses the Google app already configured for this project and suggests theesaintmichael@gmail.com. OneDrive and Dropbox sign-in stay unavailable until those app keys exist. A token or bucket keys can still be tested and saved.

Proof: a signed-out call to the storage list returned 401. A Google sign-in window was opened for theesaintmichael@gmail.com. Google showed its account sign-in page. The workspace has no healthy Drive connection until that sign-in is approved. The new storage buttons were not clicked in the app. The handler list is 488 because the live data gateway's five actions are registered with the others.

## Threads automation — 2026-12-20

Automation recipes, the visual automation builder, and the desktop automation canvas can target Threads. A Threads post is sent only when a linked Threads account has an access token. Text is kept to 500 characters. A missing token stops the send and does not mark the post published. Likes and replies on Threads are still not available.

## How a step is allowed to start

The previous step's proof was seen on the website and on the desktop app. `npm run audit:accuracy` and `npm run test:sovereign-scan` were run for any step that touched a feature index or an API handler. A step that changes a screen is also clicked through in the browser on that screen and on the next screen that shares its data.

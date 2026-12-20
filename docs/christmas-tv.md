# Christmas TV 2026

The main site's holiday window runs from December 19 through December 26, 2026 (UTC+8). The frontend and the event table both enforce the window. Memorial mode takes priority. The homepage replaces its normal opening and floating Season 1 announcement during the event. The rest of the site gets seasonal colors. Only the homepage gets the viewport-wide CRT layer. Standalone Live World and Live Auction keep their separate shells.

The homepage opens on channel 25. The tree uses the supplied gift scene with Three.js 0.160.0, instanced ornaments, procedural textures, bloom, particle shaders and framed wishes. Browsers without WebGL2 project the same layout using Canvas 2D. Click CH 25 to visit the snow convoy on channel 24. The tape date is decorative. Audio is optional.

When the seasonal homepage becomes visible and the initial login state is ready, it requests camera permission once. Video is processed locally without audio or a visible preview. An open palm scatters the ornaments, movement rotates them, a pinch focuses a wish and a fist gathers the tree. Opening the message board, leaving the scene or hiding the tab stops capture. Use Enable gestures to restart. Manual controls remain available when access is refused. Open three wishes to light the star, and continue opening wishes without a limit. Once all available wishes have been drawn, they can appear again. Choose a wish and Write a wish open in the page.

On CH 25, hold both palms together with fingertips up for about a second or select the snowflake (Snowy road). This stops capture. The whole page recedes into a roadside television. A red truck passes before the Click to explore ring opens a bilingual note on Coca-Cola, holiday advertising and seasonal demand. Skip and reduced motion show the truck in a still frame. Replay starts the full sequence. Escape closes the note or returns to CH 25.

The four WebP files for the drive load on demand. The tree finishes gathering and pauses. Inside the television, the homepage uses a fixed 960 × 720 layout. The picture and cabinet follow the same 4:3 projection throughout the pullback, including after rotation. Returning to the tree restores the responsive layout. Two 2D canvases split the road and projected vehicle from the foreground snow. The background is capped at 1.85 megapixels and stops repainting after the drive. The drive itself needs no additional WebGL context.

The four gzip-compressed files in public/christmas-hands are loaded after camera permission is granted. runtime.bin, loader.bin and wasm.bin are the unmodified vision_bundle.mjs, wasm/vision_wasm_internal.js and wasm/vision_wasm_internal.wasm from @mediapipe/tasks-vision 0.10.3. model.bin is [Google's hand landmarker v1](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task), uncompressed SHA-256 fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1. The standalone presentation embeds the four assets and skips the event date restriction. Its local notes remain on the viewer's browser until removed.

## Mile 25

After the truck passes or the viewer skips the drive, browsers with a fine pointer and WebGL2 load the walk scene and its panoramic sky on demand. A hidden canvas draws four warmup frames and measures 18 more at up to 420,000 pixels. The W key appears when median frame time is at most 36 ms and the 80th percentile is at most 47 ms. All measurements stay in memory. The walk collects no device identifiers and never requests the camera. The original story ring remains available regardless of the result.

Press W or click the key to start. Move with WASD, hold Shift to run and turn with the mouse. Drag or use the arrow keys if pointer lock is unavailable. E investigates a nearby object, F switches the flashlight and M controls sound. Escape pauses the game. Select Back to roadside to return to the original scene. The walk uses synthesized sound and subtitles. See the [optional voice script](mile-25-voice.zh-CN.md).

The 2D drive pauses during the walk. Every 75 frames the game evaluates performance again, adjusting resolution up to 1.9 megapixels. Severe slowdowns at the lowest resolution or a lost WebGL context return the viewer to the roadside. Switching tabs pauses play and clears movement input.

## Mobile rendering

Touch-first or narrow views use the same scene and ornament counts with lower tessellation, a smaller bloom pass and a 30 fps target. The tree uses up to 580,000 pixels and may step down once to 340,000 under sustained load. Unfocused cards use thumbnails. The focused card uses the original texture resolution. If the WebGL context is lost, the game switches to the 2D renderer and retains the selected wish and progress. The road background is capped at 620,000 pixels on mobile.

For network previews, serve the page with compression and separate assets. The self-contained HTML is for offline sharing and embeds the gesture model even where the browser cannot grant camera access. The camera needs a secure context. The snowflake and touch controls work without it.

## Storage and operations

- With no Supabase configuration or a confirmed missing holiday RPC on a legacy deployment, the game has built-in wishes and up to 30 local wishes stored on the current browser. A local wish never publishes automatically. It can be removed on the board and is cleared when the app runs outside the event window.
- Shared mode requires the main site's normal reviewed migration release for `supabase/migrations/20261219000000_christmas_tv.sql`. It uses the existing profiles, memorial mode, credential administrator guard, audit log and pg_cron. No release, production database write or new paid service is part of the local preview.
- In Management Center → Platform → Christmas mode, the credential administrator can turn the event off and review up to 30 pending wishes at a time. Active individual accounts can submit one plain-text wish up to 120 characters. The submission RPC returns the stored text, ID and moderation state after writing. On reopening the game, `get_my_christmas_wish()` restores the current member’s receipt. Pending wishes are labeled on the sender’s tree and withheld from the public board. Rejected wishes are omitted. The public board returns the latest 100 approved wishes without account IDs. Hearts are unique per account and wish. Closing the mode hides the feed and disables writes.
- The event closes at midnight on December 27 (UTC+8). The hourly cleanup job deletes the event wishes and cascading hearts on its first run after expiry, then unschedules itself. Administrative audit entries do not contain wish text. Confirm the job is registered and later removed through the authorized release process.
- For local checks, run `pnpm exec vitest run tests/christmas.test.ts tests/management-center.test.ts tests/highway-walk.test.ts`. The SQL test in `tests/sql/christmas-tv.sql` requires a fresh disposable PostgreSQL cluster. It captures and executes the scheduled SQL using a local stand-in for pg_cron. It also exercises the existing memorial-mode fixture, anonymous and member access, review, idempotency, mode priority, feed closure and cleanup.

The original snow convoy image is stored as a compressed WebP. The locally hosted Lobster Latin font comes from @fontsource/lobster 5.3.1 under the SIL Open Font License in `public/images/christmas/LICENSE.txt`.

<details>
<summary>Sky panorama source and generation prompt</summary>

The built-in ImageGen tool generated [mesa.webp](../public/images/christmas/mesa.webp) using the drive's Utah image as a color reference. Sharp encoded the WebP. The road, snow, vegetation and roadside objects render separately in Three.js.

> A seamless extra-wide 360-degree cylindrical panoramic environment texture for an immersive game. Photoreal night photography in snowy Monument Valley, Utah on Christmas Eve, dark midnight blue. Match the attached reference's moody colors and cloud detail. Create an entirely new vista showing ONLY the sky, the complete distant snow streaked red sandstone mesa landscape and a sliver of distant frozen snowfield. No road, vehicles, cables, poles, structures, people, lights, text, planets, or nearby objects. A single small glowing full moon at 41% from the left and 36% down the frame, behind intricate broken storm clouds shot through with pale silver moonlight; billowing dark navy cloud ceiling, very little open sky. Highly detailed natural rock faces and winding ledges, atmospheric depth, snow-clad valleys, blue mist toward the foot of the mesas. Towering Monument Valley buttes clustered near 57% from left, long plateaus on left and right, irregular varied silhouettes throughout, lower saddle in the very center. The mesas reach up to 44% from top. A level distant horizon at 72% down, below it is an empty bluish snowfield. Infinite panorama with matching left & right edges. Extremely wide landscape 3:1, maximum detail, realistic exposure, no border.

</details>

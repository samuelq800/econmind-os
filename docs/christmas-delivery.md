# The last delivery

## Calendar and controls

The [Christmas homepage](christmas-tv.md) keeps the Mile 25 game through December 24, 2026 in Shanghai. Opening a wish reveals a small, dismissible prompt. A one-second palms-together gesture or a tap on the snowflake works with or without that prompt. Until the end of January 1, 2027, starting at midnight on December 25, the same controls summon the last delivery. A timer changes the prompt for an already open tree.

During delivery the truck decelerates and stops. The camera follows the driver to the trailer in an interactive 3D scene. Drag to look around. Mobile devices use a smaller pixel budget and a 30 fps cap. Without WebGL 2 a software renderer projects the same geometry. Pull down to unload and untie, then lift the lid. Each action also has a tap and keyboard option. The Christmas card picks from the current published feed, falling back to a seasonal note when the board is empty or unavailable.

## Accounts

[Christmas Post](christmas-post.md) adds private wishes and opens the member board and awards to all active, registered members. Guests can complete the story and play the music box with built-in notes. Sign-in returns guests to the selected step. Older Beta posts retain their original audience.

Apply the medals migration after the Christmas TV and Beta entitlement prerequisites and the published-wish updates through `20261220093000`. Apply it before December 27, 2026 in Shanghai, while the original cleanup job still exists. Only apply it once. The owner’s SQL Editor script records the same migration in the ledger. The expected result is `2027-01-02 00:00:00 | 2 | true`. The event cleanup job uses the new deadline and clears wishes and hearts only.

The two private tables have RLS and no direct browser grants. The authenticated RPCs derive the owner from the session. The original Beta award RPC remains available for older clients. The new member award checks active registration, the server-side gift window and event mode. The client requests the medal only on Claim your charm. Drag the globe to rotate it, or tap to play the music box. Replaying returns the existing award. The server does not attest gameplay. No wish text, hand data or location is stored in the medal. After expiry members keep their awards and can still change their selection.

Use `/profile#medals` to choose the latest earned companion, pin an owned companion or hide it. Drag the home companion or move it with the arrow keys. Click or tap to play or pause. The wall lists EM-Pet at the collection level. The default download is [EM-Pet 1.0.0](https://github.com/EconMind/EM-Pet/releases/tag/v1.0.0). The optional preview links point to [EM-Pet 1.1 Beta](https://github.com/EconMind/EM-Pet/releases/tag/v1.1.0-beta.1) and disclose its platform signing status. The native automatic updater stays on the stable channel. All file links point directly to the official EM-Pet repository. The optional browser sign-in build is listed separately once its release assets have been verified.

## Desktop activation

See [Christmas Post and EM-Pet](christmas-post.md) for the browser-approved flow, exact download tags and release order. The following activation path remains available for older clients.

The owner applies 20261221010000_em_pet_codes.sql once after 20261220140000. Each existing or new award receives a reusable, private UUID. Only the active owner can fetch it with my_pet_code. Anyone with the code can redeem the local charm, including on multiple devices. Never log or publish these codes. The desktop stores the resulting charm ID, and offline use does not recheck ownership. Local selection is independent of the website.

Build the static site with NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY. The desktop reads the public connection details at /em-pet.json. A preview without Supabase variables exports an empty object and cannot activate a desktop charm. See the [native project](https://github.com/EconMind/EM-Pet) for builds and signed updates.

## Verification

Run `pnpm typecheck` and `pnpm test`. Test the SQL only in a fresh, disposable local PostgreSQL cluster using `psql -X -v ON_ERROR_STOP=1 -f tests/sql/em-pet-codes.sql`. The test uses a simulated clock and a local cron stand-in. Check day boundaries, repeat claims, account isolation, guest access and selection after expiry. On Windows, preserve canonical Git LF bytes in the World policy and binding JSON fixtures and use `pnpm install --frozen-lockfile` for the full patch paths expected by the dependency checks.

## Artwork

The original delivery shots are retained for reference only. The built-in image generator produced them and edited the owner-selected music box using the [site badge](../public/brand/econmind-badge-512.png). The web assets use WebP. The game draws the falling snow and lights independently.

<details>
<summary>Image prompts</summary>

[Driver](../public/images/christmas/driver.webp)

> One original cinematic still for a realistic first-person winter game. A 3:2 landscape 35mm Kodachrome film frame. The moment an anonymous American freight truck driver in a heavy faded dark spruce green canvas parka, amber work gloves, charcoal thick wool watch cap and ribbed dark red wool scarf pulled up high over mouth and nose steps down from the open driver's door of a vintage 1980s unbranded glossy deep cherry RED long nose highway semi tractor trailer on a snowy Utah highway at NIGHT, 1995. Warmly nodding toward the viewer, head turned, eye area deeply shadowed under the hat, warmly backlit fully covered, no visible skin. One gloved hand grips vertical chrome grab rail, one boot stepping down from the metal running board, physically credible casual pose. Key detail: in CENTER frame, eye-level medium shot from a few feet away, driver fills central 36% width, head near 26% from top and boots near bottom, so centered mobile crop looks great. The truck faces frame LEFT. Warm amber tungsten cab light and little amber Christmas marker lights along the red box trailer extending away into the right background, snow on truck, blue moonlight, visible breath, gentle snow, wet dark highway reflections, distant Monument Valley sandstone buttes, midnight indigo sky. Intimate warm inviting film, natural textures, tactile weathered winter clothing and vehicle details, realistic anatomy. No other people, no text, NO letters, no numbers, no logos or brands, no border or bars.

[Cargo](../public/images/christmas/cargo.webp)

> Make a second, matching photographic game location from the supplied film still, landscape 3:2. Now the player is standing behind the same parked red Christmas trailer looking straight into the open rear freight box at night, both rear doors opened outward. The driver is out of frame. Centered symmetric composition, a wide, deep dark wooden EMPTY loading deck with a little dusting of white snow, the lip of the loading deck at 70% down the picture. The open trailer fills the middle 64% of the picture and is dark and empty at center so I can later add an interactive parcel in code. Warm string of amber Edison lights and little pine garlands along the inside edges above the trailer opening, aged dark hardwood, a few stacks of plain brown parcels tied with string deep inside at the FAR LEFT AND RIGHT ONLY, EMPTY dark center foreground loading floor, no boxes blocking the middle. Red metal trailer frame, red two round glowing taillights each side below deck, faint chrome bumper. Slivers of snowy Utah desert highway blue night and snowy mesa and snow outside on edges. Low light warmly glowing tungsten film photography like the reference. No people. No text, logos, readable numbers, typography or branding, no frame, edge to edge.

[Music box](../public/images/christmas/music-box.webp)

> Faithfully edit the first supplied transparent PNG of the realistic Christmas tree glass snow globe music box. Make a single, extremely localized change to the central three red berries on the lower wooden pedestal: set the existing circular navy-blue and gold EconMind EM logo from image TWO into the middle of the mahogany base, as a SMALL enameled brass medallion with a delicate polished gold bezel. Precisely centered at 47.7% horizontal and 78.5% vertical, diameter about 14.5% of the whole image width or 80% of the height between the two brass horizontal rails. The emblem must be fully on wood, below the glass and between the brass rails. The golden holly leaves extend out from behind the badge. Keep the exact navy background, gold EM and identity of the official supplied round logo. Do not write additional text. This is a strict local edit. Preserve the entire original object unchanged elsewhere including the identical tree, lights, baubles, gift boxes, star, reflections, woodgrain, little feet, holly, winding key, and composition. Do not change the tree and do not zoom or crop. Keep the entire original object, including the top tip, two little feet and the key, fully visible with a narrow transparent margin on every side. Render a 1:1 square PNG with a true transparent background, not a shadow or checkerboard.

</details>

# Look Book

A personal lookbook: save outfit inspiration, tag each piece on the photo, and link to the shops that sell it. Everything is stored on your device (IndexedDB). No server, no build step.

## Put it on GitHub Pages

1. Create a new repo (e.g. `look-book`) and upload every file in this folder, keeping `icons/` as a folder.
2. Repo → Settings → Pages → Source: **Deploy from a branch**, branch `main`, folder `/ (root)`. Save.
3. After a minute it's live at `https://<your-username>.github.io/look-book/`.

## On your iPhone

Open the page in Safari → Share → **Add to Home Screen**. It opens full screen with the hanger icon, and Safari won't clear its storage the way it can for a site you only visit in a tab.

## Good to know

- Looks only live in the browser you added them in. Use **Back up** on the Wishlist tab now and then; **Restore** loads that file on any device.
- Photos are shrunk to 1200px before saving, so a few hundred looks is fine.

## Files

- `index.html`: page shell and bottom nav
- `styles.css`: the scrapbook theme
- `app.js`: feed, look detail, add/edit with tagging, wishlist, backup
- `manifest.webmanifest` and `icons/`: app name and logo for home screens and tabs

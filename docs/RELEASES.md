# Release Process

Use GitHub for development and review. Publish approved plugin updates through
WordPress.org SVN. Pushing a branch or merging a pull request does not publish
a WordPress.org update.

## Release Metadata

Keep these values aligned before building a release:

- plugin header `Version` in the root PHP bootstrap file
- plugin header `Plugin Name` and `Text Domain`
- `PLAN_YOUR_DAY_VERSION`
- `PLAN_YOUR_DAY_TEXT_DOMAIN`
- `PLAN_YOUR_DAY_SCHEMA_VERSION`
- `plugin/waypoints/release.json`
- the artifact filename in `release.json`
- the `Unreleased` and versioned entries in `plugin/waypoints/readme.txt`
- `plugin/waypoints/readme.html` when the public readme copy changes

The release builder validates that:

- `release.json.version` matches `PLAN_YOUR_DAY_VERSION`
- `release.json.schemaVersion` matches `PLAN_YOUR_DAY_SCHEMA_VERSION`
- the artifact filename and top-level zip folder match the plugin slug and version

## Standard Release Steps

1. Update the plugin version metadata and changelog entries.
2. Run the plugin test suite:

   ```sh
   cd plugin/waypoints
   composer test
   ```

3. Build the installable release zip:

   ```sh
   cd plugin/waypoints
   ./tools/build-release-zip.sh
   ```

4. Confirm the artifact was created at the path defined in `release.json`.
5. Smoke-test the built zip in a WordPress install when the release includes
   user-facing or upgrade-sensitive changes.
6. Run the GitHub `WP Submission Readiness` workflow against the release
   candidate. Record the tested Git commit and the ZIP checksum.
7. Follow the WordPress.org SVN process below when the release is approved.

## Installable Artifact

The current release artifact is an installable WordPress admin zip with:

- a top-level `waypoints-trip-planner/` directory
- production Composer autoload files included
- development-only files excluded through `.distignore`

Production sites should install the built zip and should not need to run
Composer on the server.

The formatted `plugin/waypoints/readme.html` preview is excluded from the
installable zip. The canonical `readme.txt` remains in the plugin package.

Expected v1.1 artifact:

- filename: `waypoints-trip-planner-1.1.zip`

## WordPress.org Readme And Listing Assets

WordPress.org reads the plugin listing copy from `plugin/waypoints/readme.txt`.
Keep `plugin/waypoints/readme.html` in sync as a formatted source preview when
the public readme text changes.

The repository root `assets/` directory mirrors the top-level `assets/`
directory used by the WordPress.org plugin SVN repository. It is for listing
artwork only:

- `assets/icon-128x128.png`
- `assets/icon-256x256.png`
- `assets/screenshot-1.png`
- `assets/screenshot-2.png`

Do not put WordPress.org listing icons or screenshots in
`plugin/waypoints/assets/`; that directory is reserved for plugin runtime CSS,
JavaScript, fonts, and other files loaded by WordPress.

Readme-only listing updates may change `plugin/waypoints/readme.txt`,
`plugin/waypoints/readme.html`, and root `assets/` without bumping the plugin
version or rebuilding the GitHub release zip, as long as no runtime plugin files
change.

When publishing to WordPress.org SVN, copy the updated `readme.txt` into both
`trunk/readme.txt` and the current stable tag path, such as
`tags/1.0.2/readme.txt`. WordPress.org reads listing content from the stable tag
when `Stable tag` points at a versioned tag. Copy root `assets/` images to the
SVN checkout's top-level `assets/` directory.

Before publishing a listing-only update, run:

```sh
php plugin/waypoints/tools/check-wp-submission-readiness.php --plugin-dir=plugin/waypoints
tidy -errors -quiet plugin/waypoints/readme.html
identify -format '%f %wx%h %m %b\n' assets/icon-128x128.png assets/icon-256x256.png assets/screenshot-1.png assets/screenshot-2.png
```

## WordPress.org SVN releases

Use the [WordPress.org Subversion guide](https://developer.wordpress.org/plugins/wordpress-org/how-to-use-subversion/).
Keep the SVN working copy separate from this Git checkout.

1. With approval for a read-only inspection, verify the plugin repository,
   current SVN revision, stable tag and existing tags. Check for changes made
   directly in SVN and confirm the proposed version is unused. Record the
   previous revision and stable version as recovery references.
2. Prepare a local preview from the tested package. Place the contents of
   `waypoints-trip-planner/` directly in `trunk/`, including production Composer
   files. Exclude the ZIP itself, its wrapper directory and development files.
   Review listing artwork separately under top-level `assets/`.
3. Match the plugin header version and `trunk/readme.txt` Stable tag. Use an
   SVN working-copy copy of the prepared trunk to create `tags/<version>/`.
   Verify the new tag matches the package and prior release tags are unchanged.
   Review the complete SVN status and diff, including additions and removals.
4. After the preview is reviewed and publication is explicitly approved,
   recheck the remote revision. Stop if it changed. Commit the reviewed trunk,
   new tag and any approved listing artwork together. Complete WordPress.org
   release confirmation if required.
5. Record the SVN revision and verify the directory version and downloadable
   plugin against the tested package. If a shipped update needs correction,
   prepare a higher version from the last known good source, preserving the
   existing tags.

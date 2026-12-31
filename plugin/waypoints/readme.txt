=== Waypoints: Trip Planner ===
Contributors: acodebeard
Tags: planning, maps, wayfinding
Requires at least: 6.8
Tested up to: 7.2
Requires PHP: 8.2
Stable tag: 1.1
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Help visitors find places, arrange stops, and open walking or driving directions in Google Maps.

== Description ==

Waypoints: Trip Planner lets visitors build a trip on your WordPress site.
They can browse categories you choose or search for a place, add stops, and
put them in the order they want to visit.

Visitors can start from a location you set, enter a starting point, or share
their current location if you enable that option. Walking is the default.
Switching to Driving updates the route preview and Google Maps link without
changing the stops.

Add the planner with a block or shortcode. If your site has separate pages for
attractions, restaurants, or other destinations, use the optional Add to
Waypoints block so visitors can build a trip as they browse.

== Credits ==

Special thanks to [Hagan](https://github.com/hagan) and
[Datapoke](https://github.com/datapoke) for development help.

== Installation ==

1. Install and activate Waypoints: Trip Planner from Plugins > Add New in WordPress, or upload the release ZIP through Upload Plugin.
1. Open Settings > Waypoints: Trip Planner. Enter a default location label and address or search phrase.
1. Configure a server-side key for Places API (New) and a browser key for Maps Embed API if you use previews. Enable Geocoding API for address lookups on the Places key or a separate server key.
1. Add the Waypoints: Trip Planner block or `[waypoints]` shortcode to a page and publish it.

== Configuration ==

Manage settings in Settings > Waypoints: Trip Planner.

Current settings include:

* Default location label, address/search phrase, latitude, longitude, and Place ID.
* Allowed start modes, max waypoints, result count, distance unit, map preview,
  and Google Maps handoff toggles.
* Optional cross-page waypoints and a planner page for returning to the trip.
* Editable categories and interface copy.
* Browser-facing Maps Embed API key.
* Server-side Places API and Geocoding API keys.
* Google API timeout and cache TTLs.
* Rate-limit value and trusted proxy CIDRs for public endpoint protection.
* Admin-only API call counter for troubleshooting request behavior.

== Screenshots ==

1. Add waypoints from categories or a search, then send the trip to Google Maps.
2. Choose a starting point, switch between Walking and Driving, and reorder the stops in a trip.

== External services ==

Waypoints: Trip Planner uses Google services for place results, place details,
geocoding, embedded map previews, and Google Maps handoff links.

Selecting Current location requests a single browser location reading with
permission. Waypoints sends coordinates rounded to four decimal places to this
site for planning and to Google for nearby searches and enabled map previews.
Waypoints does not save the device coordinates in browser storage.

The plugin can send data to Google from the server when:

* a visitor runs a category or custom place search
* an editor searches in the Add to Waypoints block (the place name and any configured default coordinates are sent to Google Places to favor nearby results)
* the plugin geocodes a configured or visitor-provided starting area
* the plugin resolves selected waypoint place details

The plugin can also send data to Google from the visitor's browser when:

* the frontend loads a Google Maps Embed preview from `https://www.google.com/maps/embed/v1/search` or `https://www.google.com/maps/embed/v1/directions`
* a visitor opens the generated Google Maps handoff link

Depending on the interaction, data sent to Google can include:

* search phrases
* configured or visitor-provided starting locations
* selected Google Place IDs
* visitor IP address and the browser-facing Maps Embed API key when the browser loads an embedded map preview
* origin text plus waypoint and destination Place IDs when the browser loads an embedded directions preview
* travel mode and route waypoint information needed to build map previews or handoff URLs

Google provides these services. Review their terms and privacy information:

* https://policies.google.com/privacy
* https://cloud.google.com/maps-platform/terms

== Frequently Asked Questions ==

= What do I need before using it on a live site? =

Configure the required default location and Google API keys in Settings >
Waypoints: Trip Planner. For best results, restrict Google API keys in Google
Cloud Console and test the planner flow on a staging site before adding it to a
public page.

= How do I display the planner? =

Use the Waypoints: Trip Planner block in the block editor or add `[waypoints]`
to a page, post, or Shortcode block. The optional `action_url` shortcode
attribute and `Action URL` block setting can submit planner updates to a
specific page URL.

= Can other pages add locations to the planner? =

Yes. In Settings > Waypoints: Trip Planner, enable cross-page waypoints and
choose the planner page. Insert the Add to Waypoints block on a location page
and select the place in the block sidebar.

= Does the planner need access to my location? =

No. Current location is off by default. When enabled, it requires HTTPS and
browser permission. If the lookup fails, the previous starting point stays
selected.

= What happens to a trip when I leave the page? =

When browser session storage is available, Waypoints remembers the selected
Google Place IDs and travel mode in the same tab. Clear trip removes the saved
trip and resets travel mode to Walking. Device coordinates are not saved in
browser storage.

= Does switching to Driving change the distances in search results? =

No. Search results show straight-line distances from the starting point.
Travel mode changes the directions in the route preview and Google Maps.

= Where is the developer documentation? =

See the [developer documentation](https://github.com/acodebeard/Waypoints/tree/main/docs) for installation, usage, admin, release,
architecture, settings, security, and troubleshooting notes.

== Changelog ==

= 1.1 =

**Trip planning**

* Added Driving alongside the default Walking mode. Switching modes updates the map preview and Google Maps directions without changing the starting point or stop order.
* Waypoints now remembers stops and travel mode in the same browser tab when session storage is available. Clear trip removes the saved stops and resets the mode to Walking.
* Opening a direct trip link no longer brings back removed stops, an old stop order, or a previous travel mode when you reload the page.
* Direct links add new stops after your saved stops. Duplicate stops stay in place, and a warning tells you when the trip is full.
* Reordering stops while a new starting point loads now keeps the latest order in the trip, map preview, and Google Maps directions.
* Fixed address lookups, map previews, and Google Maps links for unit numbers, ampersands, and plus codes.
* If loading stops times out or fails repeatedly, all selected stops stay visible and removable. Directions remain unavailable until every stop loads.

**Current location and privacy**

* Fixed Current location so nearby searches, distance labels, and map previews use the visitor’s shared location instead of the site’s default starting point.
* Current location is off by default. When enabled, it requests one browser reading only after the visitor selects it. Opening a link cannot trigger a location request.
* Added messages for blocked access, timeouts, and unavailable locations. Visitors can retry without losing their previous starting point or stops.
* Waypoints rounds device coordinates to four decimal places and keeps them out of browser storage. Switching away from Current location clears the old map and nearby results immediately, even if the next search fails.

**Adding stops from other pages**

* Added the optional Add to Waypoints block. Enable cross-page waypoints in Settings and choose a published planner page to use it.
* Editors can search Google Places or enter a Place ID, choose a category, and customize the link text. Place search is unavailable when cross-page waypoints are disabled.
* Visitors can add stops without leaving a page. A shortcut shows the stop count and opens the planner without putting the full itinerary in the URL.
* Saved trips are kept separate for WordPress sites that share a domain. If browser storage is blocked or the trip is full, a visible message offers a direct link to the planner.

**Accessibility and interface**

* Mouse clicks and taps no longer move focus to the Trip waypoints heading. Keyboard users can keep reordering the same stop, move to a neighboring stop after removal, or return to search after clearing the trip.
* Loading more results and reordering stops now reuse existing rows. The planner also respects reduced-motion preferences across its controls.
* Updated the old Current location handoff label and walking-only instructions while preserving custom wording. Shortened the missing starting point warning and removed list markers from planner messages.

= 1.0.2 =
* Updated the WordPress.org submission name and slug to Waypoints: Trip Planner.

= 1.0.1 =
* Added an admin control for briefly revealing saved Google API keys while checking copied values.
* Hardened Google API key settings against browser autofill and non-key values.

= 1.0 =
* Renamed the original public plugin surface to Waypoints, including the REST namespace, block name, preferred shortcode, release metadata, and package artifact.
* Added WordPress.org submission-readiness checks covering PHP quality, PHPStan, browser smoke tests, WordPress Plugin Check, release packaging, and metadata validation.
* Hardened the release artifact so it ships as a single `waypoints/` plugin directory with production Composer autoload files and normalized file permissions.
* Added admin-only API request counting for troubleshooting Google API usage.
* Added contributor credits and clearer production installation, configuration, and external-service documentation.

= 0.5 =
* Added block-editor and shortcode entry points that share the same planner renderer.
* Added admin-editable categories and interface copy settings.
* Added REST-powered planner interactions, rate limiting, and Google API admin tools.
* Added a reproducible release zip builder and manual release-process documentation.
* Added color mode controls, Noto Sans assets, and a cleaned-up settings interface.
* Added an upgrade cleanup that prunes removed interface-copy settings from existing installs.

= 0.1.0 =
* Initial plugin scaffold (GH issue #20): directory structure, main plugin file, activation / deactivation hooks, uninstall routine, PSR-4 autoloading.

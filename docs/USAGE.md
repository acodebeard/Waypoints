# Frontend Usage

Waypoints: Trip Planner can be rendered through either the block editor or the
shortcode. Both entry points use the same server-rendered planner and the same
frontend CSS and JavaScript assets.

## Before You Place The Planner

Make sure the plugin has been configured under:

```text
Settings > Waypoints: Trip Planner
```

At minimum, set:

- the default location label
- the default location address or search phrase
- the Google API keys needed for your site

If those required settings are missing, the frontend renders a setup notice
instead of the full planner.

## Block Editor

The plugin registers a dynamic block named:

```text
Waypoints: Trip Planner
```

Editor behavior:

- Insert the block from the block inserter.
- The editor shows a placeholder instead of trying to run the full planner UI
  inside Gutenberg.
- The actual planner is rendered on the frontend by the same shared renderer
  used by the shortcode.

Block setting:

- `Action URL`: optional page URL used for form submissions and stateful links.
  Leave it blank to submit back to the current page.

Use the block when the page is already built in Gutenberg and you want editors
to place the planner without writing shortcode manually.

## Add To Waypoints Block

When cross-page waypoints are enabled, editors can place add buttons on other
pages with the dynamic block named:

```text
Add to Waypoints
```

Editor behavior:

- Insert the block from the block inserter.
- Search is available only when cross-page waypoints are enabled with a
  published planner page. Google Places receives the search text and any
  configured default coordinates to favor nearby places.
- In the block sidebar, search Google Places by name and choose the correct
  result.
- Optionally assign one of the saved planner categories.
- Optionally change the button label.
- Use the manual Google Place ID field only when the search result is not
  precise enough.

Frontend behavior:

- If cross-page waypoints are unavailable, the block renders no button.
- If JavaScript is unavailable, the button links directly to the configured
  planner page with the waypoint in the URL.
- If JavaScript is available, the button saves the waypoint in
  `sessionStorage`, leaves the visitor on the current page, and updates the
  side tab. The tab links to the planner without listing the saved stops in
  the URL. If storage is unavailable, a separate link opens the selected stop
  directly. If the trip is full, the link opens the planner to manage stops.

## Shortcode

The preferred shortcode tag is:

```text
[waypoints]
```

Supported attributes:

- `action_url`: optional page URL used for form submissions and stateful links.
  Leave it blank to submit back to the current page.

Examples:

```text
[waypoints]
```

```text
[waypoints action_url="https://example.test/waypoints/"]
```

The legacy `[plan_your_day]` shortcode remains available for content created
before the public plugin name changed.

Use the shortcode in classic content, a Shortcode block, widget areas that
allow shortcodes, or any other editor flow where you want explicit markup
control.

## Placement Guidance

- Place the planner on a dedicated page or a section with enough vertical space
  for results and trip management.
- Current QA focuses on the common one-planner-per-page case. If you need
  multiple planners on one page, test that layout carefully in your theme.
- Frontend assets are registered globally but only enqueue when the shortcode
  or block actually renders.

## Cross-Page Add Links

Cross-page waypoints are optional and disabled by default. To use them:

1. Create or choose the page that renders the planner.
2. In `Settings > Waypoints: Trip Planner`, enable `Enable cross-page
   waypoints`.
3. Set `Planner page` to the page from step 1.

Templates can then render an enhanced add link for a Google Place ID:

```php
echo waypoints_build_add_link(
	'google-place-id',
	[
		'category'    => 'coffee',
		'label'       => 'Add to waypoints',
		'place_label' => 'Harbor Coffee',
		'class'       => 'location-card__waypoints',
	]
);
```

No-JS visitors follow the link to the planner page with the waypoint in the
URL. JavaScript-enabled visitors stay on the current page, the waypoint is saved
in `sessionStorage`, and a side tab appears once at least one waypoint is saved.
The side tab links to the configured planner page.

Use `waypoints_build_planner_url( $place_id, $args )` when you need only the
planner URL. Unknown category slugs are omitted.

## What Visitors Can Do

With a configured planner, visitors can:

- choose a starting mode such as default, custom, or current location
- browse built-in or saved categories
- run custom place searches
- add, remove, clear, and reorder waypoints
- choose walking or driving directions under **Trip waypoints**
- request more results for category or custom searches
- view the route preview and open Google Maps handoff links when enabled

### Travel mode

Trips start in **Walking** mode. Select **Driving** to update the route preview
and Google Maps link without changing the starting point or the order of stops.
Travel mode does not change nearby search results or straight-line distance labels.
The current tab remembers the choice with the trip. **Clear trip** resets it to
Walking. The selector is hidden when both the map preview and Maps link are off.

### Current location

When enabled under allowed start modes, selecting **Current location** requests
a single browser location reading. Use HTTPS and allow geolocation for the
planner’s origin in the site’s Permissions-Policy. Visitors must also allow
location access in their browser. If the lookup fails, the previous starting
point stays selected and the planner explains what happened.

Waypoints rounds the coordinates to four decimal places for nearby searches,
distances and map previews. Switching to another starting point or reloading
the page clears the reading. Select **Current location** again to refresh it.
Google Maps determines the live starting point when the visitor opens directions.

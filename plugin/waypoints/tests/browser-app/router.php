<?php
declare( strict_types=1 );

require __DIR__ . '/bootstrap.php';

use Acodebeard\PlanYourDay\Admin\SettingsPage;
use Acodebeard\PlanYourDay\Frontend\CrossPageWaypoints;
use Acodebeard\PlanYourDay\Frontend\FrontendAssets;
use Acodebeard\PlanYourDay\Frontend\PlannerBlock;
use Acodebeard\PlanYourDay\Frontend\PlannerRenderer;
use Acodebeard\PlanYourDay\Frontend\PlannerShortcode;
use Acodebeard\PlanYourDay\Google\GoogleApiCache;
use Acodebeard\PlanYourDay\Planner\CategoryCatalog;
use Acodebeard\PlanYourDay\Planner\DistanceFormatter;
use Acodebeard\PlanYourDay\Planner\MapUrlBuilder;
use Acodebeard\PlanYourDay\Planner\PlannerPayloadBuilder;
use Acodebeard\PlanYourDay\Planner\PlannerStateBuilder;
use Acodebeard\PlanYourDay\Planner\RequestStateParser;
use Acodebeard\PlanYourDay\Planner\StartContextResolver;
use Acodebeard\PlanYourDay\Planner\WaypointList;
use Acodebeard\PlanYourDay\Rest\PlannerRoutes;
use Acodebeard\PlanYourDay\Security\ClientIpResolver;
use Acodebeard\PlanYourDay\Security\RateLimiter;
use Acodebeard\PlanYourDay\Security\RequestOriginValidator;
use Acodebeard\PlanYourDay\Security\VisitorTokenManager;
use Acodebeard\PlanYourDay\Settings\Settings;
use Acodebeard\PlanYourDay\Tests\BrowserSmokeGoogleApiClient;

$request_path = (string) ( parse_url( (string) ( $_SERVER['REQUEST_URI'] ?? '/' ), PHP_URL_PATH ) ?? '/' );
$static_path  = dirname( __DIR__, 4 ) . $request_path;

if ( '/' !== $request_path && is_file( $static_path ) ) {
	return false;
}

switch ( $request_path ) {
	case '/__health':
		plan_your_day_browser_send_text( 'ok' );
		return;

	case '/__reset':
		if ( 'POST' !== strtoupper( (string) ( $_SERVER['REQUEST_METHOD'] ?? 'GET' ) ) ) {
			plan_your_day_browser_send_text( 'Method Not Allowed', 405 );
			return;
		}

		plan_your_day_browser_reset_state();
		http_response_code( 204 );
		return;

	case '/__enable-preview':
		if ( 'POST' !== strtoupper( (string) ( $_SERVER['REQUEST_METHOD'] ?? 'GET' ) ) ) {
			plan_your_day_browser_send_text( 'Method Not Allowed', 405 );
			return;
		}

		$options                              = plan_your_day_browser_default_options();
		$options['map_preview_enabled']       = true;
		$options['google_maps_embed_api_key'] = 'fixture-key';
		update_option( Settings::OPTION_NAME, $options );
		http_response_code( 204 );
		return;

	case '/__enable-cross-page':
		if ( 'POST' !== strtoupper( (string) ( $_SERVER['REQUEST_METHOD'] ?? 'GET' ) ) ) {
			plan_your_day_browser_send_text( 'Method Not Allowed', 405 );
			return;
		}

		plan_your_day_browser_enable_cross_page_waypoints();
		http_response_code( 204 );
		return;

	case '/':
	case '/shortcode':
		plan_your_day_browser_render_page( 'shortcode' );
		return;

	case '/narrow-shortcode':
		plan_your_day_browser_render_page( 'narrow-shortcode' );
		return;

	case '/block':
		plan_your_day_browser_render_page( 'block' );
		return;

	case '/category-editor':
		$settings = new Settings();
		$editor   = new SettingsPage( $settings, new GoogleApiCache(), new BrowserSmokeGoogleApiClient(), new CategoryCatalog( $settings ) );
		header( 'Content-Type: text/html; charset=utf-8' );
		echo '<!DOCTYPE html><html lang="en"><title>Categories</title><body><form>';
		$editor->render_field( [ 'key' => 'categories', 'type' => 'categories' ] );
		echo '</form><script src="/plugin/waypoints/assets/js/admin-settings.js"></script></body></html>';
		return;

	case '/plain':
		plan_your_day_browser_render_page( 'plain' );
		return;

	case '/external':
		plan_your_day_browser_render_page( 'external' );
		return;

	case '/second/planner':
		$GLOBALS['plan_your_day_browser_home_path'] = '/second';
		plan_your_day_browser_render_page( 'planner' );
		return;

	case '/planner':
		plan_your_day_browser_render_page( 'planner' );
		return;

	case '/wp-json/waypoints/v1/bootstrap':
		plan_your_day_browser_dispatch_rest( 'bootstrap' );
		return;

	case '/wp-json/waypoints/v1/browse':
		plan_your_day_browser_dispatch_rest( 'browse' );
		return;

	case '/wp-json/waypoints/v1/route':
		plan_your_day_browser_dispatch_rest( 'route' );
		return;
}

plan_your_day_browser_send_text( 'Not Found', 404 );

function plan_your_day_browser_app(): array {
	static $app = null;

	if ( is_array( $app ) ) {
		return $app;
	}

	$settings                 = new Settings();
	$category_catalog         = new CategoryCatalog( $settings );
	$waypoint_list            = new WaypointList( $settings );
	$request_state_parser     = new RequestStateParser( $waypoint_list );
	$start_context_resolver   = new StartContextResolver( $settings );
	$map_url_builder          = new MapUrlBuilder();
	$distance_formatter       = new DistanceFormatter( $settings );
	$request_origin_validator = new RequestOriginValidator();
	$google_api_client        = new BrowserSmokeGoogleApiClient();
	$planner_state_builder    = new PlannerStateBuilder(
		$settings,
		$category_catalog,
		$google_api_client,
		$waypoint_list,
		$start_context_resolver,
		$map_url_builder,
		$distance_formatter,
		$request_origin_validator
	);
	$planner_payload_builder  = new PlannerPayloadBuilder( $settings );
	$visitor_token_manager    = new VisitorTokenManager();
	$frontend_assets          = new FrontendAssets();
	$frontend_assets->register();
	$cross_page_waypoints     = new CrossPageWaypoints(
		$settings,
		$category_catalog,
		$frontend_assets
	);

	$planner_renderer = new PlannerRenderer(
		$settings,
		$category_catalog,
		$request_state_parser,
		$planner_state_builder,
		$planner_payload_builder
	);

	$planner_routes = new PlannerRoutes(
		$request_state_parser,
		$planner_state_builder,
		$planner_payload_builder,
		$request_origin_validator,
		$visitor_token_manager,
		new RateLimiter( $settings, new ClientIpResolver( $settings ) ),
		$settings
	);

	$app = [
		'shortcode'  => new PlannerShortcode( $planner_renderer, $frontend_assets ),
		'block'      => new PlannerBlock( $planner_renderer, $frontend_assets ),
		'cross_page' => $cross_page_waypoints,
		'routes'     => $planner_routes,
	];

	return $app;
}

function plan_your_day_browser_render_page( string $page ): void {
	$app      = plan_your_day_browser_app();
	$base_url = plan_your_day_browser_base_url();
	$title    = 'Waypoints: Trip Planner Browser Smoke';
	$content  = '<main class="browser-app"><h1>Waypoints: Trip Planner Browser Smoke</h1><p>No planner is rendered on this page.</p></main>';
	$GLOBALS['plan_your_day_browser_queried_object_id'] = match ( $page ) {
		'planner'  => 42,
		'external' => 77,
		default    => 0,
	};

	if ( 'shortcode' === $page ) {
		$title   = 'Waypoints: Trip Planner Shortcode Smoke';
		$content = $app['shortcode']->render(
			[
				'action_url' => $base_url . '/shortcode',
			]
		);
	} elseif ( 'narrow-shortcode' === $page ) {
		$title   = 'Waypoints: Trip Planner Narrow Shortcode Smoke';
		$content = sprintf(
			'<main class="browser-app browser-app--narrow" style="width: 645px; max-width: 645px; margin: 0 auto;">%s</main>',
			$app['shortcode']->render(
				[
					'action_url' => $base_url . '/narrow-shortcode',
				]
			)
		);
	} elseif ( 'block' === $page ) {
		$title   = 'Waypoints: Trip Planner Block Smoke';
		$content = $app['block']->render(
			[
				'actionUrl' => $base_url . '/block',
			]
		);
	} elseif ( 'planner' === $page ) {
		$title   = 'Waypoints: Trip Planner Page Smoke';
		$content = $app['shortcode']->render(
			[
				'action_url' => $base_url . '/planner',
			]
		);
	} elseif ( 'external' === $page ) {
		$title    = 'External Location Smoke';
		$add_link = $app['cross_page']->build_add_link(
			'coffee-1',
			[
				'category'    => 'coffee',
				'label'       => 'Add to waypoints',
				'place_label' => 'Harbor Coffee',
				'class'       => 'browser-app__add-link',
			]
		);
		$content  = sprintf(
			'<main class="browser-app"><h1>External locations</h1><article><h2>Harbor Coffee</h2><p>Location card outside the planner.</p>%s</article></main>',
			$add_link
		);
	}

	$app['cross_page']->enqueue_assets();

	header( 'Content-Type: text/html; charset=utf-8' );

	echo '<!DOCTYPE html>';
	echo '<html lang="en">';
	echo '<head>';
	echo '<meta charset="utf-8">';
	echo '<meta name="viewport" content="width=device-width, initial-scale=1">';
	echo '<title>' . esc_html( $title ) . '</title>';
	echo plan_your_day_browser_render_styles();
	echo '</head>';
	echo '<body>';
	echo $content;
	echo plan_your_day_browser_render_scripts();
	echo '</body>';
	echo '</html>';
}

function plan_your_day_browser_dispatch_rest( string $route_name ): void {
	$app     = plan_your_day_browser_app();
	$body    = (string) file_get_contents( 'php://input' );
	$decoded = json_decode( $body, true );
	$params  = is_array( $decoded ) ? $decoded : [];
	$request = new WP_REST_Request( 'POST', '/waypoints/v1/' . $route_name );

	foreach ( $params as $key => $value ) {
		$request->set_param( (string) $key, $value );
	}

	if ( 'bootstrap' === $route_name ) {
		$result = $app['routes']->bootstrap( $request );
	} elseif ( 'browse' === $route_name ) {
		$result = $app['routes']->browse( $request );
	} else {
		$result = $app['routes']->route( $request );
	}

	if ( $result instanceof WP_Error ) {
		plan_your_day_browser_send_json(
			[
				'code'    => $result->get_error_code(),
				'message' => $result->get_error_message(),
				'data'    => $result->get_error_data(),
			],
			(int) ( $result->get_error_data()['status'] ?? 500 )
		);
		return;
	}

	if ( $result instanceof WP_REST_Response ) {
		plan_your_day_browser_send_json( $result->get_data(), $result->get_status() );
		return;
	}

	plan_your_day_browser_send_json( [], 500 );
}

function plan_your_day_browser_send_json( array $data, int $status = 200 ): void {
	http_response_code( $status );
	header( 'Content-Type: application/json; charset=utf-8' );
	echo (string) wp_json_encode( $data );
}

function plan_your_day_browser_send_text( string $text, int $status = 200 ): void {
	http_response_code( $status );
	header( 'Content-Type: text/plain; charset=utf-8' );
	echo $text;
}

function plan_your_day_browser_enable_cross_page_waypoints(): void {
	$options = get_option( Settings::OPTION_NAME, plan_your_day_browser_default_options() );
	$options = is_array( $options ) ? $options : [];

	$options['cross_page_waypoints_enabled'] = true;
	$options['planner_page_id']              = 42;
	$options['categories']                   = Settings::default_categories();

	update_option( Settings::OPTION_NAME, Settings::sanitize( array_merge( plan_your_day_browser_default_options(), $options ) ) );
}

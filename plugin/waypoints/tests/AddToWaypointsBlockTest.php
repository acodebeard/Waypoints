<?php
declare( strict_types=1 );

namespace {
	function check_ajax_referer( string $action, string $key, bool $stop ): bool {
		return ! $stop && ( $_POST[ $key ] ?? '' ) === wp_create_nonce( $action );
	}

	function wp_send_json_error( array $data, int $status ): never {
		throw new RuntimeException( $data['message'], $status );
	}

	function wp_send_json_success( array $data ): never {
		throw new RuntimeException( 'ok', 200 );
	}

	if ( ! function_exists( 'register_block_type_from_metadata' ) ) {
		function register_block_type_from_metadata( string $path, array $args = [] ): array {
			$GLOBALS['plan_your_day_test_registered_blocks'][] = [
				'type' => 'metadata',
				'path' => $path,
				'args' => $args,
			];

			return [
				'path' => $path,
				'args' => $args,
			];
		}
	}

	if ( ! function_exists( 'wp_add_inline_script' ) ) {
		function wp_add_inline_script( string $handle, string $data, string $position = 'after' ): bool {
			$GLOBALS['plan_your_day_test_inline_scripts'][ $handle ][] = [
				'data'     => $data,
				'position' => $position,
			];

			return true;
		}
	}

	if ( ! function_exists( 'wp_create_nonce' ) ) {
		function wp_create_nonce( string $action ): string {
			return 'nonce-' . $action;
		}
	}

	if ( ! function_exists( 'admin_url' ) ) {
		function admin_url( string $path = '' ): string {
			return 'https://example.test/wp-admin/' . ltrim( $path, '/' );
		}
	}

	if ( ! function_exists( 'esc_html' ) ) {
		function esc_html( string $text ): string {
			return htmlspecialchars( $text, ENT_QUOTES, 'UTF-8' );
		}
	}

	if ( ! function_exists( 'esc_attr' ) ) {
		function esc_attr( string $text ): string {
			return htmlspecialchars( $text, ENT_QUOTES, 'UTF-8' );
		}
	}

	if ( ! function_exists( 'esc_url' ) ) {
		function esc_url( string $url ): string {
			return htmlspecialchars( trim( $url ), ENT_QUOTES, 'UTF-8' );
		}
	}

	if ( ! function_exists( 'sanitize_html_class' ) ) {
		function sanitize_html_class( string $class, string $fallback = '' ): string {
			$sanitized = preg_replace( '/[^A-Za-z0-9_-]/', '', $class );

			return '' !== $sanitized ? $sanitized : $fallback;
		}
	}

	if ( ! function_exists( 'get_permalink' ) ) {
		function get_permalink( int $post_id ): string|false {
			return $GLOBALS['plan_your_day_test_permalinks'][ $post_id ] ?? false;
		}
	}

	if ( ! function_exists( 'get_post_status' ) ) {
		function get_post_status( int $post_id ): string|false {
			return $GLOBALS['plan_your_day_test_post_statuses'][ $post_id ] ?? false;
		}
	}
}

namespace Acodebeard\PlanYourDay\Tests {

	use Acodebeard\PlanYourDay\Frontend\AddToWaypointsBlock;
	use Acodebeard\PlanYourDay\Frontend\CrossPageWaypoints;
	use Acodebeard\PlanYourDay\Frontend\FrontendAssets;
	use Acodebeard\PlanYourDay\Google\GoogleApiClientInterface;
	use Acodebeard\PlanYourDay\Google\GoogleApiResult;
	use Acodebeard\PlanYourDay\Planner\CategoryCatalog;
	use Acodebeard\PlanYourDay\Settings\Settings;
	use PHPUnit\Framework\TestCase;

	final class AddToWaypointsBlockTest extends TestCase {
		protected function setUp(): void {
			parent::setUp();

			$GLOBALS['plan_your_day_test_actions']           = [];
			$GLOBALS['plan_your_day_test_filters']           = [];
			$GLOBALS['plan_your_day_test_inline_scripts']    = [];
			$GLOBALS['plan_your_day_test_options']           = [];
			$GLOBALS['plan_your_day_test_permalinks']        = [
				42 => 'https://example.test/planner/',
			];
			$GLOBALS['plan_your_day_test_post_statuses']     = [
				42 => 'publish',
			];
			$GLOBALS['plan_your_day_test_registered_blocks'] = [];

			if ( ! defined( 'PLAN_YOUR_DAY_PLUGIN_DIR' ) ) {
				define( 'PLAN_YOUR_DAY_PLUGIN_DIR', dirname( __DIR__ ) . '/' );
			}
		}

		public function test_register_uses_block_metadata_and_editor_settings(): void {
			if ( ! class_exists( AddToWaypointsBlock::class ) ) {
				self::fail( 'AddToWaypointsBlock class should exist.' );
			}

			$this->save_settings( [] );

			$block = $this->build_block();

			$block->register();

			self::assertSame(
				PLAN_YOUR_DAY_PLUGIN_DIR . 'blocks/add-to-waypoints',
				$GLOBALS['plan_your_day_test_registered_blocks'][0]['path'] ?? null
			);
			self::assertSame(
				[ $block, 'render' ],
				$GLOBALS['plan_your_day_test_registered_blocks'][0]['args']['render_callback'] ?? null
			);
			self::assertSame(
				[ $block, 'handle_place_lookup_request' ],
				$GLOBALS['plan_your_day_test_actions']['wp_ajax_waypoints_add_to_waypoints_place_lookup'][10][0]['callback'] ?? null
			);
			self::assertSame(
				'before',
				$GLOBALS['plan_your_day_test_inline_scripts'][ FrontendAssets::ADD_TO_WAYPOINTS_BLOCK_EDITOR_SCRIPT_HANDLE ][0]['position'] ?? null
			);
			self::assertStringContainsString(
				'window.waypointsAddToWaypointsBlock',
				$GLOBALS['plan_your_day_test_inline_scripts'][ FrontendAssets::ADD_TO_WAYPOINTS_BLOCK_EDITOR_SCRIPT_HANDLE ][0]['data'] ?? ''
			);
			self::assertStringContainsString(
				'"value":"coffee"',
				$GLOBALS['plan_your_day_test_inline_scripts'][ FrontendAssets::ADD_TO_WAYPOINTS_BLOCK_EDITOR_SCRIPT_HANDLE ][0]['data'] ?? ''
			);
		}

		public function test_render_outputs_enhanced_add_link_when_cross_page_feature_is_available(): void {
			if ( ! class_exists( AddToWaypointsBlock::class ) ) {
				self::fail( 'AddToWaypointsBlock class should exist.' );
			}

			$this->save_settings(
				[
					'cross_page_waypoints_enabled' => '1',
					'planner_page_id'              => '42',
				]
			);

			$output = $this->build_block()->render(
				[
					'placeId'    => ' coffee-1 ',
					'placeLabel' => 'Harbor Coffee',
					'category'   => 'coffee',
					'label'      => 'Add stop',
					'className'  => 'is-style-fill custom-class',
				]
			);

			self::assertStringContainsString( 'data-waypoints-add', $output );
			self::assertStringContainsString( 'data-waypoints-place-id="coffee-1"', $output );
			self::assertStringContainsString( 'data-waypoints-place-label="Harbor Coffee"', $output );
			self::assertStringContainsString( 'data-waypoints-category="coffee"', $output );
			self::assertStringContainsString( 'class="waypoints-add-link wp-block-waypoints-add-to-waypoints is-style-fill custom-class"', $output );
			self::assertStringContainsString( '>Add stop <span', $output );
			self::assertStringNotContainsString( 'aria-label=', $output );
		}

		public function test_render_returns_empty_string_when_feature_is_unavailable_or_place_is_invalid(): void {
			if ( ! class_exists( AddToWaypointsBlock::class ) ) {
				self::fail( 'AddToWaypointsBlock class should exist.' );
			}

			$block = $this->build_block();

			self::assertSame( '', $block->render( [ 'placeId' => 'coffee-1' ] ) );

			$this->save_settings(
				[
					'cross_page_waypoints_enabled' => '1',
					'planner_page_id'              => '42',
				]
			);

			self::assertSame( '', $block->render( [ 'placeId' => '!!' ] ) );
		}

		public function test_disabled_lookup_does_not_send_queries_or_issue_a_nonce(): void {
			$client = new AddToWaypointsBlockTestGoogleApiClient();
			$block  = $this->build_block( $client );
			$block->register();
			$inline = $GLOBALS['plan_your_day_test_inline_scripts'][ FrontendAssets::ADD_TO_WAYPOINTS_BLOCK_EDITOR_SCRIPT_HANDLE ][0]['data'];
			self::assertStringContainsString( '"placeLookupNonce":""', $inline );
			self::assertStringContainsString( 'Enable cross-page waypoints', $inline );
			self::assertNotEmpty( $block->lookup_places( 'Harbor Coffee' )['error'] );

			$this->save_settings( [ 'cross_page_waypoints_enabled' => '1', 'planner_page_id' => '42' ] );
			add_filter( 'waypoints_cross_page_waypoints_available', static fn(): bool => false );
			self::assertNotEmpty( $this->build_block( $client )->lookup_places( 'Harbor Coffee' )['error'] );
			self::assertSame( '', $client->last_query );
		}

		public function test_editor_lookup_checks_permissions_nonce_feature_and_post_body_before_search(): void {
			$client   = new AddToWaypointsBlockTestGoogleApiClient();
			$original = $_POST;
			$request  = function ( int $expected ) use ( $client ): void {
				try {
					$this->build_block( $client )->handle_place_lookup_request();
					self::fail( 'Expected an AJAX response.' );
				} catch ( \RuntimeException $response ) {
					self::assertSame( $expected, $response->getCode(), $response->getMessage() );
				}
			};

			try {
				$this->save_settings( [ 'cross_page_waypoints_enabled' => '1', 'planner_page_id' => '42' ] );
				$_POST = [ 'query' => 'Harbor Coffee', 'nonce' => wp_create_nonce( 'waypoints_add_to_waypoints_place_lookup' ) ];
				$request( 403 );
				$GLOBALS['plan_your_day_test_can_edit_posts'] = true;
				$_POST['nonce'] = 'invalid';
				$request( 403 );
				$_POST['nonce'] = wp_create_nonce( 'waypoints_add_to_waypoints_place_lookup' );
				$this->save_settings( [] );
				$request( 403 );
				$this->save_settings( [ 'cross_page_waypoints_enabled' => '1', 'planner_page_id' => '42' ] );
				unset( $_POST['query'] );
				$request( 400 );
				$_POST['query'] = [ 'not a string' ];
				$request( 400 );
				self::assertSame( '', $client->last_query );
				$_POST['query'] = ' Harbor Coffee ';
				$request( 200 );
				self::assertSame( 'Harbor Coffee', $client->last_query );
			} finally {
				$_POST = $original;
				unset( $GLOBALS['plan_your_day_test_can_edit_posts'] );
			}
		}

		public function test_lookup_places_uses_default_coordinates_and_returns_compact_place_options(): void {
			if ( ! class_exists( AddToWaypointsBlock::class ) ) {
				self::fail( 'AddToWaypointsBlock class should exist.' );
			}

			$this->save_settings(
				[
					'cross_page_waypoints_enabled' => '1',
					'planner_page_id'              => '42',
					'default_location_latitude'    => '37.7749',
					'default_location_longitude'   => '-122.4194',
				]
			);
			$google_api_client = new AddToWaypointsBlockTestGoogleApiClient(
				GoogleApiResult::success(
					[
						'places' => [
							[
								'id'      => 'coffee-1',
								'label'   => 'Harbor Coffee',
								'address' => '1 Test Pier',
							],
							[
								'id'      => 'bad ! id',
								'label'   => '<b>Broken</b>',
								'address' => '',
							],
						],
					]
				)
			);

			$result = $this->build_block( $google_api_client )->lookup_places( ' Harbor Coffee ' );

			self::assertSame( 'Harbor Coffee', $google_api_client->last_query );
			self::assertSame( 37.7749, $google_api_client->last_origin_latitude );
			self::assertSame( -122.4194, $google_api_client->last_origin_longitude );
			self::assertSame(
				[
					[
						'id'      => 'coffee-1',
						'label'   => 'Harbor Coffee',
						'address' => '1 Test Pier',
					],
					[
						'id'      => 'badid',
						'label'   => 'Broken',
						'address' => '',
					],
				],
				$result['places']
			);
			self::assertSame( '', $result['error'] );
		}

		private function build_block( ?GoogleApiClientInterface $google_api_client = null ): AddToWaypointsBlock {
			$settings         = new Settings();
			$category_catalog = new CategoryCatalog( $settings );

			return new AddToWaypointsBlock(
				$settings,
				$category_catalog,
				new CrossPageWaypoints( $settings, $category_catalog ),
				$google_api_client ?? new AddToWaypointsBlockTestGoogleApiClient()
			);
		}

		private function save_settings( array $settings ): void {
			$defaults               = Settings::defaults();
			$defaults['categories'] = Settings::default_categories();

			update_option(
				Settings::OPTION_NAME,
				Settings::sanitize( array_merge( $defaults, $settings ) )
			);
		}
	}

	final class AddToWaypointsBlockTestGoogleApiClient implements GoogleApiClientInterface {
		public string $last_query = '';
		public ?float $last_origin_latitude = null;
		public ?float $last_origin_longitude = null;

		public function __construct( private ?GoogleApiResult $text_search_result = null ) {}

		public function text_search( string $query, ?float $origin_latitude = null, ?float $origin_longitude = null, string $page_token = '' ): GoogleApiResult {
			unset( $page_token );

			$this->last_query            = $query;
			$this->last_origin_latitude  = $origin_latitude;
			$this->last_origin_longitude = $origin_longitude;

			return $this->text_search_result ?? GoogleApiResult::success( [ 'places' => [] ] );
		}

		public function place_details( string $place_id, ?int $timeout = null ): GoogleApiResult {
			unset( $place_id, $timeout );

			return GoogleApiResult::success( [ 'place' => [] ] );
		}

		public function geocode( string $address ): GoogleApiResult {
			unset( $address );

			return GoogleApiResult::success( [] );
		}
	}
}

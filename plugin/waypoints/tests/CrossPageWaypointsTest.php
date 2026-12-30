<?php
declare( strict_types=1 );

namespace {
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
			return ( $GLOBALS['plan_your_day_test_permalinks'][ $post_id ] ?? false );
		}
	}

	if ( ! function_exists( 'get_post_status' ) ) {
		function get_post_status( int $post_id ): string|false {
			return ( $GLOBALS['plan_your_day_test_post_statuses'][ $post_id ] ?? false );
		}
	}

	if ( ! function_exists( 'get_queried_object_id' ) ) {
		function get_queried_object_id(): int {
			return (int) ( $GLOBALS['plan_your_day_test_queried_object_id'] ?? 0 );
		}
	}
}

namespace Acodebeard\PlanYourDay\Tests {

	use Acodebeard\PlanYourDay\Frontend\CrossPageWaypoints;
	use Acodebeard\PlanYourDay\Planner\CategoryCatalog;
	use Acodebeard\PlanYourDay\Settings\Settings;
	use PHPUnit\Framework\TestCase;

	final class CrossPageWaypointsTest extends TestCase {
		protected function setUp(): void {
			$GLOBALS['plan_your_day_test_options']           = [];
			$GLOBALS['plan_your_day_test_actions']           = [];
			$GLOBALS['plan_your_day_test_filters']           = [];
			$GLOBALS['plan_your_day_test_option_reads']      = [];
			$GLOBALS['plan_your_day_test_permalinks']        = [
				42 => 'https://example.test/planner/',
			];
			$GLOBALS['plan_your_day_test_post_statuses']     = [
				42 => 'publish',
				43 => 'draft',
			];
			$GLOBALS['plan_your_day_test_queried_object_id'] = 0;
		}

		public function test_feature_is_unavailable_until_toggle_and_valid_planner_page_are_set(): void {
			$cross_page = $this->cross_page_waypoints();

			self::assertFalse( $cross_page->is_available() );

			$this->save_settings(
				[
					'cross_page_waypoints_enabled' => '1',
				]
			);

			self::assertFalse( $cross_page->is_available() );

			$this->save_settings(
				[
					'cross_page_waypoints_enabled' => '1',
					'planner_page_id'              => '43',
				]
			);

			self::assertFalse( $cross_page->is_available() );

			$this->save_settings(
				[
					'cross_page_waypoints_enabled' => '1',
					'planner_page_id'              => '42',
				]
			);

			self::assertTrue( $cross_page->is_available() );
		}

		public function test_availability_filter_can_disable_cross_page_feature(): void {
			$this->save_settings(
				[
					'cross_page_waypoints_enabled' => '1',
					'planner_page_id'              => '42',
				]
			);

			add_filter(
				'waypoints_cross_page_waypoints_available',
				static function ( bool $available, string $feature_key ): bool {
					return 'cross_page_waypoints' === $feature_key ? false : $available;
				},
				10
			);

			self::assertFalse( $this->cross_page_waypoints()->is_available() );
		}

		public function test_build_planner_url_sanitizes_place_id_and_omits_unknown_category(): void {
			$this->save_settings(
				[
					'cross_page_waypoints_enabled' => '1',
					'planner_page_id'              => '42',
				]
			);

			$url = $this->cross_page_waypoints()->build_planner_url(
				' place:abc-123! ',
				[
					'category' => 'unknown',
				]
			);

			self::assertSame( 'https://example.test/planner/?waypoints%5B0%5D=placeabc-123', $url );
		}

		public function test_build_planner_url_includes_known_category(): void {
			$this->save_settings(
				[
					'cross_page_waypoints_enabled' => '1',
					'planner_page_id'              => '42',
				]
			);

			$url = $this->cross_page_waypoints()->build_planner_url(
				'coffee-1',
				[
					'category' => 'coffee',
				]
			);

			self::assertSame( 'https://example.test/planner/?waypoints%5B0%5D=coffee-1&category=coffee', $url );
		}

		public function test_build_add_link_returns_empty_string_when_unavailable_or_invalid_place(): void {
			self::assertSame( '', $this->cross_page_waypoints()->build_add_link( 'coffee-1' ) );

			$this->save_settings(
				[
					'cross_page_waypoints_enabled' => '1',
					'planner_page_id'              => '42',
				]
			);

			self::assertSame( '', $this->cross_page_waypoints()->build_add_link( '!!' ) );
		}

		public function test_build_add_link_escapes_labels_classes_and_data_attributes(): void {
			$this->save_settings(
				[
					'cross_page_waypoints_enabled' => '1',
					'planner_page_id'              => '42',
				]
			);

			$link = $this->cross_page_waypoints()->build_add_link(
				'coffee-1',
				[
					'category'    => 'coffee',
					'label'       => 'Add <strong>now</strong>',
					'place_label' => 'Harbor <Coffee>',
					'class'       => 'card-link bad@class',
				]
			);

			self::assertStringContainsString( 'href="https://example.test/planner/?waypoints%5B0%5D=coffee-1&amp;category=coffee"', $link );
			self::assertStringContainsString( 'class="waypoints-add-link card-link badclass"', $link );
			self::assertStringContainsString( 'data-waypoints-add', $link );
			self::assertStringContainsString( 'data-waypoints-place-id="coffee-1"', $link );
			self::assertStringContainsString( 'data-waypoints-category="coffee"', $link );
			self::assertStringContainsString( 'data-waypoints-place-label="Harbor &lt;Coffee&gt;"', $link );
			self::assertStringContainsString( 'Add &lt;strong&gt;now&lt;/strong&gt;', $link );
			self::assertStringContainsString( 'Harbor &lt;Coffee&gt;', $link );
		}

		public function test_detects_configured_planner_page(): void {
			$this->save_settings(
				[
					'cross_page_waypoints_enabled' => '1',
					'planner_page_id'              => '42',
				]
			);

			$cross_page = $this->cross_page_waypoints();

			$GLOBALS['plan_your_day_test_queried_object_id'] = 41;
			self::assertFalse( $cross_page->is_planner_page() );

			$GLOBALS['plan_your_day_test_queried_object_id'] = 42;
			self::assertTrue( $cross_page->is_planner_page() );
		}

		private function cross_page_waypoints(): CrossPageWaypoints {
			$settings = new Settings();

			return new CrossPageWaypoints(
				$settings,
				new CategoryCatalog( $settings )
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
}

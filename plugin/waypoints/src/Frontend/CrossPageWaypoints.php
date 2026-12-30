<?php
declare( strict_types=1 );

namespace Acodebeard\PlanYourDay\Frontend;

use Acodebeard\PlanYourDay\Planner\CategoryCatalog;
use Acodebeard\PlanYourDay\Settings\Settings;

defined( 'ABSPATH' ) || exit;

final class CrossPageWaypoints {
	public const FEATURE_KEY = 'cross_page_waypoints';

	public static function storage_key(): string {
		// A tab can visit multiple WordPress installations on the same origin.
		return 'waypointsTripState:v2:' . home_url( '/' );
	}

	private Settings $settings;
	private CategoryCatalog $category_catalog;
	private ?FrontendAssets $frontend_assets;

	public function __construct(
		Settings $settings,
		CategoryCatalog $category_catalog,
		?FrontendAssets $frontend_assets = null
	) {
		$this->settings         = $settings;
		$this->category_catalog = $category_catalog;
		$this->frontend_assets  = $frontend_assets;
	}

	public function is_available(): bool {
		if ( ! $this->settings->is_cross_page_waypoints_enabled() ) {
			return false;
		}

		if ( '' === $this->get_planner_page_url() ) {
			return false;
		}

		return (bool) apply_filters(
			'waypoints_cross_page_waypoints_available',
			true,
			self::FEATURE_KEY,
			$this->settings->get_planner_page_id()
		);
	}

	public function is_planner_page(): bool {
		$planner_page_id = $this->settings->get_planner_page_id();

		return $planner_page_id > 0 && get_queried_object_id() === $planner_page_id;
	}

	public function get_planner_page_url(): string {
		$planner_page_id = $this->settings->get_planner_page_id();

		if ( $planner_page_id <= 0 ) {
			return '';
		}

		if ( function_exists( 'get_post_status' ) ) {
			$status = get_post_status( $planner_page_id );

			if ( 'publish' !== $status ) {
				return '';
			}
		}

		$permalink = get_permalink( $planner_page_id );

		return is_string( $permalink ) && '' !== $permalink ? $permalink : '';
	}

	public function build_planner_url( string $place_id = '', array $args = [] ): string {
		if ( ! $this->is_available() ) {
			return '';
		}

		$url    = $this->get_planner_page_url();
		$params = [];

		$place_id = Settings::sanitize_place_id( $place_id );

		if ( '' !== $place_id ) {
			$params['waypoints'] = [ $place_id ];
		}

		$category = $this->sanitize_known_category( $args['category'] ?? '' );

		if ( '' !== $category ) {
			$params['category'] = $category;
		}

		return [] === $params ? $url : add_query_arg( $params, $url );
	}

	public function build_add_link( string $place_id, array $args = [] ): string {
		if ( ! $this->is_available() ) {
			return '';
		}

		$place_id = Settings::sanitize_place_id( $place_id );

		if ( '' === $place_id ) {
			return '';
		}

		$category    = $this->sanitize_known_category( $args['category'] ?? '' );
		$label       = $this->sanitize_visible_label( $args['label'] ?? __( 'Add to waypoints', 'waypoints-trip-planner' ) );
		$place_label = trim( self::scalar_to_string( $args['place_label'] ?? '' ) );
		$url         = $this->build_planner_url(
			$place_id,
			[
				'category' => $category,
			]
		);

		if ( '' === $url ) {
			return '';
		}

		$attributes = [
			'href'                    => esc_url( $url ),
			'class'                   => esc_attr( implode( ' ', $this->sanitize_classes( $args['class'] ?? '' ) ) ),
			'data-waypoints-place-id' => esc_attr( $place_id ),
		];

		if ( '' !== $category ) {
			$attributes['data-waypoints-category'] = esc_attr( $category );
		}

		if ( '' !== $place_label ) {
			$attributes['data-waypoints-place-label'] = esc_attr( $place_label );
		}

		$attribute_markup = ' data-waypoints-add';

		foreach ( $attributes as $name => $value ) {
			$attribute_markup .= sprintf( ' %s="%s"', $name, $value );
		}

		$place_context = '' !== $place_label
			? sprintf(
				' <span class="waypoints-screen-reader-text">%s</span>',
				esc_html( $place_label )
			)
			: '';

		return sprintf(
			'<a%1$s>%2$s%3$s</a><span data-waypoints-notice hidden> <span></span> <a></a></span>',
			$attribute_markup,
			esc_html( $label ),
			$place_context
		);
	}

	public function enqueue_assets(): void {
		if ( null === $this->frontend_assets || ! $this->is_available() || $this->is_planner_page() ) {
			return;
		}

		$this->frontend_assets->enqueue_cross_page( $this->build_asset_config() );
	}

	private function build_asset_config(): array {
		return [
			'storageKey'   => self::storage_key(),
			'plannerUrl'   => $this->build_planner_url(),
			'maxWaypoints' => $this->settings->get_max_waypoints(),
			'strings'      => [
				'tabLabelSingle'     => __( '{count} waypoint', 'waypoints-trip-planner' ),
				'tabLabelPlural'     => __( '{count} waypoints', 'waypoints-trip-planner' ),
				'tabAriaSingle'      => __( 'Open planner with {count} waypoint', 'waypoints-trip-planner' ),
				'tabAriaPlural'      => __( 'Open planner with {count} waypoints', 'waypoints-trip-planner' ),
				'addedSingle'        => __( 'Waypoint added.', 'waypoints-trip-planner' ),
				'addedPlural'        => __( 'Waypoint added. {count} waypoints saved.', 'waypoints-trip-planner' ),
				'alreadyAdded'       => __( 'That waypoint is already saved.', 'waypoints-trip-planner' ),
				'limitReached'       => __( 'The waypoint limit has been reached.', 'waypoints-trip-planner' ),
				'manageTrip'         => __( 'Open the planner to remove a stop', 'waypoints-trip-planner' ),
				'openStop'           => __( 'Open this stop in the planner', 'waypoints-trip-planner' ),
				'storageUnavailable' => __( 'Your browser could not save this waypoint.', 'waypoints-trip-planner' ),
			],
		];
	}

	private function sanitize_known_category( mixed $category ): string {
		$category = sanitize_key( self::scalar_to_string( $category ) );

		return '' !== $category && array_key_exists( $category, $this->category_catalog->get_all() ) ? $category : '';
	}

	private function sanitize_visible_label( mixed $label ): string {
		$label = trim( self::scalar_to_string( $label ) );

		return '' !== $label ? $label : __( 'Add to waypoints', 'waypoints-trip-planner' );
	}

	private function sanitize_classes( mixed $classes ): array {
		$class_list = [ 'waypoints-add-link' ];

		$raw_classes = preg_split( '/\s+/', self::scalar_to_string( $classes ) );

		foreach ( is_array( $raw_classes ) ? $raw_classes : [] as $class ) {
			$class = sanitize_html_class( $class );

			if ( '' !== $class && ! in_array( $class, $class_list, true ) ) {
				$class_list[] = $class;
			}
		}

		return $class_list;
	}

	private static function scalar_to_string( mixed $value ): string {
		if ( is_bool( $value ) ) {
			return $value ? '1' : '0';
		}

		return is_scalar( $value ) ? (string) $value : '';
	}
}

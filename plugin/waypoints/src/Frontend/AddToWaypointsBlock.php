<?php
declare( strict_types=1 );

namespace Acodebeard\PlanYourDay\Frontend;

use Acodebeard\PlanYourDay\Google\GoogleApiClientInterface;
use Acodebeard\PlanYourDay\Planner\CategoryCatalog;
use Acodebeard\PlanYourDay\Settings\Settings;

defined( 'ABSPATH' ) || exit;

final class AddToWaypointsBlock {
	public const NAME = 'waypoints/add-to-waypoints';
	private const LOOKUP_ACTION = 'waypoints_add_to_waypoints_place_lookup';
	private const LOOKUP_NONCE_ACTION = 'waypoints_add_to_waypoints_place_lookup';
	private const LOOKUP_MIN_LENGTH = 3;
	private const LOOKUP_RESULT_LIMIT = 8;

	private Settings $settings;
	private CategoryCatalog $category_catalog;
	private CrossPageWaypoints $cross_page_waypoints;
	private GoogleApiClientInterface $google_api_client;

	public function __construct(
		Settings $settings,
		CategoryCatalog $category_catalog,
		CrossPageWaypoints $cross_page_waypoints,
		GoogleApiClientInterface $google_api_client
	) {
		$this->settings             = $settings;
		$this->category_catalog     = $category_catalog;
		$this->cross_page_waypoints = $cross_page_waypoints;
		$this->google_api_client    = $google_api_client;
	}

	public function register(): void {
		add_action( 'wp_ajax_' . self::LOOKUP_ACTION, [ $this, 'handle_place_lookup_request' ] );

		if ( ! function_exists( 'register_block_type_from_metadata' ) ) {
			return;
		}

		register_block_type_from_metadata(
			PLAN_YOUR_DAY_PLUGIN_DIR . 'blocks/add-to-waypoints',
			[
				'render_callback' => [ $this, 'render' ],
			]
		);

		$settings = wp_json_encode( $this->build_editor_settings() );

		if ( is_string( $settings ) ) {
			wp_add_inline_script(
				FrontendAssets::ADD_TO_WAYPOINTS_BLOCK_EDITOR_SCRIPT_HANDLE,
				'window.waypointsAddToWaypointsBlock = ' . $settings . ';',
				'before'
			);
		}
	}

	public function render( array $attributes = [], string $content = '', mixed $block = null ): string {
		unset( $content, $block );

		$place_id = Settings::sanitize_place_id( $attributes['placeId'] ?? '' );

		if ( '' === $place_id ) {
			return '';
		}

		return $this->cross_page_waypoints->build_add_link(
			$place_id,
			[
				'category'    => $attributes['category'] ?? '',
				'label'       => $attributes['label'] ?? '',
				'place_label' => $this->sanitize_plain_label( $attributes['placeLabel'] ?? '' ),
				'class'       => trim(
					'wp-block-waypoints-add-to-waypoints ' .
					$this->sanitize_class_attribute( $attributes['className'] ?? '' )
				),
			]
		);
	}

	/**
	 * @return array{places:array<int,array{id:string,label:string,address:string}>,error:string}
	 */
	public function lookup_places( string $query ): array {
		if ( ! $this->cross_page_waypoints->is_available() ) {
			return [
				'places' => [],
				'error'  => $this->lookup_disabled_message(),
			];
		}

		$query = $this->normalize_lookup_query( $query );

		if ( strlen( $query ) < self::LOOKUP_MIN_LENGTH ) {
			return [
				'places' => [],
				'error'  => sprintf(
					/* translators: %d: minimum character count. */
					__( 'Enter at least %d characters to search Google places.', 'waypoints-trip-planner' ),
					self::LOOKUP_MIN_LENGTH
				),
			];
		}

		$result = $this->google_api_client->text_search(
			$query,
			$this->settings->get_default_location_latitude(),
			$this->settings->get_default_location_longitude()
		);

		if ( ! $result->is_success() ) {
			return [
				'places' => [],
				'error'  => '' !== $result->message()
					? $result->message()
					: __( 'Google place lookup is unavailable right now.', 'waypoints-trip-planner' ),
			];
		}

		return [
			'places' => $this->format_lookup_results( (array) ( $result->data()['places'] ?? [] ) ),
			'error'  => '',
		];
	}

	public function handle_place_lookup_request(): void {
		if ( ! current_user_can( 'edit_posts' ) ) {
			wp_send_json_error(
				[
					'message' => __( 'You do not have permission to search Google places for Waypoints blocks.', 'waypoints-trip-planner' ),
				],
				403
			);
		}

		if ( ! check_ajax_referer( self::LOOKUP_NONCE_ACTION, 'nonce', false ) ) {
			wp_send_json_error(
				[
					'message' => __( 'The place lookup request could not be verified. Refresh the editor and try again.', 'waypoints-trip-planner' ),
				],
				403
			);
		}

		if ( ! $this->cross_page_waypoints->is_available() ) {
			wp_send_json_error( [ 'message' => $this->lookup_disabled_message() ], 403 );
		}

		if ( ! isset( $_POST['query'] ) || ! is_string( $_POST['query'] ) ) {
			wp_send_json_error( [ 'message' => __( 'Submit a place name to search.', 'waypoints-trip-planner' ) ], 400 );
		}

		$rate_limit_error = $this->validate_lookup_rate_limit();

		if ( '' !== $rate_limit_error ) {
			wp_send_json_error(
				[
					'message' => $rate_limit_error,
				],
				429
			);
		}

		$result = $this->lookup_places( sanitize_text_field( wp_unslash( $_POST['query'] ) ) );

		if ( '' !== $result['error'] ) {
			wp_send_json_error(
				[
					'message' => $result['error'],
					'places'  => $result['places'],
				],
				400
			);
		}

		wp_send_json_success(
			[
				'places' => $result['places'],
			]
		);
	}

	private function lookup_disabled_message(): string {
		return __( 'Place search and this link are unavailable. Enable cross-page waypoints and select a published planner page in Waypoints settings.', 'waypoints-trip-planner' );
	}

	private function build_editor_settings(): array {
		$available = $this->cross_page_waypoints->is_available();

		return [
			'ajaxUrl'              => $available ? admin_url( 'admin-ajax.php' ) : '',
			'placeLookupAction'    => self::LOOKUP_ACTION,
			'placeLookupNonce'     => $available ? wp_create_nonce( self::LOOKUP_NONCE_ACTION ) : '',
			'placeLookupDisabled'  => $available ? '' : $this->lookup_disabled_message(),
			'placeLookupMinLength' => self::LOOKUP_MIN_LENGTH,
			'categoryOptions'      => $this->build_category_options(),
			'strings'              => [
				'defaultLabel' => __( 'Add to waypoints', 'waypoints-trip-planner' ),
			],
		];
	}

	private function build_category_options(): array {
		$options = [
			[
				'label' => __( 'No category selected', 'waypoints-trip-planner' ),
				'value' => '',
			],
		];

		foreach ( $this->category_catalog->get_all() as $category_key => $category ) {
			$options[] = [
				'label' => (string) ( $category['label'] ?? $category_key ),
				'value' => (string) $category_key,
			];
		}

		return $options;
	}

	/**
	 * @param array<int,array<string,mixed>> $raw_places
	 * @return array<int,array{id:string,label:string,address:string}>
	 */
	private function format_lookup_results( array $raw_places ): array {
		$places = [];

		foreach ( array_slice( $raw_places, 0, self::LOOKUP_RESULT_LIMIT ) as $place ) {
			$place_id = Settings::sanitize_place_id( $place['id'] ?? '' );
			$label    = $this->sanitize_plain_label( $place['label'] ?? '' );
			$address  = $this->sanitize_plain_label( $place['address'] ?? '' );

			if ( '' === $place_id || ( '' === $label && '' === $address ) ) {
				continue;
			}

			$places[] = [
				'id'      => $place_id,
				'label'   => '' !== $label ? $label : $address,
				'address' => $address,
			];
		}

		return $places;
	}

	private function validate_lookup_rate_limit(): string {
		$user_id       = function_exists( 'get_current_user_id' ) ? (int) get_current_user_id() : 0;
		$rate_key      = 'waypoints_add_block_place_lookup_rate_' . $user_id;
		$request_limit = (int) apply_filters( 'waypoints_add_block_place_lookup_rate_limit', 20, $user_id );
		$request_limit = max( 1, $request_limit );
		$request_count = (int) get_transient( $rate_key );

		if ( $request_count >= $request_limit ) {
			return __( 'Google place lookup is temporarily limited. Please wait a minute and try again.', 'waypoints-trip-planner' );
		}

		set_transient( $rate_key, $request_count + 1, 60 );

		return '';
	}

	private function normalize_lookup_query( string $query ): string {
		$query = html_entity_decode( sanitize_text_field( $query ), ENT_QUOTES | ENT_HTML5, $this->site_charset() );
		$query = str_replace( "\xc2\xa0", ' ', $query );
		$query = preg_replace( '/\s+/', ' ', $query );
		$query = is_string( $query ) ? trim( $query ) : '';

		return substr( $query, 0, 120 );
	}

	private function sanitize_plain_label( mixed $value ): string {
		if ( is_bool( $value ) ) {
			$value = $value ? '1' : '0';
		}

		$value = is_scalar( $value ) ? (string) $value : '';
		$value = html_entity_decode( sanitize_text_field( $value ), ENT_QUOTES | ENT_HTML5, $this->site_charset() );
		$value = str_replace( "\xc2\xa0", ' ', $value );
		$value = preg_replace( '/\s+/', ' ', $value );

		return is_string( $value ) ? substr( trim( $value ), 0, 120 ) : '';
	}

	private function site_charset(): string {
		if ( ! function_exists( 'get_bloginfo' ) ) {
			return 'UTF-8';
		}

		$charset = get_bloginfo( 'charset' );

		return is_string( $charset ) && '' !== $charset ? $charset : 'UTF-8';
	}

	private function sanitize_class_attribute( mixed $classes ): string {
		$class_list  = [];
		$raw_classes = preg_split( '/\s+/', $this->scalar_to_string( $classes ) );

		foreach ( is_array( $raw_classes ) ? $raw_classes : [] as $class ) {
			$class = sanitize_html_class( $class );

			if ( '' !== $class && ! in_array( $class, $class_list, true ) ) {
				$class_list[] = $class;
			}
		}

		return implode( ' ', $class_list );
	}

	private function scalar_to_string( mixed $value ): string {
		if ( is_bool( $value ) ) {
			return $value ? '1' : '0';
		}

		return is_scalar( $value ) ? (string) $value : '';
	}
}

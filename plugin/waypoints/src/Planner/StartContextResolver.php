<?php
declare( strict_types=1 );

namespace Acodebeard\PlanYourDay\Planner;

use Acodebeard\PlanYourDay\Settings\Settings;

defined( 'ABSPATH' ) || exit;

final class StartContextResolver {
	private Settings $settings;

	public function __construct( Settings $settings ) {
		$this->settings = $settings;
	}

	/** @return array{latitude: float, longitude: float}|null */
	public static function current_coordinates( mixed $latitude, mixed $longitude ): ?array {
		if (
			! ( is_float( $latitude ) || is_int( $latitude ) ) ||
			! ( is_float( $longitude ) || is_int( $longitude ) ) ||
			! is_finite( $latitude ) || ! is_finite( $longitude ) ||
			abs( $latitude ) > 90 || abs( $longitude ) > 180
		) {
			return null;
		}

		return [
			'latitude'  => round( $latitude, 4 ),
			'longitude' => round( $longitude, 4 ),
		];
	}

	/**
	 * @return array{
	 *     search_area: string,
	 *     preview_start_label: string,
	 *     handoff_start_label: string,
	 *     handoff_summary: string,
	 *     use_current_handoff: bool,
	 *     directions_origin: string|null,
	 *     messages: array<int, array{type: string, text: string}>
	 * }
	 */
	public function resolve( string $start_mode, string $custom_start, ?array $coordinates = null ): array {
		$allowed_modes          = $this->settings->get_allowed_start_modes();
		$default_location_label = $this->settings->get_default_location_label();
		$default_address        = $this->settings->get_default_location_address();
		$custom_start           = trim( sanitize_text_field( $custom_start ) );
		$start_mode             = sanitize_key( $start_mode );

		if ( ! in_array( $start_mode, $allowed_modes, true ) ) {
			$start_mode = Settings::START_MODE_DEFAULT;
		}

		if ( '' === $default_location_label ) {
			$default_location_label = __( 'Default location', 'waypoints-trip-planner' );
		}

		$preview_start_label = $default_location_label;
		$handoff_start_label = $default_location_label;
		$handoff_summary     = $default_location_label;
		$search_area         = $default_address;
		$directions_origin   = $default_address;
		$messages            = [];
		$use_current_handoff = false;

		if ( Settings::START_MODE_CURRENT === $start_mode ) {
			$search_area         = null === $coordinates ? '' : sprintf( '%.4F,%.4F', $coordinates['latitude'], $coordinates['longitude'] );
			$preview_start_label = __( 'your current location', 'waypoints-trip-planner' );
			$handoff_start_label = __( 'Current location', 'waypoints-trip-planner' );
			$handoff_summary     = __( 'your current location', 'waypoints-trip-planner' );
			$directions_origin   = null;
			$use_current_handoff = true;
		} elseif ( Settings::START_MODE_CUSTOM === $start_mode && '' !== $custom_start ) {
			$search_area         = $custom_start;
			$preview_start_label = $custom_start;
			$handoff_start_label = $custom_start;
			$handoff_summary     = $custom_start;
			$directions_origin   = $custom_start;
		} elseif ( Settings::START_MODE_CUSTOM === $start_mode ) {
			$handoff_start_label = __( 'Default location fallback', 'waypoints-trip-planner' );
			$handoff_summary     = __( 'the default location until a custom starting point is provided', 'waypoints-trip-planner' );
			$messages[]          = [
				'type' => 'warning',
				'text' => __( 'Add a custom address to replace the default fallback before finalizing the trip start.', 'waypoints-trip-planner' ),
			];
		}

		return [
			'search_area'         => $search_area,
			'preview_start_label' => $preview_start_label,
			'handoff_start_label' => $handoff_start_label,
			'handoff_summary'     => $handoff_summary,
			'use_current_handoff' => $use_current_handoff,
			'directions_origin'   => $directions_origin,
			'messages'            => $messages,
		];
	}
}

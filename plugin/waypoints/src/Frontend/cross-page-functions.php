<?php
declare( strict_types=1 );

use Acodebeard\PlanYourDay\Plugin;

defined( 'ABSPATH' ) || exit;

if ( ! function_exists( 'waypoints_build_planner_url' ) ) {
	function waypoints_build_planner_url( string $place_id = '', array $args = [] ): string {
		return Plugin::instance()->cross_page_waypoints()->build_planner_url( $place_id, $args );
	}
}

if ( ! function_exists( 'waypoints_build_add_link' ) ) {
	function waypoints_build_add_link( string $place_id, array $args = [] ): string {
		return Plugin::instance()->cross_page_waypoints()->build_add_link( $place_id, $args );
	}
}

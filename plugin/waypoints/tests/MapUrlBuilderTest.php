<?php
declare( strict_types=1 );

namespace Acodebeard\PlanYourDay\Tests;

use Acodebeard\PlanYourDay\Planner\MapUrlBuilder;
use PHPUnit\Framework\TestCase;

final class MapUrlBuilderTest extends TestCase {
	public function test_google_urls_preserve_address_punctuation_and_route_parameters(): void {
		$builder = new MapUrlBuilder();
		$origin  = 'A & B Plaza #3';
		$stops   = [
			[ 'id' => 'first', 'address' => '849VCWC8+R9' ],
			[ 'id' => 'last', 'address' => '10 Main St #3' ],
		];

		self::assertStringContainsString( 'q=A%20%26%20B%20Plaza%20%233', $builder->build_embed_search_url( 'key', $origin ) );
		self::assertStringContainsString( 'query=A%20%26%20B%20Plaza%20%233', $builder->build_search_handoff_url( $origin ) );
		$embed = $builder->build_embed_directions_url( 'key', $origin, $stops, 'driving' );
		$maps  = $builder->build_directions_handoff_url( $origin, $stops, 'driving' );
		parse_str( (string) parse_url( $embed, PHP_URL_QUERY ), $preview );
		parse_str( (string) parse_url( $maps, PHP_URL_QUERY ), $directions );
		self::assertSame( $origin, $preview['origin'] );
		self::assertSame( 'driving', $preview['mode'] );
		self::assertSame( 'place_id:first', $preview['waypoints'] );
		self::assertSame( 'place_id:last', $preview['destination'] );
		self::assertSame( $origin, $directions['origin'] );
		self::assertSame( 'driving', $directions['travelmode'] );
		self::assertSame( '849VCWC8+R9', $directions['waypoints'] );
		self::assertSame( 'first', $directions['waypoint_place_ids'] );
		self::assertSame( '10 Main St #3', $directions['destination'] );
		self::assertSame( 'last', $directions['destination_place_id'] );
	}

	public function test_only_driving_overrides_walking(): void {
		self::assertSame( 'driving', MapUrlBuilder::normalize_travel_mode( 'driving' ) );
		foreach ( [ null, 'walking', 'transit', [ 'driving' ], 'driving&avoid=tolls' ] as $mode ) {
			self::assertSame( 'walking', MapUrlBuilder::normalize_travel_mode( $mode ) );
		}
	}

	public function test_build_search_query_does_not_append_area_to_near_me_terms(): void {
		$builder = new MapUrlBuilder();

		self::assertSame( 'Coffee near me', $builder->build_search_query( 'Coffee near me', 'Test Harbor' ) );
		self::assertSame( 'Coffee near me', $builder->build_search_query( 'Coffee near me', 'Test Harbor', true ) );
		self::assertSame( 'Coffee near Test Harbor', $builder->build_search_query( 'Coffee', 'Test Harbor' ) );
	}
}

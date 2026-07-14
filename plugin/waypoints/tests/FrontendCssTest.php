<?php
declare( strict_types=1 );

namespace Acodebeard\PlanYourDay\Tests;

use PHPUnit\Framework\TestCase;

final class FrontendCssTest extends TestCase {
	public function test_start_option_buttons_have_hover_state(): void {
		$css = $this->fixture( 'assets/css/plan.css' );

		self::assertStringContainsString(
			'.plan-your-day__start-option:hover .plan-your-day__start-option-body',
			$css
		);
		self::assertStringContainsString(
			'.plan-your-day__start-option:active .plan-your-day__start-option-body',
			$css
		);
		self::assertStringContainsString( 'border-color: var(--pyd-accent-border);', $css );
		self::assertStringContainsString( 'box-shadow: var(--pyd-item-hover-shadow);', $css );
	}

	public function test_frontend_motion_uses_consistent_timing_and_honors_reduced_motion(): void {
		$css = $this->fixture( 'assets/css/plan.css' );

		self::assertStringContainsString( '--pyd-motion-duration: 180ms;', $css );
		self::assertStringContainsString( '--pyd-motion-easing: ease;', $css );
		self::assertStringContainsString( 'transition-duration: var(--pyd-motion-duration);', $css );
		self::assertStringContainsString( 'transition-timing-function: var(--pyd-motion-easing);', $css );
		self::assertStringNotContainsString( 'transition: transform 0.18s ease;', $css );
		self::assertStringNotContainsString( '0.2s ease', $css );
		self::assertStringContainsString( '@media (prefers-reduced-motion: reduce) {', $css );
		self::assertStringContainsString( 'animation: none !important;', $css );
		self::assertStringContainsString( 'transition: none !important;', $css );
		self::assertStringContainsString( 'scroll-behavior: auto !important;', $css );
	}

	private function fixture( string $path ): string {
		$content = file_get_contents( dirname( __DIR__ ) . '/' . $path );

		self::assertIsString( $content );

		return $content;
	}
}

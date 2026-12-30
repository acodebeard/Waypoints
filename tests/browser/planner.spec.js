const { test, expect } = require('@playwright/test');

const START_PANEL_ANIMATION_MS = 480;
const WAYPOINTS_STORAGE_KEY = 'waypointsTripState:v1';

function trackBrowserErrors(page) {
  const errors = [];

  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });

  page.on('pageerror', (error) => {
    errors.push(error.message);
  });

  return async () => {
    expect(errors).toEqual([]);
  };
}

function isPlannerResponse(response, routeName) {
  if (response.request().method() !== 'POST') {
    return false;
  }

  return new URL(response.url()).pathname === `/wp-json/waypoints/v1/${routeName}`;
}

async function waitForPlannerResponse(page, routeName, action) {
  const [response] = await Promise.all([
    page.waitForResponse((candidate) => isPlannerResponse(candidate, routeName)),
    action(),
  ]);

  expect(response.ok()).toBeTruthy();

  return response;
}

test.beforeEach(async ({ request }) => {
  const response = await request.post('/__reset');
  expect(response.status()).toBe(204);
});

test('planner assets stay scoped to planner renders', async ({ page }) => {
  const assertNoBrowserErrors = trackBrowserErrors(page);

  await page.goto('/plain');
  await expect(page.locator('[data-plan-root]')).toHaveCount(0);
  await expect(page.locator('link[href*="plan.min.css"]')).toHaveCount(0);
  await expect(page.locator('script[src*="plan.min.js"]')).toHaveCount(0);
  await expect(page.locator('link[href*="cross-page-waypoints.min.css"]')).toHaveCount(0);
  await expect(page.locator('script[src*="cross-page-waypoints.min.js"]')).toHaveCount(0);

  await page.goto('/shortcode');
  await expect(page.locator('[data-plan-root]')).toBeVisible();
  await expect(page.locator('link[href*="plan.min.css"]')).toHaveCount(1);
  await expect(page.locator('script[src*="plan.min.js"]')).toHaveCount(1);

  await page.goto('/block');
  await expect(page.locator('[data-plan-root]')).toBeVisible();
  await expect(page.locator('link[href*="plan.min.css"]')).toHaveCount(1);
  await expect(page.locator('script[src*="plan.min.js"]')).toHaveCount(1);

  await assertNoBrowserErrors();
});

test('disabled cross-page waypoints does not render external CTAs or global assets', async ({ page }) => {
  const assertNoBrowserErrors = trackBrowserErrors(page);

  await page.goto('/external');

  await expect(page.locator('[data-plan-root]')).toHaveCount(0);
  await expect(page.locator('[data-waypoints-add]')).toHaveCount(0);
  await expect(page.locator('[data-waypoints-side-tab]')).toHaveCount(0);
  await expect(page.locator('link[href*="cross-page-waypoints.min.css"]')).toHaveCount(0);
  await expect(page.locator('script[src*="cross-page-waypoints.min.js"]')).toHaveCount(0);

  await assertNoBrowserErrors();
});

test('cross-page add link stores, dedupes, links, hydrates planner, and clears state', async ({
  page,
  request,
}) => {
  const assertNoBrowserErrors = trackBrowserErrors(page);
  const enableResponse = await request.post('/__enable-cross-page');
  expect(enableResponse.status()).toBe(204);

  await page.goto('/external');
  await expect(page.locator('[data-plan-root]')).toHaveCount(0);
  await expect(page.locator('link[href*="cross-page-waypoints.min.css"]')).toHaveCount(1);
  await expect(page.locator('script[src*="cross-page-waypoints.min.js"]')).toHaveCount(1);

  const addLink = page.locator('[data-waypoints-add][data-waypoints-place-id="coffee-1"]');
  await expect(addLink).toBeVisible();
  await expect(page.locator('[data-waypoints-side-tab]')).toHaveCount(0);

  const externalUrl = page.url();
  await addLink.click();
  await expect(page).toHaveURL(externalUrl);

  const sideTab = page.locator('[data-waypoints-side-tab]');
  await expect(sideTab).toBeVisible();
  await expect(sideTab).toHaveText('1 waypoint');
  await expect
    .poll(() =>
      page.evaluate((key) => sessionStorage.getItem(key), WAYPOINTS_STORAGE_KEY)
    )
    .toBe(JSON.stringify({ selectedWaypointIds: ['coffee-1'] }));

  await addLink.click();
  await expect(sideTab).toHaveText('1 waypoint');
  await expect
    .poll(() =>
      page.evaluate((key) => sessionStorage.getItem(key), WAYPOINTS_STORAGE_KEY)
    )
    .toBe(JSON.stringify({ selectedWaypointIds: ['coffee-1'] }));

  const tabHref = await sideTab.getAttribute('href');
  expect(tabHref).toContain('/planner');
  expect(tabHref).toContain('waypoints%5B0%5D=coffee-1');

  await page.goto('/planner');
  await expect(page.locator('[data-waypoints-side-tab]')).toHaveCount(0);
  await expect(page.locator('[data-plan-root]')).toBeVisible();
  await expect(page.locator('[data-plan-trip-list] > li')).toHaveCount(1);
  await expect(page.locator('[data-plan-trip-list]')).toContainText('Harbor Coffee');

  await waitForPlannerResponse(page, 'route', () => page.locator('[data-plan-clear-trip]').click());
  await expect(page.locator('[data-plan-trip-empty]')).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate((key) => sessionStorage.getItem(key), WAYPOINTS_STORAGE_KEY)
    )
    .toBeNull();

  await page.goto('/external');
  await expect(page.locator('[data-waypoints-side-tab]')).toHaveCount(0);

  await assertNoBrowserErrors();
});

test('shortcode planner covers browse, load more, add, reorder, remove, and clear-trip flow', async ({
  page,
  request,
}) => {
  const assertNoBrowserErrors = trackBrowserErrors(page);
  const initialHtmlResponse = await request.get('/shortcode');
  const initialHtml = await initialHtmlResponse.text();

  expect(initialHtml).toContain('data-plan-waypoint-status');
  expect(initialHtml).toContain('Add some waypoints!');

  await page.goto('/shortcode');
  await expect(page.locator('[data-plan-root]')).toBeVisible();
  await expect(page.locator('[data-plan-start-toggle]')).toBeVisible();

  const coffeeButton = page.locator('[data-plan-category-button][data-category-key="coffee"]');
  await coffeeButton.focus();
  await waitForPlannerResponse(page, 'browse', () => page.keyboard.press('Enter'));

  const results = page.locator('[data-plan-results-list] > li');
  await expect(results).toHaveCount(2);
  await expect(results.nth(0)).toContainText('Harbor Coffee');
  await expect(results.nth(1)).toContainText('Sunrise Cafe');
  await expect(page.locator('[data-plan-load-more-button]')).toBeVisible();

  await waitForPlannerResponse(page, 'browse', () =>
    page.locator('[data-plan-load-more-button]').click()
  );

  await expect(results).toHaveCount(4);
  await expect(results.nth(2)).toContainText('Coastal Roasters');
  await expect(results.nth(3)).toContainText('Boardwalk Espresso');
  await expect(page.locator('[data-plan-load-more-button]')).toHaveCount(0);

  const waypointStatus = page.locator('[data-plan-waypoint-status]');
  await expect(waypointStatus).toBeVisible();
  await expect(waypointStatus).toHaveText('Add some waypoints!');

  const firstAddButton = page.locator('[data-plan-results-list] button[data-place-id="coffee-1"]');
  await firstAddButton.scrollIntoViewIfNeeded();
  const scrollBeforeAdd = await page.evaluate(() => window.scrollY);

  await waitForPlannerResponse(page, 'route', () =>
    firstAddButton.click()
  );

  const tripItems = page.locator('[data-plan-trip-list] > li');
  await expect(tripItems).toHaveCount(1);
  await expect(tripItems.nth(0)).toContainText('Harbor Coffee');
  await expect(waypointStatus).toHaveText('1 waypoint added');
  const scrollAfterAdd = await page.evaluate(() => window.scrollY);
  expect(Math.abs(scrollAfterAdd - scrollBeforeAdd)).toBeLessThanOrEqual(1);
  await expect(
    page.locator('[data-waypoint-id="coffee-1"] button[name="remove_waypoint"]')
  ).not.toBeFocused();

  await waypointStatus.click();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const previewCard = document.querySelector('[data-plan-preview-card]');

        return previewCard instanceof HTMLElement ? Math.round(previewCard.getBoundingClientRect().top) : -1;
      })
    )
    .toBeLessThan(80);

  await waitForPlannerResponse(page, 'route', () =>
    page.locator('[data-plan-results-list] button[data-place-id="coffee-2"]').click()
  );

  await expect(tripItems).toHaveCount(2);
  await expect(tripItems.nth(1)).toContainText('Sunrise Cafe');
  await expect(waypointStatus).toHaveText('2 waypoints added');
  await expect(
    page.locator('[data-waypoint-id="coffee-2"] button[name="remove_waypoint"]')
  ).not.toBeFocused();

  await page.locator('button[name="move_waypoint"][value="coffee-2:up"]').click();

  await expect(tripItems.nth(0)).toContainText('Sunrise Cafe');
  await expect(page.locator('[data-plan-trip-heading]')).toBeFocused();

  await waitForPlannerResponse(page, 'route', () =>
    page.locator('[data-waypoint-id="coffee-1"] button[name="remove_waypoint"]').click()
  );

  await expect(tripItems).toHaveCount(1);
  await expect(tripItems.nth(0)).toContainText('Sunrise Cafe');
  await expect(
    page.locator('[data-waypoint-id="coffee-2"] button[name="remove_waypoint"]')
  ).toBeFocused();

  await waitForPlannerResponse(page, 'route', () => page.locator('[data-plan-clear-trip]').click());

  await expect(page.locator('[data-plan-trip-empty]')).toBeVisible();
  await expect(waypointStatus).toHaveText('Add some waypoints!');
  await expect(page.locator('[data-plan-trip-heading]')).toBeFocused();

  await assertNoBrowserErrors();
});

test('block render boots the planner and category browse works', async ({ page }) => {
  const assertNoBrowserErrors = trackBrowserErrors(page);

  await page.goto('/block');
  await expect(page.locator('[data-plan-root]')).toBeVisible();
  await expect(page.locator('[data-plan-start-toggle]')).toBeVisible();

  await waitForPlannerResponse(page, 'browse', () =>
    page.locator('[data-plan-category-button][data-category-key="food"]').click()
  );

  await expect(page.locator('[data-plan-results-list]')).toContainText('Harbor Bistro');
  await expect(page.locator('[data-plan-results-list]')).toContainText('Market Kitchen');

  await assertNoBrowserErrors();
});

test('current location updates nearby results and keeps the selected trip', async ({ page, context }) => {
  const assertNoBrowserErrors = trackBrowserErrors(page);
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 37.776213, longitude: -122.417012 });
  await page.goto('/shortcode');
  await waitForPlannerResponse(page, 'browse', () => page.locator('[data-category-key="coffee"][data-plan-category-button]').click());
  const distances = page.locator('.plan-your-day__result-distance');
  await expect(distances.first()).toContainText('Test Harbor');
  await waitForPlannerResponse(page, 'route', () =>
    page.locator('[data-plan-action="add-waypoint"][data-place-id="coffee-1"]').click()
  );
  const current = page.locator('input[value="current"]');
  await current.focus();
  const response = await waitForPlannerResponse(page, 'browse', () => current.press('Space'));
  expect(response.request().postDataJSON()).toMatchObject({
    start_mode: 'current', current_latitude: 37.7762, current_longitude: -122.417,
  });
  await expect(page.locator('[data-plan-location-status]')).toHaveText('Using your current location.');
  await expect(distances.first()).toHaveText('Less than 0.1 mi from your current location');
  await expect(page.locator('[data-plan-trip-list]')).toContainText('Harbor Coffee');
  await expect(page.locator('[data-plan-open-link]')).not.toHaveAttribute('href', /origin=/);
  const more = await waitForPlannerResponse(page, 'browse', () => page.locator('[data-plan-load-more-button]').click());
  expect(more.request().postDataJSON().current_latitude).toBe(37.7762);
  await expect(distances).toHaveCount(4);
  const route = await waitForPlannerResponse(page, 'route', () =>
    page.locator('[data-plan-action="add-waypoint"][data-place-id="coffee-2"]').click()
  );
  expect(route.request().postDataJSON().current_longitude).toBe(-122.417);
  expect(await page.evaluate(() => JSON.stringify([sessionStorage, localStorage, location.href]))).not.toContain('37.7762');
  const restored = await waitForPlannerResponse(page, 'browse', () =>
    page.locator('.plan-your-day__start-option').filter({ hasText: 'Test Harbor' }).click()
  );
  expect(restored.request().postDataJSON()).not.toHaveProperty('current_latitude');
  await expect(distances.first()).toContainText('Test Harbor');
  await expect(page.locator('[data-plan-trip-list] li')).toHaveCount(2);
  await assertNoBrowserErrors();
});

test('choosing location first waits for a search before sending coordinates and supports retry', async ({ page }) => {
  const requests = [];
  page.on('request', (request) => {
    if (request.method() === 'POST') {
      requests.push(request.postDataJSON());
    }
  });
  await page.addInitScript(() => {
    let attempts = 0;
    navigator.geolocation.getCurrentPosition = (success, failure) => {
      attempts++;
      if (attempts === 1) {
        failure({ code: 3 });
      } else {
        success({ coords: { latitude: 37.7762, longitude: -122.417 } });
      }
    };
  });
  await page.goto('/shortcode');
  const current = page.locator('.plan-your-day__start-option').filter({ hasText: 'Current location' });
  const status = page.locator('[data-plan-location-status]');
  await current.click();
  await expect(status).toContainText('took too long');
  await expect(page.locator('input[value="default"]')).toBeChecked();
  await current.click();
  await expect(status).toHaveText('Using your current location.');
  expect(requests).toEqual([]);

  const search = page.locator('[data-plan-category-search]');
  await search.fill('coffee');
  const response = await waitForPlannerResponse(page, 'browse', () => search.press('Enter'));
  expect(response.request().postDataJSON()).toMatchObject({
    category_search: 'coffee', current_latitude: 37.7762, current_longitude: -122.417,
  });
  await expect(page.locator('[data-plan-results-list]')).toContainText('Less than 0.1 mi from your current location');
});

test('location denial keeps the existing start and a link cannot trigger a lookup', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    window.lookups = 0;
    navigator.geolocation.getCurrentPosition = (_, failure) => {
      window.lookups++;
      failure({ code: 1 });
    };
  });
  await page.goto('/shortcode?start_mode=current');
  const current = page.locator('.plan-your-day__start-option').filter({ hasText: 'Current location' });
  await expect(page.locator('input[value="default"]')).toBeChecked();
  expect(await page.evaluate(() => window.lookups)).toBe(0);
  await current.click();
  await expect(page.locator('[data-plan-location-status]')).toContainText('Location access is blocked');
  await expect(page.locator('input[value="default"]')).toBeChecked();
  await current.click();
  expect(await page.evaluate(() => window.lookups)).toBe(2);
  await expect(page.locator('input[value="current"]')).not.toBeChecked();
});

test('a late location result cannot override a newer starting point', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (success) => {
      window.finishLookup = () => success({ coords: { latitude: 1, longitude: 2 } });
    };
  });
  await page.goto('/block');
  await page.locator('.plan-your-day__start-option').filter({ hasText: 'Current location' }).click();
  await expect(page.locator('[data-plan-location-status]')).toContainText('Finding your location');
  await waitForPlannerResponse(page, 'browse', () =>
    page.locator('.plan-your-day__start-option').filter({ hasText: 'Custom starting point' }).click()
  );
  await page.evaluate(() => window.finishLookup());
  await expect(page.locator('input[value="custom"]')).toBeChecked();
  await expect(page.locator('[data-plan-location-status]')).toBeEmpty();
  await expect(page.locator('[data-plan-custom-start]')).toBeEnabled();
});

test('custom start shows a found status when address results are ready', async ({ page }) => {
  const assertNoBrowserErrors = trackBrowserErrors(page);

  await page.goto('/shortcode');
  await expect(page.locator('[data-plan-root]')).toBeVisible();

  await waitForPlannerResponse(page, 'browse', () =>
    page.locator('[data-plan-category-button][data-category-key="coffee"]').click()
  );

  await waitForPlannerResponse(page, 'browse', () =>
    page.locator('.plan-your-day__start-option').filter({ hasText: 'Custom starting point' }).click()
  );

  const customStart = page.locator('[data-plan-custom-start]');
  await customStart.fill('Union Station');

  await waitForPlannerResponse(page, 'browse', () => customStart.blur());

  const customStartWrap = page.locator('[data-plan-custom-start-wrap]');
  await expect(customStartWrap).toHaveAttribute('data-plan-custom-start-state', 'found');
  await expect(page.locator('[data-plan-custom-start-indicator]')).toBeVisible();
  await expect(page.locator('[data-plan-custom-start-status]')).toHaveText(
    'Starting address found. Results are ready.'
  );
  await expect(page.locator('[data-plan-results-list]')).toContainText('Harbor Coffee');

  await customStart.fill('Not a real address');

  await waitForPlannerResponse(page, 'browse', () => customStart.blur());

  await expect(customStartWrap).toHaveAttribute('data-plan-custom-start-state', 'not_found');
  await expect(page.locator('[data-plan-custom-start-indicator]')).toBeVisible();
  await expect(page.locator('[data-plan-custom-start-status]')).toHaveText(
    'Starting address was not found.'
  );

  await assertNoBrowserErrors();
});

test('visitor color mode toggle persists across reloads', async ({ page }) => {
  const assertNoBrowserErrors = trackBrowserErrors(page);

  await page.goto('/shortcode');

  const root = page.locator('[data-plan-root]');
  const toggle = page.locator('[data-plan-color-mode-toggle]');

  await expect(root).toHaveAttribute('data-plan-color-mode', 'light');
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(root).toHaveCSS('font-family', /Noto Sans/);

  await toggle.click();

  await expect(root).toHaveAttribute('data-plan-color-mode', 'dark');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(root).toHaveCSS('--pyd-primary-text', '#232323');

  await page.reload();

  await expect(root).toHaveAttribute('data-plan-color-mode', 'dark');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');

  await assertNoBrowserErrors();
});

test('start options toggle stays usable in a narrow viewport', async ({ page }) => {
  const assertNoBrowserErrors = trackBrowserErrors(page);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/shortcode');

  const toggle = page.locator('[data-plan-start-toggle]');
  const panel = page.locator('[data-plan-start-panel]');

  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(panel).toBeVisible();

  await toggle.focus();
  await page.keyboard.press('Enter');

  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(panel).toBeHidden();

  await page.keyboard.press('Enter');

  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(panel).toBeVisible();

  await assertNoBrowserErrors();
});

test('start options stay open until manually toggled', async ({ page }) => {
  const assertNoBrowserErrors = trackBrowserErrors(page);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/shortcode');

  const panel = page.locator('[data-plan-start-panel]');

  await expect(panel).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 180));
  await page.waitForTimeout(START_PANEL_ANIMATION_MS + 100);
  await expect(panel).toBeVisible();

  await page.locator('.plan-your-day__start-option').filter({ hasText: 'Custom starting point' }).click();
  await expect(panel).toBeVisible();

  const customStartInput = page.locator('[data-plan-custom-start]');
  await customStartInput.fill('Union Station');
  await customStartInput.blur();
  await page.waitForTimeout(START_PANEL_ANIMATION_MS + 100);
  await expect(panel).toBeVisible();

  await page.locator('.plan-your-day__start-option').filter({ hasText: 'Test Harbor' }).click();
  await page.waitForTimeout(START_PANEL_ANIMATION_MS + 100);
  await expect(panel).toBeVisible();

  await assertNoBrowserErrors();
});

test('planner cards stay inside a constrained content column', async ({ page }) => {
  const assertNoBrowserErrors = trackBrowserErrors(page);

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/narrow-shortcode');
  await expect(page.locator('[data-plan-root]')).toBeVisible();

  const overflow = await page.evaluate(() => {
    const surface = document.querySelector('.plan-your-day__surface');
    const cards = Array.from(document.querySelectorAll('.plan-your-day__card'));

    if (!(surface instanceof HTMLElement)) {
      return ['planner surface was not rendered'];
    }

    const surfaceRect = surface.getBoundingClientRect();

    return cards
      .map((card) => {
        const cardRect = card.getBoundingClientRect();

        return {
          className: card.className,
          leftOverflow: Math.max(0, surfaceRect.left - cardRect.left),
          rightOverflow: Math.max(0, cardRect.right - surfaceRect.right),
        };
      })
      .filter((card) => card.leftOverflow > 0.5 || card.rightOverflow > 0.5);
  });

  expect(overflow).toEqual([]);

  await assertNoBrowserErrors();
});

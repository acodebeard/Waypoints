const { test, expect } = require('@playwright/test');

const START_PANEL_ANIMATION_MS = 480;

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
  await expect(addLink).toHaveAccessibleName('Add to waypoints Harbor Coffee');
  const storageKey = await page.evaluate(() => window.waypointsCrossPage.storageKey);
  expect(storageKey).not.toBe('waypointsTripState:v1');
  await expect(page.locator('[data-waypoints-side-tab]')).toHaveCount(0);

  const externalUrl = page.url();
  await addLink.click();
  await expect(page).toHaveURL(externalUrl);

  const sideTab = page.locator('[data-waypoints-side-tab]');
  await expect(sideTab).toBeVisible();
  await expect(sideTab).toHaveText('1 waypoint');
  await expect
    .poll(() =>
      page.evaluate((key) => sessionStorage.getItem(key), storageKey)
    )
    .toBe(JSON.stringify({ selectedWaypointIds: ['coffee-1'] }));

  await addLink.click();
  await expect(sideTab).toHaveText('1 waypoint');
  await expect
    .poll(() =>
      page.evaluate((key) => sessionStorage.getItem(key), storageKey)
    )
    .toBe(JSON.stringify({ selectedWaypointIds: ['coffee-1'] }));

  const tabHref = await sideTab.getAttribute('href');
  expect(tabHref).toContain('/planner');
  expect(new URL(tabHref).search).toBe('');

  await sideTab.click();
  await expect(page.locator('[data-waypoints-side-tab]')).toHaveCount(0);
  await expect(page.locator('[data-plan-root]')).toBeVisible();
  await expect(page.locator('[data-plan-trip-list] > li')).toHaveCount(1);
  await expect(page.locator('[data-plan-trip-list]')).toContainText('Harbor Coffee');

  await waitForPlannerResponse(page, 'route', () => page.locator('[data-plan-clear-trip]').click());
  await expect(page.locator('[data-plan-trip-empty]')).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate((key) => sessionStorage.getItem(key), storageKey)
    )
    .toBeNull();

  await page.reload();
  await expect(page.locator('[data-plan-trip-empty]')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(externalUrl);
  await expect(page.locator('[data-waypoints-side-tab]')).toHaveCount(0);
  await page.goForward();
  await expect(page.locator('[data-plan-trip-empty]')).toBeVisible();

  await assertNoBrowserErrors();
});

test('direct waypoint links are consumed once without losing unrelated URL state', async ({ page }) => {
  await page.goto('/planner?waypoints%5B0%5D=coffee-1&waypoints%5B1%5D=coffee-2&travel_mode=driving&other=value#trip');
  const rows = page.locator('[data-plan-trip-list] li');
  await expect(rows).toHaveCount(2);
  await expect(page).toHaveURL(/planner\?other=value#trip$/);
  await expect(page.getByRole('radio', { name: 'Driving' })).toBeChecked();
  await page.getByText('Walking', { exact: true }).click();
  await page.locator('button[value="coffee-2:up"]').click();
  await page.reload();
  await expect(rows.first()).toHaveAttribute('data-waypoint-id', 'coffee-2');
  await expect(page.getByRole('radio', { name: 'Walking' })).toBeChecked();
  await waitForPlannerResponse(page, 'route', () => rows.first().locator('[data-plan-action="remove-waypoint"]').click());
  await page.reload();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute('data-waypoint-id', 'coffee-1');
});

test('linked stops append without reordering duplicates or replacing a full trip', async ({ page, request }) => {
  expect((await request.post('/__enable-cross-page')).status()).toBe(204);
  await page.goto('/external');
  const { storageKey, maxWaypoints } = await page.evaluate(() => window.waypointsCrossPage);
  const saved = ['coffee-1', 'coffee-2', 'food-1', 'food-2', 'coffee-3', 'extra-a', 'extra-b'];
  expect(saved.length).toBe(maxWaypoints - 1);
  await page.evaluate(({ storageKey, saved }) => {
    sessionStorage.setItem(storageKey, JSON.stringify({ selectedWaypointIds: saved }));
  }, { storageKey, saved });
  const rows = page.locator('[data-plan-trip-list] > li');
  const order = () => rows.evaluateAll((items) => items.map((row) => row.dataset.waypointId));
  const full = [...saved, 'coffee-4'];
  await page.goto('/planner?waypoints[]=coffee-2&waypoints[]=coffee-4');
  await expect.poll(order).toEqual(full);
  await expect(page.locator('[data-plan-messages]')).not.toContainText('Your trip is full');
  await page.goto('/planner?waypoints[]=extra-c');
  await expect.poll(order).toEqual(full);
  await expect(page.locator('[data-plan-messages] [role="alert"]').first()).toContainText('Your trip is full');
  await page.reload();
  await expect.poll(order).toEqual(full);
  await expect(page.locator('[data-plan-messages]')).not.toContainText('Your trip is full');
});

test('same-origin sites do not restore another site’s stops or unscoped legacy trips', async ({ page, request }) => {
  expect((await request.post('/__enable-cross-page')).status()).toBe(204);
  await page.goto('/external');
  await page.locator('[data-waypoints-add]').click();
  await page.evaluate(() => sessionStorage.setItem('waypointsTripState:v1', JSON.stringify({ selectedWaypointIds: ['coffee-2'] })));
  const posts = [];
  page.on('request', (req) => { if (req.method() === 'POST') posts.push(req.url()); });
  await page.goto('/second/planner');
  await expect(page.locator('[data-plan-root].is-enhanced [data-plan-trip-empty]')).toBeVisible();
  expect(posts).toEqual([]);
  await page.goto('/planner');
  await expect(page.locator('[data-plan-trip-list] li')).toHaveCount(1);
  await expect(page.locator('[data-plan-trip-list]')).toContainText('Harbor Coffee');
});

test('blocked writes and a full trip offer visible keyboard-accessible alternatives', async ({ page, request }) => {
  expect((await request.post('/__enable-cross-page')).status()).toBe(204);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/external');
  const add = page.locator('[data-waypoints-add]');
  const notice = page.locator('[data-waypoints-notice]');
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException('Quota exceeded', 'QuotaExceededError'); };
  });
  await add.press('Enter');
  await expect(notice).toBeVisible();
  await expect(notice).toContainText('could not save');
  await page.keyboard.press('Tab');
  await expect(notice.getByRole('link')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-plan-trip-list]')).toContainText('Harbor Coffee');
  await expect(page).not.toHaveURL(/waypoints/);
  await page.goto('/external');
  await page.evaluate(() => {
    const { storageKey, maxWaypoints } = window.waypointsCrossPage;
    sessionStorage.setItem(storageKey, JSON.stringify({
      selectedWaypointIds: Array.from({ length: maxWaypoints }, (_, index) => 'stop-' + index),
    }));
  });
  await add.click();
  await expect(notice).toContainText('limit');
  await expect(notice.getByRole('link', { name: /remove a stop/ })).toHaveAttribute('href', /\/planner$/);
  await page.evaluate(() => {
    Object.defineProperty(window, 'sessionStorage', { get() { throw new DOMException('Blocked', 'SecurityError'); } });
  });
  await add.click();
  await expect(notice).toContainText('could not save');
  await expect(notice.getByRole('link')).toHaveAttribute('href', /coffee-1/);
});

test('adding a stop on another page keeps a driving trip in the same tab', async ({ page, request }) => {
  expect((await request.post('/__enable-cross-page')).status()).toBe(204);
  await page.goto('/planner');
  await page.getByText('Driving', { exact: true }).click();
  await waitForPlannerResponse(page, 'browse', () =>
    page.locator('[data-plan-category-button][data-category-key="coffee"]').click()
  );
  await waitForPlannerResponse(page, 'route', () =>
    page.locator('[data-plan-results-list] button[data-place-id="coffee-2"]').click()
  );
  await expect(page.locator('[data-plan-open-link]')).toHaveAttribute('href', /travelmode=driving/);
  await page.goto('/external');
  await page.locator('[data-waypoints-add]').click();
  await page.locator('[data-waypoints-side-tab]').click();
  await expect(page.getByRole('radio', { name: 'Driving' })).toBeChecked();
  await expect(page.locator('[data-plan-trip-list] > li')).toHaveCount(2);
  await expect(page.locator('[data-plan-open-link]')).toHaveAttribute('href', /travelmode=driving/);
});

test('travel mode changes directions without losing stops or repeating searches', async ({ page, request }) => {
  const assertNoBrowserErrors = trackBrowserErrors(page);
  expect((await request.post('/__enable-preview')).status()).toBe(204);
  await page.route('https://www.google.com/**', (route) => route.fulfill({ contentType: 'text/html', body: 'Map' }));
  await page.goto('/shortcode');
  const walking = page.getByRole('radio', { name: 'Walking' });
  const driving = page.getByRole('radio', { name: 'Driving' });
  const preview = page.locator('[data-plan-iframe]');
  const handoff = page.locator('[data-plan-open-link]');
  await expect(walking).toBeChecked();
  await waitForPlannerResponse(page, 'browse', () =>
    page.locator('[data-plan-category-button][data-category-key="coffee"]').click()
  );
  const add = (id) => waitForPlannerResponse(page, 'route', () =>
    page.locator(`[data-plan-results-list] button[data-place-id="${id}"]`).click()
  );
  await add('coffee-1');
  await expect(preview).toHaveAttribute('src', /[?&]mode=walking/);
  await expect(handoff).toHaveAttribute('href', /travelmode=walking/);

  const posts = [];
  page.on('request', (req) => {
    if (req.method() === 'POST') posts.push(req.url());
  });
  await walking.press('ArrowRight');
  await expect(driving).toBeChecked();
  await expect(driving).toBeFocused();
  await expect(preview).toHaveAttribute('src', /[?&]mode=driving/);
  await expect(handoff).toHaveAttribute('href', /travelmode=driving/);
  expect(posts).toEqual([]);
  const response = await add('coffee-2');
  expect((await response.json()).route.mapsUrl).toContain('travelmode=driving');
  await page.locator('button[name="move_waypoint"][value="coffee-2:up"]').click();
  await expect(handoff).toHaveAttribute('href', /destination_place_id=coffee-1/);
  await expect(handoff).toHaveAttribute('href', /travelmode=driving/);
  await expect(preview).toHaveAttribute('src', /[?&]mode=driving/);

  await page.setViewportSize({ width: 375, height: 812 });
  await page.reload();
  await expect(driving).toBeChecked();
  await expect(preview).toHaveAttribute('src', /[?&]mode=driving/);
  await expect(page.locator('[data-plan-trip-list] > li')).toHaveCount(2);
  await expect(page.locator('.plan-your-day__travel-mode')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByText('Walking', { exact: true }).click();
  await expect(handoff).toHaveAttribute('href', /travelmode=walking/);
  await expect(preview).toHaveAttribute('src', /[?&]mode=walking/);
  await page.getByText('Driving', { exact: true }).click();
  await waitForPlannerResponse(page, 'route', () => page.locator('[data-plan-clear-trip]').click());
  await expect(walking).toBeChecked();
  await assertNoBrowserErrors();
});

test('category editor clones indexed rows and preserves existing fields and keyboard sorting', async ({ page }) => {
  const assertNoBrowserErrors = trackBrowserErrors(page);
  await page.goto('/category-editor');
  const rows = page.locator('[data-plan-category-row]');
  const count = await rows.count();
  const add = page.locator('[data-plan-add-category]');
  await add.click();
  const label = page.locator(`[name="plan_your_day_settings[categories][${count}][label]"]`);
  await label.fill('Tea & <Coffee>');
  await add.click();
  await expect(rows).toHaveCount(count + 2);
  await expect(label).toHaveValue('Tea & <Coffee>');
  await expect(rows.last().locator('textarea')).toHaveAttribute('name', `plan_your_day_settings[categories][${count + 1}][description]`);
  await rows.last().locator('[data-plan-category-drag-handle]').press('ArrowUp');
  await expect(rows.last().locator('input[type="text"]').first()).toHaveValue('Tea & <Coffee>');
  await expect(rows.last().locator('[data-plan-category-sort-order]')).toHaveValue(String((count + 2) * 10));
  await assertNoBrowserErrors();
});

test('custom search treats place names as text and keeps rows on collapse', async ({ page }) => {
  const assertNoBrowserErrors = trackBrowserErrors(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.route('**/wp-json/waypoints/v1/browse', async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.browse.searchResults[0].label = 'Tea & <b>Coffee</b>';
    json.browse.searchResults[0].maps_uri = 'data:text/plain,invalid';
    await route.fulfill({ response, json });
  });
  await page.goto('/shortcode');
  const search = page.locator('[data-plan-category-search]');
  await search.fill('coffee near me');
  await waitForPlannerResponse(page, 'browse', () => search.press('Enter'));
  const row = page.locator('[data-plan-custom-results-panel] [data-result-id="coffee-1"]');
  await expect(row.locator('h4')).toHaveText('Tea & <b>Coffee</b>');
  await expect(row.locator('b, a[href]')).toHaveCount(0);
  const original = await row.elementHandle();
  const toggle = page.locator('[data-plan-custom-results-button]');
  await toggle.click();
  await expect(row).toBeHidden();
  await toggle.click();
  await expect(row).toBeVisible();
  expect(await original.evaluate((node) => node.isConnected)).toBe(true);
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
  const originalResult = await results.first().elementHandle();
  await expect(page.locator('[data-plan-load-more-button]')).toBeVisible();

  await waitForPlannerResponse(page, 'browse', () =>
    page.locator('[data-plan-load-more-button]').click()
  );

  await expect(results).toHaveCount(4);
  await expect(results.nth(2)).toContainText('Coastal Roasters');
  await expect(results.nth(3)).toContainText('Boardwalk Espresso');
  await expect(page.locator('[data-plan-load-more-button]')).toBeHidden();
  expect(await originalResult.evaluate((node) => node.isConnected)).toBe(true);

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
  const originalStop = await tripItems.first().elementHandle();
  await expect(firstAddButton).toBeHidden();
  await expect(results.first().locator('.plan-your-day__result-added')).toBeVisible();
  await expect(tripItems.first().locator('[value="coffee-1:down"]')).toBeDisabled();
  expect(await originalResult.evaluate((node) => node.isConnected)).toBe(true);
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
  await expect(tripItems.first().locator('[value="coffee-1:down"]')).toBeEnabled();
  await expect(waypointStatus).toHaveText('2 waypoints added');
  await expect(
    page.locator('[data-waypoint-id="coffee-2"] button[name="remove_waypoint"]')
  ).not.toBeFocused();

  await page.locator('button[name="move_waypoint"][value="coffee-2:up"]').click();

  await expect(tripItems.nth(0)).toContainText('Sunrise Cafe');
  expect(await originalStop.evaluate((node) => node.isConnected && !node.nextElementSibling)).toBe(true);
  await expect(tripItems.last().locator('[value="coffee-1:down"]')).toBeDisabled();
  await expect(tripItems.first().locator('[value="coffee-2:up"]')).toBeDisabled();
  await expect(tripItems.first().locator('[value="coffee-2:down"]')).not.toBeFocused();
  await expect(page.locator('[data-plan-trip-heading]')).not.toBeFocused();

  await waitForPlannerResponse(page, 'route', () =>
    page.locator('[data-waypoint-id="coffee-1"] button[name="remove_waypoint"]').click()
  );

  await expect(tripItems).toHaveCount(1);
  await expect(tripItems.nth(0)).toContainText('Sunrise Cafe');
  await expect(firstAddButton).toBeVisible();
  await expect(tripItems.first().locator('[value="coffee-2:down"]')).toBeDisabled();
  await expect(
    page.locator('[data-waypoint-id="coffee-2"] button[name="remove_waypoint"]')
  ).not.toBeFocused();

  await waitForPlannerResponse(page, 'route', () => page.locator('[data-plan-clear-trip]').click());

  await expect(page.locator('[data-plan-trip-empty]')).toBeVisible();
  await expect(waypointStatus).toHaveText('Add some waypoints!');
  await expect(page.locator('[data-plan-trip-heading]')).not.toBeFocused();
  await expect(page.locator('[data-plan-category-search]')).not.toBeFocused();

  await assertNoBrowserErrors();
});

test('a delayed starting point refresh preserves the latest stop order and directions', async ({ page, request }) => {
  expect((await request.post('/__enable-preview')).status()).toBe(204);
  await page.route('https://www.google.com/**', (route) => route.fulfill({ contentType: 'text/html', body: 'Map' }));
  await page.goto('/planner?waypoints[]=coffee-1&waypoints[]=coffee-2');
  const rows = page.locator('[data-plan-trip-list] > li');
  await expect(rows).toHaveCount(2);
  await waitForPlannerResponse(page, 'browse', () =>
    page.locator('.plan-your-day__start-option').filter({ hasText: 'Custom starting point' }).click()
  );
  let resume;
  const pending = new Promise((resolve) => { resume = resolve; });
  await page.route('**/waypoints/v1/browse', async (route) => {
    await pending;
    await route.continue();
  }, { times: 1 });
  const custom = page.locator('[data-plan-custom-start]');
  await custom.fill('A & B Plaza #3');
  const sent = page.waitForRequest('**/waypoints/v1/browse');
  await custom.blur();
  expect((await sent).postDataJSON().waypoints).toEqual(['coffee-1', 'coffee-2']);
  await page.locator('button[value="coffee-2:up"]').click();
  await expect(rows.first()).toHaveAttribute('data-waypoint-id', 'coffee-2');
  await waitForPlannerResponse(page, 'browse', resume);
  const link = page.locator('[data-plan-open-link]');
  const preview = page.locator('[data-plan-iframe]');
  await expect(link).toHaveAttribute('href', /origin=A/);
  const maps = new URL(await link.getAttribute('href')).searchParams;
  const embed = new URL(await preview.getAttribute('src')).searchParams;
  expect(maps.get('origin')).toBe('A & B Plaza #3');
  expect(embed.get('origin')).toBe('A & B Plaza #3');
  expect(maps.get('destination_place_id')).toBe('coffee-1');
  expect(maps.get('waypoint_place_ids')).toBe('coffee-2');
  expect(embed.get('destination')).toBe('place_id:coffee-1');
  expect(embed.get('waypoints')).toBe('place_id:coffee-2');
  await expect(rows.first()).toHaveAttribute('data-waypoint-id', 'coffee-2');
  await page.reload();
  await expect(rows.first()).toHaveAttribute('data-waypoint-id', 'coffee-2');
});

test('keyboard reorder keeps focus on the moved stop at both ends and in the middle', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/planner?waypoints[]=coffee-1&waypoints[]=coffee-2&waypoints[]=coffee-3');
  const rows = page.locator('[data-plan-trip-list] > li');
  await expect(rows).toHaveCount(3);
  const up = page.locator('button[value="coffee-3:up"]');
  const down = page.locator('button[value="coffee-3:down"]');
  await up.focus();
  for (const [index, control] of [[1, up], [0, down], [1, down], [2, up]]) {
    await page.keyboard.press('Enter');
    await expect(rows.nth(index)).toHaveAttribute('data-waypoint-id', 'coffee-3');
    await expect(control).toBeFocused();
  }
});

test('keyboard add, remove and clear recover focus near the action without focusing the heading', async ({ page }) => {
  await page.goto('/planner?category=coffee');
  const first = page.locator('[data-plan-action="add-waypoint"][data-place-id="coffee-1"]');
  const second = page.locator('[data-plan-action="add-waypoint"][data-place-id="coffee-2"]');
  const search = page.locator('[data-plan-category-search]');
  const clear = page.locator('[data-plan-clear-trip]');
  const activate = (control) => waitForPlannerResponse(page, 'route', () => control.press('Enter'));
  await activate(first);
  await expect(second).toBeFocused();
  await activate(second);
  await expect(page.locator('[data-plan-load-more-button]')).toBeFocused();
  await waitForPlannerResponse(page, 'route', () => clear.press('Space'));
  await expect(search).toBeFocused();
  await expect(page.locator('[data-plan-live-region]')).not.toBeEmpty();

  await page.goto('/planner?waypoints[]=coffee-1&waypoints[]=coffee-2&waypoints[]=coffee-3');
  const remove = (n) => page.locator('button[name="remove_waypoint"][value="coffee-' + n + '"]');
  await activate(remove(2));
  await expect(remove(3)).toBeFocused();
  await activate(remove(3));
  await expect(remove(1)).toBeFocused();
  await activate(remove(1));
  await expect(search).toBeFocused();
});

test('a failed keyboard clear returns focus to the re-enabled button for retry', async ({ page }) => {
  await page.goto('/planner?waypoints[]=coffee-1');
  await expect(page.locator('[data-plan-trip-list] li')).toHaveCount(1);
  await page.route('**/waypoints/v1/route', (route) =>
    route.fulfill({ status: 503, json: { message: 'Please try again.' } }), { times: 1 });
  const clear = page.locator('[data-plan-clear-trip]');
  await clear.press('Enter');
  await expect(page.locator('[data-plan-messages]')).toContainText('Please try again.');
  await expect(clear).toBeFocused();
  await waitForPlannerResponse(page, 'route', () => page.keyboard.press('Enter'));
  await expect(page.locator('[data-plan-category-search]')).toBeFocused();
});

test('a delayed clear never steals focus after the user moves on', async ({ page }) => {
  await page.goto('/planner?waypoints[]=coffee-1');
  await expect(page.locator('[data-plan-trip-list] li')).toHaveCount(1);
  let resume;
  const pending = new Promise((resolve) => { resume = resolve; });
  await page.route('**/waypoints/v1/route', async (route) => {
    await pending;
    await route.continue();
  }, { times: 1 });
  const clear = page.locator('[data-plan-clear-trip]');
  await clear.press('Enter');
  await expect(clear).toBeDisabled();
  await page.keyboard.press('Tab');
  const focused = await page.locator(':focus').elementHandle();
  resume();
  await expect(clear).toBeHidden();
  expect(await focused.evaluate((el) => el === document.activeElement)).toBe(true);
});

test.describe('touch trip controls', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test('tapping clear does not transfer focus to the header or search', async ({ page }) => {
    await page.goto('/planner?waypoints[]=coffee-1');
    await expect(page.locator('[data-plan-trip-list] li')).toHaveCount(1);
    await waitForPlannerResponse(page, 'route', () => page.locator('[data-plan-clear-trip]').tap());
    await expect(page.locator('[data-plan-trip-empty]')).toBeVisible();
    await expect(page.locator('[data-plan-trip-heading]')).not.toBeFocused();
    await expect(page.locator('[data-plan-category-search]')).not.toBeFocused();
  });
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

test('leaving Current discards its map and nearby results even if the new request fails', async ({ page, request, context }) => {
  expect((await request.post('/__enable-preview')).status()).toBe(204);
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 37.776213, longitude: -122.417012 });
  const maps = [];
  await page.route('https://www.google.com/**', (route) => {
    maps.push(route.request().url());
    return route.fulfill({ contentType: 'text/html', body: 'Map' });
  });
  await page.goto('/shortcode?category=coffee&waypoints[]=coffee-1&waypoints[]=coffee-2');
  await expect(page.locator('[data-plan-trip-list] li')).toHaveCount(2);
  const preview = page.locator('[data-plan-iframe]');
  const handoff = page.locator('[data-plan-open-link]');
  await waitForPlannerResponse(page, 'browse', () => page.getByText('Current location', { exact: true }).click());
  await expect(preview).toHaveAttribute('src', /37\.7762/);
  await preview.scrollIntoViewIfNeeded();
  await expect.poll(() => maps.some((url) => url.includes('37.7762'))).toBe(true);
  maps.length = 0;
  let resume;
  const pending = new Promise((resolve) => { resume = resolve; });
  await page.route('**/waypoints/v1/browse', async (route) => {
    await pending;
    await route.fulfill({ status: 429, json: { message: 'Please retry.' } });
  }, { times: 1 });
  await page.locator('.plan-your-day__start-option').filter({ hasText: 'Test Harbor' }).click();
  await expect(preview).not.toHaveAttribute('src', /.+/);
  await expect(handoff).not.toHaveAttribute('href', /.+/);
  await expect(page.locator('[data-plan-results-list] li')).toHaveCount(0);
  await page.getByText('Driving', { exact: true }).click();
  resume();
  await expect(page.locator('[data-plan-messages]')).toContainText('Please retry.');
  await page.getByText('Walking', { exact: true }).click();
  await expect(page.locator('[data-plan-messages]')).toContainText('Please retry.');
  await page.getByText('Driving', { exact: true }).click();
  await page.locator('button[value="coffee-2:up"]').click();
  await expect(page.locator('[data-plan-trip-list] li').first()).toHaveAttribute('data-waypoint-id', 'coffee-2');
  await expect(preview).not.toHaveAttribute('src', /.+/);
  await expect(handoff).not.toHaveAttribute('href', /.+/);
  const retry = await waitForPlannerResponse(page, 'browse', () =>
    page.locator('[data-plan-category-button][data-category-key="coffee"]').click()
  );
  expect(retry.request().postDataJSON()).not.toHaveProperty('current_latitude');
  await expect(preview).toHaveAttribute('src', /mode=driving/);
  expect(maps.some((url) => url.includes('37.7762'))).toBe(false);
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

test('planner warnings have no list markers or indentation', async ({ page }) => {
  await page.goto('/shortcode?waypoints%5B0%5D=missing-place');
  const messages = page.locator('[data-plan-messages]');
  const warning = messages.getByRole('alert').first();
  await expect(warning).toBeVisible();
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(messages).toHaveCSS('padding-inline-start', '0px');
    await expect(warning).toHaveCSS('list-style-type', 'none');
  }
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

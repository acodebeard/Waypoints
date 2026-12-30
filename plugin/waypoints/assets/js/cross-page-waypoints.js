(() => {
  const config = window.waypointsCrossPage || {};
  const storageKey = config.storageKey;
  const plannerUrl = typeof config.plannerUrl === 'string' ? config.plannerUrl : '';
  const maxWaypoints = Number.isFinite(Number(config.maxWaypoints))
    ? Math.max(1, Number(config.maxWaypoints))
    : 25;
  const strings = config.strings || {};

  if (!plannerUrl || typeof storageKey !== 'string' || !storageKey) {
    return;
  }

  const sanitizePlaceId = (placeId) =>
    String(placeId ?? '')
      .replace(/[^A-Za-z0-9_-]/g, '')
      .trim();

  const formatTemplate = (template, replacements = {}) => {
    let output = String(template || '');

    Object.entries(replacements).forEach(([key, value]) => {
      output = output.split(`{${key}}`).join(String(value ?? ''));
    });

    return output;
  };

  const toWaypointIds = (value) => {
    if (!Array.isArray(value)) {
      return [];
    }

    const waypointIds = [];

    value.forEach((item) => {
      const placeId = sanitizePlaceId(item);

      if (placeId && !waypointIds.includes(placeId)) {
        waypointIds.push(placeId);
      }
    });

    return waypointIds.slice(0, maxWaypoints);
  };

  const readTrip = () => {
    try {
      const parsed = JSON.parse(window.sessionStorage.getItem(storageKey) || '{}');

      return {
        waypointIds: toWaypointIds(parsed?.selectedWaypointIds),
        travelMode: parsed?.travelMode === 'driving' ? 'driving' : 'walking',
      };
    } catch (error) {
      return { waypointIds: [], travelMode: 'walking', unavailable: true };
    }
  };

  const writeWaypointIds = (waypointIds, travelMode) => {
    const nextWaypointIds = toWaypointIds(waypointIds);

    try {
      if (nextWaypointIds.length === 0) {
        window.sessionStorage.removeItem(storageKey);
      } else {
        window.sessionStorage.setItem(
          storageKey,
          JSON.stringify({
            selectedWaypointIds: nextWaypointIds,
            ...(travelMode === 'driving' ? { travelMode } : {}),
          })
        );
      }

      return true;
    } catch (error) {
      return false;
    }
  };

  const getTabLabel = (count) =>
    formatTemplate(
      count === 1
        ? strings.tabLabelSingle || '{count} waypoint'
        : strings.tabLabelPlural || '{count} waypoints',
      { count }
    );

  const getTabAriaLabel = (count) =>
    formatTemplate(
      count === 1
        ? strings.tabAriaSingle || 'Open planner with {count} waypoint'
        : strings.tabAriaPlural || 'Open planner with {count} waypoints',
      { count }
    );

  const getLiveRegion = () => {
    let liveRegion = document.querySelector('[data-waypoints-live-region]');

    if (liveRegion instanceof HTMLElement) {
      return liveRegion;
    }

    liveRegion = document.createElement('div');
    liveRegion.className = 'waypoints-screen-reader-text';
    liveRegion.setAttribute('role', 'status');
    liveRegion.setAttribute('aria-live', 'polite');
    liveRegion.setAttribute('aria-atomic', 'true');
    liveRegion.setAttribute('data-waypoints-live-region', '');
    document.body.appendChild(liveRegion);

    return liveRegion;
  };

  const announce = (message) => {
    const liveRegion = getLiveRegion();

    liveRegion.textContent = '';
    window.requestAnimationFrame(() => {
      liveRegion.textContent = message;
    });
  };

  const syncSideTab = () => {
    const { waypointIds } = readTrip();
    let sideTab = document.querySelector('[data-waypoints-side-tab]');

    if (waypointIds.length === 0) {
      if (sideTab instanceof HTMLElement) {
        sideTab.remove();
      }

      return;
    }

    if (!(sideTab instanceof HTMLAnchorElement)) {
      sideTab = document.createElement('a');
      sideTab.className = 'waypoints-side-tab';
      sideTab.setAttribute('data-waypoints-side-tab', '');
      document.body.appendChild(sideTab);
    }

    sideTab.href = plannerUrl;
    sideTab.textContent = getTabLabel(waypointIds.length);
    sideTab.setAttribute('aria-label', getTabAriaLabel(waypointIds.length));
  };

  const showFailure = (link, message, full = false) => {
    const notice = link.nextElementSibling;
    if (notice?.matches('[data-waypoints-notice]')) {
      const fallback = notice.querySelector('a');
      fallback.href = full ? plannerUrl : link.href;
      fallback.textContent = full ? strings.manageTrip : strings.openStop;
      notice.querySelector('span').textContent = message;
      notice.hidden = false;
    }
    announce(message);
  };

  const clearNotices = () => {
    document.querySelectorAll('[data-waypoints-notice]:not([hidden])').forEach((notice) => {
      notice.hidden = true;
    });
  };

  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }

    const target = event.target;

    if (!(target instanceof Element)) {
      return;
    }

    const link = target.closest('a[data-waypoints-add]');

    if (!(link instanceof HTMLAnchorElement)) {
      return;
    }

    const placeId = sanitizePlaceId(link.getAttribute('data-waypoints-place-id') || '');

    if (!placeId) {
      return;
    }

    const { waypointIds, travelMode, unavailable } = readTrip();

    event.preventDefault();
    clearNotices();
    if (unavailable) {
      showFailure(link, strings.storageUnavailable);
      return;
    }

    if (waypointIds.includes(placeId)) {
      syncSideTab();
      announce(strings.alreadyAdded || 'That waypoint is already saved.');
      return;
    }

    if (waypointIds.length >= maxWaypoints) {
      showFailure(link, strings.limitReached, true);
      return;
    }

    const nextWaypointIds = [...waypointIds, placeId];

    if (!writeWaypointIds(nextWaypointIds, travelMode)) {
      showFailure(link, strings.storageUnavailable);
      return;
    }

    syncSideTab();
    announce(
      formatTemplate(
        nextWaypointIds.length === 1
          ? strings.addedSingle || 'Waypoint added.'
          : strings.addedPlural || 'Waypoint added. {count} waypoints saved.',
        { count: nextWaypointIds.length }
      )
    );
  });

  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      clearNotices();
      syncSideTab();
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', syncSideTab, { once: true });
  } else {
    syncSideTab();
  }
})();

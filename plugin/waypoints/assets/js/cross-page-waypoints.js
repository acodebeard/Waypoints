(() => {
  const config = window.waypointsCrossPage || {};
  const storageKey =
    typeof config.storageKey === 'string' && config.storageKey !== ''
      ? config.storageKey
      : 'waypointsTripState:v1';
  const plannerUrl = typeof config.plannerUrl === 'string' ? config.plannerUrl : '';
  const maxWaypoints = Number.isFinite(Number(config.maxWaypoints))
    ? Math.max(1, Number(config.maxWaypoints))
    : 25;
  const strings = config.strings || {};

  if (!plannerUrl) {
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

  const readWaypointIds = () => {
    try {
      const parsed = JSON.parse(window.sessionStorage.getItem(storageKey) || '{}');

      return toWaypointIds(parsed?.selectedWaypointIds);
    } catch (error) {
      return [];
    }
  };

  const writeWaypointIds = (waypointIds) => {
    const nextWaypointIds = toWaypointIds(waypointIds);

    try {
      if (nextWaypointIds.length === 0) {
        window.sessionStorage.removeItem(storageKey);
      } else {
        window.sessionStorage.setItem(
          storageKey,
          JSON.stringify({
            selectedWaypointIds: nextWaypointIds,
          })
        );
      }

      return true;
    } catch (error) {
      return false;
    }
  };

  const buildPlannerUrl = (waypointIds) => {
    const url = new URL(plannerUrl, window.location.href);

    Array.from(url.searchParams.keys()).forEach((key) => {
      if (key === 'waypoints' || key.startsWith('waypoints[')) {
        url.searchParams.delete(key);
      }
    });

    waypointIds.forEach((placeId, index) => {
      url.searchParams.append(`waypoints[${index}]`, placeId);
    });

    return url.toString();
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
    const waypointIds = readWaypointIds();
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

    sideTab.href = buildPlannerUrl(waypointIds);
    sideTab.textContent = getTabLabel(waypointIds.length);
    sideTab.setAttribute('aria-label', getTabAriaLabel(waypointIds.length));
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

    const waypointIds = readWaypointIds();

    event.preventDefault();

    if (waypointIds.includes(placeId)) {
      syncSideTab();
      announce(strings.alreadyAdded || 'That waypoint is already saved.');
      return;
    }

    if (waypointIds.length >= maxWaypoints) {
      announce(strings.limitReached || 'The waypoint limit has been reached.');
      return;
    }

    const nextWaypointIds = [...waypointIds, placeId];

    if (!writeWaypointIds(nextWaypointIds)) {
      announce(strings.storageUnavailable || 'Your browser could not save this waypoint.');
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

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', syncSideTab, { once: true });
  } else {
    syncSideTab();
  }
})();

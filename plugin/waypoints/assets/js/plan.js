(() => {
  const ROOT_SELECTOR = '[data-plan-root]';
  const ENHANCED_FLAG = 'planYourDayEnhanced';
  const START_PANEL_ANIMATION_MS = 480;
  const COLOR_MODE_STORAGE_KEY = 'planYourDayColorMode';
  const COLOR_MODE_LIGHT = 'light';
  const COLOR_MODE_DARK = 'dark';
  const COLOR_MODE_SYSTEM = 'system';
  const COLOR_MODE_VALUES = [COLOR_MODE_LIGHT, COLOR_MODE_DARK];
  const COLOR_MODE_DEFAULT_VALUES = [...COLOR_MODE_VALUES, COLOR_MODE_SYSTEM];
  const CUSTOM_START_STATUS_CHECKING = 'checking';
  const CUSTOM_START_STATUS_FOUND = 'found';
  const CUSTOM_START_STATUS_NOT_FOUND = 'not_found';
  const CUSTOM_START_STATUSES = [
    CUSTOM_START_STATUS_CHECKING,
    CUSTOM_START_STATUS_FOUND,
    CUSTOM_START_STATUS_NOT_FOUND,
  ];

  const parseConfig = (root) => {
    const configElement = root.querySelector('[data-plan-config]');

    if (!configElement) {
      return {};
    }

    try {
      return JSON.parse(configElement.textContent || '{}');
    } catch (error) {
      return {};
    }
  };

  const formatTemplate = (template, replacements = {}) => {
    let output = String(template || '');

    Object.entries(replacements || {}).forEach(([key, value]) => {
      output = output.split(`{${key}}`).join(String(value ?? ''));
    });

    return output;
  };
  const redactDebugValue = (value, key = '') => {
    if (Array.isArray(value)) {
      return value.map((item) => redactDebugValue(item));
    }

    if (value && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value).map(([entryKey, entryValue]) => {
          const lowerKey = String(entryKey).toLowerCase();
          const shouldRedact =
            lowerKey === 'iframesrc' ||
            lowerKey.includes('token') ||
            lowerKey.includes('api_key') ||
            lowerKey.includes('authorization') ||
            lowerKey.includes('cookie') ||
            lowerKey.includes('secret');

          return [entryKey, shouldRedact ? '[redacted]' : redactDebugValue(entryValue, entryKey)];
        })
      );
    }

    if (typeof value === 'string') {
      if (String(key).toLowerCase().includes('token')) {
        return '[redacted]';
      }

      return value.replace(/([?&](?:key|api_key|token)=)[^&]+/gi, '$1[redacted]');
    }

    return value;
  };
  const debugLog = (config, level, event, data = {}) => {
    if (!config?.debug || typeof console === 'undefined') {
      return;
    }

    const logger = typeof console[level] === 'function' ? console[level] : console.log;
    logger.call(console, `[plan-your-day] ${event}`, redactDebugValue(data));
  };

  const toStringArray = (value) => {
    if (!Array.isArray(value)) {
      return [];
    }

    return value.map((item) => String(item ?? '')).filter(Boolean);
  };

  const normalizeWaypointIds = (value) => {
    const waypointIds = [];

    toStringArray(value).forEach((waypointId) => {
      const sanitizedWaypointId = waypointId.replace(/[^A-Za-z0-9_-]/g, '').trim();

      if (sanitizedWaypointId && !waypointIds.includes(sanitizedWaypointId)) {
        waypointIds.push(sanitizedWaypointId);
      }
    });

    return waypointIds;
  };

  const mergeWaypointIds = (...waypointIdLists) => {
    const waypointIds = [];

    waypointIdLists.forEach((waypointIdList) => {
      normalizeWaypointIds(waypointIdList).forEach((waypointId) => {
        if (!waypointIds.includes(waypointId)) {
          waypointIds.push(waypointId);
        }
      });
    });

    return waypointIds;
  };

  const waypointIdsMatch = (left, right) => {
    const leftIds = normalizeWaypointIds(left);
    const rightIds = normalizeWaypointIds(right);

    return leftIds.length === rightIds.length && leftIds.every((waypointId, index) => waypointId === rightIds[index]);
  };

  const getStoredTrip = (storageKey) => {
    const empty = { selectedWaypointIds: [], travelMode: 'walking', unavailable: true };
    if (!storageKey) {
      return empty;
    }
    try {
      const storedState = JSON.parse(window.sessionStorage.getItem(storageKey) || '{}');

      return {
        selectedWaypointIds: normalizeWaypointIds(storedState?.selectedWaypointIds),
        travelMode: storedState?.travelMode === 'driving' ? 'driving' : 'walking',
      };
    } catch (error) {
      return empty;
    }
  };

  const saveTrip = (storageKey, waypointIds, travelMode) => {
    if (!storageKey) {
      return;
    }
    const normalizedWaypointIds = normalizeWaypointIds(waypointIds);

    try {
      if (normalizedWaypointIds.length === 0) {
        window.sessionStorage.removeItem(storageKey);
      } else {
        window.sessionStorage.setItem(
          storageKey,
          JSON.stringify({
            selectedWaypointIds: normalizedWaypointIds,
            ...(travelMode === 'driving' ? { travelMode } : {}),
          })
        );
      }
    } catch (error) {
      // Storage may be blocked by browser policy; the planner still works from form state.
    }
  };

  const normalizeFilterTerm = (value) =>
    String(value ?? '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();

  const announce = (liveRegion, message) => {
    if (!liveRegion || !message) {
      return;
    }

    liveRegion.textContent = '';

    window.requestAnimationFrame(() => {
      liveRegion.textContent = message;
    });
  };

  const isColorMode = (value) => COLOR_MODE_VALUES.includes(String(value || ''));

  const normalizeColorModeDefault = (value) => {
    const colorModeDefault = String(value || '');

    return COLOR_MODE_DEFAULT_VALUES.includes(colorModeDefault) ? colorModeDefault : COLOR_MODE_LIGHT;
  };

  const getStoredColorMode = () => {
    try {
      const storedMode = window.localStorage?.getItem(COLOR_MODE_STORAGE_KEY);

      return isColorMode(storedMode) ? storedMode : '';
    } catch (error) {
      return '';
    }
  };

  const setStoredColorMode = (colorMode) => {
    if (!isColorMode(colorMode)) {
      return;
    }

    try {
      window.localStorage?.setItem(COLOR_MODE_STORAGE_KEY, colorMode);
    } catch (error) {
      // Local storage can be blocked; the in-page mode still applies.
    }
  };

  const getColorModeMediaQuery = () => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return null;
    }

    return window.matchMedia('(prefers-color-scheme: dark)');
  };

  const resolveColorMode = (colorModeDefault, mediaQuery = getColorModeMediaQuery()) => {
    const storedMode = getStoredColorMode();

    if (isColorMode(storedMode)) {
      return storedMode;
    }

    const defaultMode = normalizeColorModeDefault(colorModeDefault);

    if (defaultMode === COLOR_MODE_SYSTEM) {
      return mediaQuery?.matches ? COLOR_MODE_DARK : COLOR_MODE_LIGHT;
    }

    return defaultMode;
  };

  const syncColorModeToggle = (refs, colorMode, strings) => {
    if (!(refs.colorModeToggle instanceof HTMLButtonElement)) {
      return;
    }

    refs.colorModeToggle.hidden = false;
    refs.colorModeToggle.setAttribute('aria-pressed', String(colorMode === COLOR_MODE_DARK));
    refs.colorModeToggle.setAttribute('aria-label', String(strings.darkModeLabel || 'Dark mode'));

    if (refs.colorModeToggleLabel instanceof HTMLElement) {
      refs.colorModeToggleLabel.textContent = String(strings.darkModeLabel || 'Dark mode');
    }
  };

  const applyColorMode = (root, refs, colorMode, strings) => {
    const nextMode = isColorMode(colorMode) ? colorMode : COLOR_MODE_LIGHT;

    root.setAttribute('data-plan-color-mode', nextMode);
    syncColorModeToggle(refs, nextMode, strings);
  };

  const getCheckedStartMode = (startModeInputs) => {
    const checkedInput = startModeInputs.find((input) => input.checked);

    return checkedInput ? checkedInput.value : '';
  };

  const normalizeCustomStartStatus = (status) => {
    const normalizedStatus = String(status || '');

    return CUSTOM_START_STATUSES.includes(normalizedStatus) ? normalizedStatus : '';
  };

  const getCustomStartStatusMessage = (status, strings) => {
    if (status === CUSTOM_START_STATUS_CHECKING) {
      return String(strings.customStartChecking || 'Checking starting address.');
    }

    if (status === CUSTOM_START_STATUS_FOUND) {
      return String(strings.customStartFound || 'Starting address found. Results are ready.');
    }

    if (status === CUSTOM_START_STATUS_NOT_FOUND) {
      return String(strings.customStartNotFound || 'Starting address was not found.');
    }

    return '';
  };

  const buildPayload = (refs, state) => {
    const formData = refs.form instanceof HTMLFormElement ? new FormData(refs.form) : new FormData();

    return {
      category: String(formData.get('category') || state.category || ''),
      category_search: String(formData.get('category_search') || state.categorySearch || ''),
      waypoints: formData.getAll('waypoints[]').map((waypoint) => String(waypoint || '')).filter(Boolean),
      start_mode: String(formData.get('start_mode') || state.startMode || 'default'),
      travel_mode: state.travelMode,
      custom_start: String(formData.get('custom_start') || ''),
    };
  };

  const setText = (element, value) => {
    const text = String(value ?? '');
    if (element.textContent !== text) {
      element.textContent = text;
    }
  };

  // Keep unchanged rows connected, including their focus and any browser state.
  const syncPlaceRows = (list, template, idKey, places, updateRow) => {
    const rows = new Map();
    const ids = new Set(places.map((place) => place.id));
    Array.from(list.children).forEach((row) => {
      const id = row.dataset[idKey];
      if (!ids.has(id) || rows.has(id)) {
        row.remove();
      } else {
        rows.set(id, row);
      }
    });

    let next = list.firstElementChild;
    places.forEach((place, index) => {
      if (!ids.delete(place.id)) {
        return;
      }
      const row = rows.get(place.id) || template.content.firstElementChild.cloneNode(true);
      if (row.dataset[idKey] !== place.id) {
        row.dataset[idKey] = place.id;
      }
      updateRow(row, place, index);
      if (row !== next) {
        list.insertBefore(row, next);
      }
      next = row.nextElementSibling;
    });
    list.hidden = places.length === 0;
  };

  const syncResult = (row, result, strings) => {
    const label = result.label || '';
    const distance = row.querySelector('.plan-your-day__result-distance');
    const link = row.querySelector('.plan-your-day__result-link');
    const add = row.querySelector('[data-plan-action="add-waypoint"]');
    const added = row.querySelector('.plan-your-day__result-added');
    const mapsUri = /^https:\/\/[^\s<>"']+$/i.test(result.maps_uri) ? result.maps_uri : '';

    setText(row.querySelector('h4'), label);
    setText(row.querySelector('.plan-your-day__result-meta'), result.address);
    setText(distance, result.distance_label);
    distance.hidden = !result.distance_label;
    link.hidden = !mapsUri;
    if (mapsUri) {
      link.href = mapsUri;
      link.setAttribute('aria-label', formatTemplate(strings.viewPlaceInGoogleMapsLabel, { place: label }));
    } else {
      link.removeAttribute('href');
    }

    add.value = result.id;
    add.dataset.placeId = result.id;
    add.setAttribute('aria-label', formatTemplate(strings.addWaypointLabel, { place: label }));
    added.setAttribute('aria-label', formatTemplate(strings.alreadyInTripAria, { place: label }));
  };

  const getLoadedResultIds = (browseData) => {
    const loadedResultIds = [];

    (Array.isArray(browseData?.searchResults) ? browseData.searchResults : []).forEach((result) => {
      const placeId = String(result?.id || '');

      if (placeId && !loadedResultIds.includes(placeId)) {
        loadedResultIds.push(placeId);
      }
    });

    return loadedResultIds;
  };

  const getAppendableSearchResults = (currentBrowseData, incomingBrowseData) => {
    const seenPlaceIds = new Set(getLoadedResultIds(currentBrowseData));

    return (Array.isArray(incomingBrowseData?.searchResults) ? incomingBrowseData.searchResults : []).filter((result) => {
      const placeId = String(result?.id || '');

      if (!placeId) {
        return true;
      }

      if (seenPlaceIds.has(placeId)) {
        return false;
      }

      seenPlaceIds.add(placeId);

      return true;
    });
  };

  const mergeBrowseResults = (currentBrowseData, incomingBrowseData, appendedResults) => ({
    ...(currentBrowseData || {}),
    ...(incomingBrowseData || {}),
    searchResults: [
      ...(Array.isArray(currentBrowseData?.searchResults) ? currentBrowseData.searchResults : []),
      ...appendedResults,
    ],
  });

  const getLoadMoreAnnouncement = (newResultsCount, browseData, strings) => {
    if (newResultsCount > 0) {
      return formatTemplate(strings.loadedMoreResults || '', { count: newResultsCount });
    }

    if (!browseData?.hasMoreResults) {
      return String(strings.noMoreResults || '');
    }

    return String(strings.resultsUpdated || '');
  };

  const getWaypointStatusLabel = (routeData, strings) => {
    const waypointCount = toStringArray(routeData?.selectedWaypointIds).length;

    if (waypointCount <= 0) {
      return String(strings.waypointStatusEmpty || 'Add some waypoints!');
    }

    return formatTemplate(
      waypointCount === 1
        ? String(strings.waypointStatusSingle || '{count} waypoint added')
        : String(strings.waypointStatusPlural || '{count} waypoints added'),
      { count: waypointCount }
    );
  };

  const syncHiddenInputs = (refs, state) => {
    if (refs.categoryInput) {
      refs.categoryInput.value = state.category || '';
    }

    const inputs = refs.waypointInputs;
    if (!inputs) {
      return;
    }

    const ids = toStringArray(state.route?.selectedWaypointIds);
    ids.forEach((id, index) => {
      let input = inputs.children[index];
      if (!input) {
        input = document.createElement('input');
        input.type = 'hidden';
        input.name = 'waypoints[]';
        input.dataset.planWaypointInput = '';
        inputs.append(input);
      }
      if (input.value !== id) {
        input.value = id;
      }
    });
    while (inputs.childElementCount > ids.length) {
      inputs.lastElementChild.remove();
    }
  };

  const renderMessages = (refs, messages) => {
    const list = refs.messages;
    if (!list) {
      return;
    }

    const items = Array.isArray(messages) ? messages : [];
    list.hidden = items.length === 0;
    items.forEach((message, index) => {
      const type = message.type === 'warning' ? 'warning' : 'note';
      const row = list.children[index] || document.createElement('li');
      row.className = 'plan-your-day__message plan-your-day__message--' + type;
      if (type === 'warning') {
        row.setAttribute('role', 'alert');
      } else {
        row.removeAttribute('role');
      }
      setText(row, message.text);
      if (!row.parentNode) {
        list.append(row);
      }
    });
    while (list.childElementCount > items.length) {
      list.lastElementChild.remove();
    }
  };

  const renderResultsPanel = (refs, panel, state, strings) => {
    // One search is active at a time. Move its server-rendered shell only
    // when changing categories, not on collapse, pagination or trip edits.
    if (refs.resultsBody.parentNode !== panel) {
      panel.append(refs.resultsBody);
    }

    const browse = state.browse;
    const results = browse.searchResults || [];
    const selected = new Set(state.route.selectedWaypointIds);
    syncPlaceRows(refs.resultsList, refs.resultTemplate, 'resultId', results, (row, result) => {
      const inTrip = selected.has(result.id);
      if (refs.renderedResults.get(row) !== result) {
        syncResult(row, result, strings);
        refs.renderedResults.set(row, result);
      }
      const add = row.querySelector('[data-plan-action="add-waypoint"]');
      if (add.hidden !== inTrip) {
        add.hidden = inTrip;
        row.querySelector('.plan-your-day__result-added').hidden = !inTrip;
      }
    });

    refs.resultsEmpty.hidden = results.length > 0;
    if (!results.length) {
      setText(refs.resultsEmpty.querySelector('h4'), browse.resultsEmptyState?.heading);
      setText(refs.resultsEmpty.querySelector('p'), browse.resultsEmptyState?.body);
    }

    refs.loadMoreWrap.hidden = !browse.hasMoreResults;
    const button = refs.loadMoreButton;
    button.classList.toggle('is-loading', state.isLoadingMore);
    button.disabled = state.isLoadingMore;
    setText(button, state.isLoadingMore ? strings.loadingMoreResults : strings.moreResultsButton);
  };

  const renderCategoryPanels = (refs, state, strings) => {
    const activeCategory = state.category || '';
    const expandedCategory = state.expandedCategory || '';
    const browseData = state.browse || {};
    const hasCustomSearch = Boolean(browseData.hasSearch) && !activeCategory;
    const shouldShowCustomResults = hasCustomSearch || refs.categoryButtons.length === 0;
    const isCustomResultsExpanded =
      (hasCustomSearch && Boolean(state.customResultsExpanded)) || (!hasCustomSearch && refs.categoryButtons.length === 0);

    refs.categoryButtons.forEach((button) => {
      const categoryKey = button.getAttribute('data-category-key') || '';
      const isActive = categoryKey === activeCategory && categoryKey === expandedCategory;
      const accordionItem = button.closest('.plan-your-day__category-accordion-item');

      button.setAttribute('aria-expanded', String(isActive));

      if (accordionItem instanceof HTMLElement) {
        accordionItem.classList.toggle('is-expanded', isActive);
      }
    });

    refs.categoryRegions.forEach((region) => {
      const categoryKey = region.getAttribute('data-category-key') || '';
      const isActive = categoryKey === activeCategory && categoryKey === expandedCategory;
      const panel = region.querySelector('[data-plan-category-results-panel]');

      region.hidden = !isActive;

      if (panel && isActive) {
        renderResultsPanel(refs, panel, state, strings);
      }
    });

    if (refs.customResults) {
      refs.customResults.hidden = !shouldShowCustomResults;
      refs.customResults.classList.toggle('is-expanded', isCustomResultsExpanded);
    }

    if (refs.customResultsButton) {
      refs.customResultsButton.setAttribute('aria-expanded', String(isCustomResultsExpanded));
    }

    if (refs.customResultsRegion) {
      refs.customResultsRegion.hidden = !isCustomResultsExpanded;
    }

    if (refs.customResultsHeading) {
      setText(refs.customResultsHeading, hasCustomSearch
        ? formatTemplate(strings.searchResultsFor || '', { search: browseData.categoryLabel || '' })
        : browseData?.resultsEmptyState?.heading);
    }

    if (refs.customResultsDescription) {
      setText(refs.customResultsDescription, hasCustomSearch
        ? strings.customSearchResultsDescription
        : browseData?.resultsEmptyState?.body);
    }

    if (refs.customResultsPanel && isCustomResultsExpanded) {
      renderResultsPanel(refs, refs.customResultsPanel, state, strings);
    }
  };

  const renderTrip = (refs, state, strings) => {
    const route = state.route;
    const waypoints = route.tripWaypoints || [];
    setText(refs.tripCount, route.tripCountLabel);
    refs.clearTrip.hidden = !route.selectedWaypointIds?.length;
    refs.tripEmpty.hidden = waypoints.length > 0;
    if (!waypoints.length) {
      setText(refs.tripEmpty.querySelector('h4'), route.tripEmptyState?.heading || strings.tripEmptyHeading);
      setText(refs.tripEmpty.querySelector('p'), route.tripEmptyState?.body || strings.tripEmptyBody);
    }

    syncPlaceRows(refs.tripList, refs.waypointTemplate, 'waypointId', waypoints, (row, waypoint, index) => {
      const place = waypoint.label || '';
      setText(row.querySelector('.plan-your-day__trip-number'), index + 1);
      setText(row.querySelector('h4'), place);
      setText(row.querySelector('.plan-your-day__trip-meta'), waypoint.address);

      const syncMove = (direction, label, disabled) => {
        const button = row.querySelector('.plan-your-day__reorder-button--' + direction);
        button.type = disabled ? 'button' : 'submit';
        button.value = waypoint.id + ':' + direction;
        button.disabled = disabled;
        button.setAttribute('aria-label', formatTemplate(label, { place }));
      };
      syncMove('up', strings.moveWaypointUpLabel, index === 0);
      syncMove('down', strings.moveWaypointDownLabel, index === waypoints.length - 1);

      const remove = row.querySelector('[data-plan-action="remove-waypoint"]');
      remove.value = waypoint.id;
      remove.dataset.placeId = waypoint.id;
      setText(remove, formatTemplate(strings.removeWaypointLabel, { place }));
    });
  };

  // Apply the latest choice even if a pending route response used the previous mode.
  const withTravelMode = (source, parameter, mode) => {
    if (!source) {
      return '';
    }

    try {
      const url = new URL(source);
      if (!url.searchParams.has(parameter) || url.searchParams.get(parameter) === mode) {
        return source;
      }
      url.searchParams.set(parameter, mode);
      return url.toString();
    } catch (error) {
      return '';
    }
  };

  const renderPreview = (refs, state, strings) => {
    const routeData = state.route || {};
    const iframeSrc = withTravelMode(routeData.iframeSrc, 'mode', state.travelMode);
    const emptyPreviewState = routeData.emptyPreviewState || {};
    const mapsUrl = withTravelMode(routeData.mapsUrl, 'travelmode', state.travelMode);
    const hasSelectedWaypoints = toStringArray(routeData.selectedWaypointIds).length > 0;

    renderMessages(refs, state.tripLimitReached
      ? [{ type: 'warning', text: strings.tripLimitReached }, ...(routeData.messages || [])]
      : routeData.messages);

    if (refs.mapWrap) {
      refs.mapWrap.hidden = iframeSrc === '';
    }

    if (refs.iframe && (refs.iframe.getAttribute('src') || '') !== iframeSrc) {
      if (iframeSrc) {
        refs.iframe.src = iframeSrc;
      } else {
        refs.iframe.removeAttribute('src');
      }
    }

    if (refs.previewEmpty) {
      refs.previewEmpty.hidden = iframeSrc !== '' || Boolean(routeData.needsRefresh);
    }

    if (refs.previewEmptyHeading) {
      setText(refs.previewEmptyHeading, emptyPreviewState.heading);
    }

    if (refs.previewEmptyBody) {
      setText(refs.previewEmptyBody, emptyPreviewState.body);
    }

    if (refs.summaryCount) {
      setText(refs.summaryCount, routeData.tripCountLabel);
      refs.summaryCount.hidden = hasSelectedWaypoints;
    }

    if (refs.openLinkLabel) {
      setText(refs.openLinkLabel, routeData.mapsLinkLabel);
    }

    if (refs.openLink) {
      refs.openLink.hidden = !hasSelectedWaypoints;
      refs.openLink.classList.toggle('is-disabled', mapsUrl === '');

      if (mapsUrl) {
        refs.openLink.href = mapsUrl;
        refs.openLink.removeAttribute('aria-disabled');
        refs.openLink.removeAttribute('tabindex');
        refs.openLink.removeAttribute('role');
      } else {
        refs.openLink.removeAttribute('href');
        refs.openLink.setAttribute('aria-disabled', 'true');
        refs.openLink.setAttribute('tabindex', '0');
        refs.openLink.setAttribute('role', 'button');
      }
    }
  };

  const syncWaypointStatus = (refs, state, strings) => {
    if (!(refs.waypointStatus instanceof HTMLButtonElement)) {
      return;
    }

    setText(refs.waypointStatus, getWaypointStatusLabel(state.route, strings));
  };

  const parseWaypointMoveValue = (moveValue) => {
    const [placeId, direction] = String(moveValue || '').split(':', 2);

    if (!placeId || (direction !== 'up' && direction !== 'down')) {
      return null;
    }

    return {
      placeId,
      direction,
    };
  };

  const moveWaypointIds = (selectedWaypointIds, moveValue) => {
    const move = parseWaypointMoveValue(moveValue);
    const nextWaypointIds = toStringArray(selectedWaypointIds);

    if (!move) {
      return nextWaypointIds;
    }

    const currentIndex = nextWaypointIds.indexOf(move.placeId);
    const targetIndex = move.direction === 'up' ? currentIndex - 1 : currentIndex + 1;

    if (
      currentIndex < 0 ||
      targetIndex < 0 ||
      targetIndex >= nextWaypointIds.length
    ) {
      return nextWaypointIds;
    }

    [nextWaypointIds[currentIndex], nextWaypointIds[targetIndex]] = [
      nextWaypointIds[targetIndex],
      nextWaypointIds[currentIndex],
    ];

    return nextWaypointIds;
  };

  const sortTripWaypointsByIds = (tripWaypoints, waypointIds) => {
    const waypointById = new Map();

    (Array.isArray(tripWaypoints) ? tripWaypoints : []).forEach((waypoint) => {
      const placeId = String(waypoint?.id || '');

      if (placeId) {
        waypointById.set(placeId, waypoint);
      }
    });

    return toStringArray(waypointIds)
      .map((placeId) => waypointById.get(placeId))
      .filter(Boolean);
  };

  const getValidLocalTripWaypoints = (tripWaypoints) =>
    (Array.isArray(tripWaypoints) ? tripWaypoints : [])
      .map((waypoint) => ({
        id: String(waypoint?.id || '').trim(),
        label: String(waypoint?.label || '').trim(),
        address: String(waypoint?.address || '').trim(),
      }))
      .filter((waypoint) => waypoint.id && (waypoint.label || waypoint.address));

  const getWaypointDirectionsLabel = (waypoint) => String(waypoint?.address || waypoint?.label || '').trim();

  const buildLocalEmbedDirectionsUrl = (currentIframeSrc, tripWaypoints) => {
    const waypoints = getValidLocalTripWaypoints(tripWaypoints);

    if (waypoints.length === 0) {
      return '';
    }

    const currentSrc = String(currentIframeSrc || '');

    if (!currentSrc) {
      return '';
    }

    try {
      const url = new URL(currentSrc);
      const apiKey = url.searchParams.get('key') || '';
      const origin = url.searchParams.get('origin') || '';

      if (!apiKey || !origin) {
        return currentSrc;
      }

      const destination = waypoints[waypoints.length - 1];
      const intermediates = waypoints.slice(0, -1);

      url.searchParams.set('key', apiKey);
      url.searchParams.set('origin', origin);
      url.searchParams.set('destination', `place_id:${destination.id}`);

      if (intermediates.length > 0) {
        url.searchParams.set('waypoints', intermediates.map((waypoint) => `place_id:${waypoint.id}`).join('|'));
      } else {
        url.searchParams.delete('waypoints');
      }

      return url.toString();
    } catch (error) {
      return currentSrc;
    }
  };

  const buildLocalDirectionsHandoffUrl = (currentMapsUrl, tripWaypoints) => {
    const waypoints = getValidLocalTripWaypoints(tripWaypoints);

    if (!currentMapsUrl || waypoints.length === 0) {
      return '';
    }

    try {
      const url = new URL(currentMapsUrl);
      const origin = url.searchParams.get('origin') || '';
      const destination = waypoints[waypoints.length - 1];
      const intermediates = waypoints.slice(0, -1);

      url.searchParams.set('api', '1');
      url.searchParams.set('destination', getWaypointDirectionsLabel(destination));
      url.searchParams.set('destination_place_id', destination.id);

      if (origin) {
        url.searchParams.set('origin', origin);
      } else {
        url.searchParams.delete('origin');
      }

      if (intermediates.length > 0) {
        url.searchParams.set('waypoints', intermediates.map(getWaypointDirectionsLabel).join('|'));
        url.searchParams.set('waypoint_place_ids', intermediates.map((waypoint) => waypoint.id).join('|'));
      } else {
        url.searchParams.delete('waypoints');
        url.searchParams.delete('waypoint_place_ids');
      }

      return url.toString();
    } catch (error) {
      return String(currentMapsUrl || '');
    }
  };

  const withWaypointOrder = (route, ids) => {
    const waypoints = sortTripWaypointsByIds(route.tripWaypoints, ids);
    if (waypoints.length !== ids.length || waypoints.length !== route.tripWaypoints?.length) {
      return null;
    }

    return {
      ...route,
      selectedWaypointIds: ids,
      tripWaypoints: waypoints,
      iframeSrc: buildLocalEmbedDirectionsUrl(route.iframeSrc, waypoints),
      mapsUrl: buildLocalDirectionsHandoffUrl(route.mapsUrl, waypoints),
    };
  };

  const restoreRouteActionFocus = (refs, focusRequest) => {
    if (!focusRequest || document.activeElement !== document.body || !document.hasFocus()) {
      return;
    }

    const { button, index } = focusRequest;
    // A temporary disabled state or a DOM move can blur a still-usable button.
    if (button.isConnected && !button.disabled && !button.closest('[hidden]')) {
      button.focus();
      return;
    }

    let target;
    if (button.name === 'move_waypoint') {
      target = button.closest('[data-waypoint-id]')?.querySelector('button[name="move_waypoint"]:enabled');
    } else if (button.name === 'remove_waypoint') {
      const rows = refs.tripList.children;
      const neighbor = rows[index] || rows[index - 1];
      target = neighbor?.querySelector('button[name="remove_waypoint"]');
    } else if (button.matches('[data-plan-action="add-waypoint"]')) {
      const available = Array.from(refs.resultsList.querySelectorAll('[data-plan-action="add-waypoint"]:enabled:not([hidden])'));
      target = available.find((add) => button.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING);
      if (!target && !refs.loadMoreWrap.hidden && !refs.loadMoreButton.disabled) {
        target = refs.loadMoreButton;
      }
      target ||= available.at(-1);
    }

    (target || refs.categorySearchInput)?.focus();
  };

  const shouldRefreshBrowseRoute = (routeData) =>
    routeData?.needsRefresh || toStringArray(routeData?.selectedWaypointIds).length === 0;

  const syncCustomStartStatusUi = (refs, status, strings) => {
    const normalizedStatus = normalizeCustomStartStatus(status);

    if (refs.customStartWrap instanceof HTMLElement) {
      refs.customStartWrap.setAttribute('data-plan-custom-start-state', normalizedStatus);
    }

    if (refs.customStartStatus instanceof HTMLElement) {
      setText(refs.customStartStatus, getCustomStartStatusMessage(normalizedStatus, strings));
    }
  };

  const syncStartUi = (refs, state, strings) => {
    refs.startModeInputs.forEach((input) => {
      input.checked = input.value === state.startMode;
    });

    if (refs.customStartInput) {
      refs.customStartInput.value = state.customStart || '';
    }

    const startMode = getCheckedStartMode(refs.startModeInputs) || state.startMode || 'default';
    const isCustom = startMode === 'custom';

    if (refs.customStartWrap) {
      refs.customStartWrap.hidden = !isCustom;
    }

    if (refs.customStartInput) {
      refs.customStartInput.disabled = !isCustom;
    }

    syncCustomStartStatusUi(refs, isCustom ? state.customStartStatus : '', strings);
  };

  const syncCategorySearchUi = (refs, state) => {
    if (!(refs.categorySearchInput instanceof HTMLInputElement)) {
      return;
    }

    const nextValue = String(state.categorySearch || '');

    if (refs.categorySearchInput.value !== nextValue) {
      refs.categorySearchInput.value = nextValue;
    }
  };

  const setBusyState = (root, isBusy) => {
    root.classList.toggle('is-submitting', isBusy);
    root.setAttribute('aria-busy', String(isBusy));
  };

  const setManagedControlBusyState = (controls, isBusy, stateAttribute) => {
    controls.forEach((control) => {
      if (
        !(control instanceof HTMLButtonElement) &&
        !(control instanceof HTMLInputElement)
      ) {
        return;
      }

      if (isBusy) {
        if (!control.hasAttribute(stateAttribute)) {
          control.setAttribute(stateAttribute, control.disabled ? 'true' : 'false');
        }

        control.disabled = true;
        return;
      }

      const disabledBeforeRequest = control.getAttribute(stateAttribute);

      if (null === disabledBeforeRequest) {
        return;
      }

      control.disabled = disabledBeforeRequest === 'true';
      control.removeAttribute(stateAttribute);
    });
  };

  const setRouteMutationBusyState = (root, isBusy) => {
    setManagedControlBusyState(
      root.querySelectorAll('[data-plan-route-mutation]'),
      isBusy,
      'data-plan-disabled-before-request'
    );
  };

  const setBrowseControlsBusyState = (root, isBusy) => {
    setManagedControlBusyState(
      root.querySelectorAll(
        [
          '[data-plan-form] button[type="submit"]:not([data-plan-route-mutation])',
          '[data-plan-load-more-button]',
          '[data-plan-start-toggle]',
          '[data-plan-custom-results-button]',
          'input[name="start_mode"]',
          '[data-plan-custom-start]',
          '[data-plan-category-search]',
        ].join(',')
      ),
      isBusy,
      'data-plan-browse-disabled-before-request'
    );
  };

  const setRegionBusyState = (refs, state, isBusy) => {
    const activeCategory = state.category || '';

    refs.categoryPanels.forEach((panel) => {
      const categoryKey = panel.getAttribute('data-category-key') || '';
      const shouldMarkBusy =
        refs.categoryButtons.length === 0 || categoryKey === activeCategory || refs.customResults?.hidden === false;

      panel.setAttribute('aria-busy', String(isBusy && shouldMarkBusy));
    });

    if (refs.customResultsPanel instanceof HTMLElement) {
      const customResultsVisible = refs.customResults?.hidden === false;
      refs.customResultsPanel.setAttribute('aria-busy', String(isBusy && customResultsVisible));
    }

    if (refs.tripRegion instanceof HTMLElement) {
      refs.tripRegion.setAttribute('aria-busy', String(isBusy));
    }

    if (refs.previewCard instanceof HTMLElement) {
      refs.previewCard.setAttribute('aria-busy', String(isBusy));
    }
  };

  const initRoot = (root) => {
    if (!(root instanceof HTMLElement) || root.dataset[ENHANCED_FLAG] === 'true') {
      return;
    }

    root.dataset[ENHANCED_FLAG] = 'true';

    const config = parseConfig(root);
    const strings = config.strings || {};
    const refs = {
      form: root.querySelector('[data-plan-form]'),
      liveRegion: root.querySelector('[data-plan-live-region]'),
      categoryInput: root.querySelector('[data-plan-category-input]'),
      waypointInputs: root.querySelector('[data-plan-waypoint-inputs]'),
      resultsBody: root.querySelector('[data-plan-results-body]'),
      resultsList: root.querySelector('[data-plan-results-list]'),
      resultsEmpty: root.querySelector('[data-plan-results-empty]'),
      resultTemplate: root.querySelector('[data-plan-result-template]'),
      renderedResults: new WeakMap(),
      loadMoreWrap: root.querySelector('[data-plan-load-more-wrap]'),
      loadMoreButton: root.querySelector('[data-plan-load-more-button]'),
      categoryButtons: Array.from(root.querySelectorAll('[data-plan-category-button]')),
      categoryItems: Array.from(root.querySelectorAll('[data-plan-category-item]')),
      categoryRegions: Array.from(root.querySelectorAll('[data-plan-category-region]')),
      categoryPanels: Array.from(root.querySelectorAll('[data-plan-category-results-panel]')),
      categorySearchInput: root.querySelector('[data-plan-category-search]'),
      customResults: root.querySelector('[data-plan-custom-results]'),
      customResultsButton: root.querySelector('[data-plan-custom-results-button]'),
      customResultsHeading: root.querySelector('[data-plan-custom-results-heading]'),
      customResultsDescription: root.querySelector('[data-plan-custom-results-description]'),
      customResultsRegion: root.querySelector('[data-plan-custom-results-region]'),
      customResultsPanel: root.querySelector('[data-plan-custom-results-panel]'),
      resultsHeading: root.querySelector('[data-plan-results-heading]'),
      startModeInputs: Array.from(root.querySelectorAll('input[name="start_mode"]')),
      travelModeInputs: Array.from(root.querySelectorAll('input[name="travel_mode"]')),
      locationStatus: root.querySelector('[data-plan-location-status]'),
      customStartWrap: root.querySelector('[data-plan-custom-start-wrap]'),
      customStartInput: root.querySelector('[data-plan-custom-start]'),
      customStartStatus: root.querySelector('[data-plan-custom-start-status]'),
      startToggle: root.querySelector('[data-plan-start-toggle]'),
      startToggleLabel: root.querySelector('[data-plan-start-toggle-label]'),
      startPanel: root.querySelector('[data-plan-start-panel]'),
      colorModeToggle: root.querySelector('[data-plan-color-mode-toggle]'),
      colorModeToggleLabel: root.querySelector('[data-plan-color-mode-toggle-label]'),
      tripCount: root.querySelector('[data-plan-trip-count]'),
      clearTrip: root.querySelector('[data-plan-clear-trip]'),
      tripList: root.querySelector('[data-plan-trip-list]'),
      tripEmpty: root.querySelector('[data-plan-trip-empty]'),
      waypointTemplate: root.querySelector('[data-plan-waypoint-template]'),
      tripHeading: root.querySelector('[data-plan-trip-heading]'),
      tripRegion: root.querySelector('[data-plan-trip-region]'),
      messages: root.querySelector('[data-plan-messages]'),
      previewCard: root.querySelector('[data-plan-preview-card]'),
      mapWrap: root.querySelector('[data-plan-map-wrap]'),
      iframe: root.querySelector('[data-plan-iframe]'),
      previewEmpty: root.querySelector('[data-plan-preview-empty]'),
      previewEmptyHeading: root.querySelector('[data-plan-preview-empty-heading]'),
      previewEmptyBody: root.querySelector('[data-plan-preview-empty-body]'),
      summaryCount: root.querySelector('[data-plan-summary-count]'),
      openLink: root.querySelector('[data-plan-open-link]'),
      openLinkLabel: root.querySelector('[data-plan-open-link-label]'),
      waypointStatus: root.querySelector('[data-plan-waypoint-status]'),
      apiCallCounter: root.querySelector('[data-plan-api-call-counter]'),
      apiCallCount: root.querySelector('[data-plan-api-call-count]'),
      apiCallBreakdown: root.querySelector('[data-plan-api-call-breakdown]'),
    };

    if (!refs.resultTemplate || !refs.waypointTemplate) {
      return;
    }

    const state = {
      category: String(config.initialState?.category || ''),
      categorySearch: String(config.initialState?.categorySearch || ''),
      startMode: String(config.initialState?.startMode || 'default'),
      travelMode: config.initialState?.travelMode === 'driving' ? 'driving' : 'walking',
      customStart: String(config.initialState?.customStart || ''),
      customStartStatus: normalizeCustomStartStatus(config.initialData?.browse?.customStartStatus || ''),
      expandedCategory: String(config.initialState?.category || ''),
      customResultsExpanded: Boolean(config.initialData?.browse?.isCustomSearch),
      isLoadingMore: false,
      browse: config.initialData?.browse || {},
      route: config.initialData?.route || {},
    };
    const initialWaypointIds = normalizeWaypointIds(state.route?.selectedWaypointIds);
    const storageKey = typeof config.storageKey === 'string' ? config.storageKey : '';
    const storeTrip = (ids, mode) => saveTrip(storageKey, ids, mode);
    const { selectedWaypointIds: storedWaypointIds, travelMode: storedMode } = getStoredTrip(storageKey);
    const url = new URL(window.location.href);
    if (storedWaypointIds.length && !url.searchParams.has('travel_mode')) {
      state.travelMode = storedMode;
    }
    const syncTravelMode = () => {
      refs.travelModeInputs.forEach((input) => {
        input.checked = input.value === state.travelMode;
      });
    };
    syncTravelMode();
    // A link can append new stops, but must never displace or reorder saved ones.
    const requestedIds = mergeWaypointIds(storedWaypointIds, initialWaypointIds);
    const mergedWaypointIds = requestedIds.slice(0, config.maxWaypoints);
    state.tripLimitReached = requestedIds.length > mergedWaypointIds.length;
    // The server has already parsed a direct link. Don't replay it on reload.
    const tripKeys = [...url.searchParams.keys()].filter((key) =>
      key === 'travel_mode' || key === 'waypoints' || key.startsWith('waypoints[')
    );
    if (tripKeys.length) {
      tripKeys.forEach((key) => url.searchParams.delete(key));
      window.history.replaceState(window.history.state, '', url);
    }
    window.addEventListener('pageshow', (event) => {
      if (!event.persisted) {
        return;
      }
      const saved = getStoredTrip(storageKey);
      if (!saved.unavailable && (!waypointIdsMatch(saved.selectedWaypointIds, state.route.selectedWaypointIds) ||
          (saved.selectedWaypointIds.length && saved.travelMode !== state.travelMode))) {
        window.location.reload();
      }
    });
    const shouldHydrateStoredWaypoints =
      storedWaypointIds.length > 0 && !waypointIdsMatch(initialWaypointIds, mergedWaypointIds);

    if (shouldHydrateStoredWaypoints) {
      state.route = {
        ...(state.route || {}),
        selectedWaypointIds: mergedWaypointIds,
        hasTrip: mergedWaypointIds.length > 0,
      };
    }

    const canBootstrapEndpointToken =
      typeof config.rest?.bootstrapUrl === 'string' &&
      config.rest.bootstrapUrl !== '';
    let endpointToken = typeof config.rest?.endpointToken === 'string' ? config.rest.endpointToken : '';
    let hasBootstrappedEndpointToken = false;
    let endpointTokenRequest = null;
    const hasRestConfig =
      refs.form instanceof HTMLFormElement &&
      typeof config.rest?.browseUrl === 'string' &&
      config.rest.browseUrl !== '' &&
      typeof config.rest?.routeUrl === 'string' &&
      config.rest.routeUrl !== '' &&
      (endpointToken !== '' || canBootstrapEndpointToken);
    const shouldHydrateOnLoad = Boolean(config.hydration?.shouldHydrateOnLoad);
    const colorModeDefault = normalizeColorModeDefault(
      config.colorModeDefault || root.getAttribute('data-plan-color-mode-default')
    );
    const colorModeMediaQuery = getColorModeMediaQuery();

    let isStartPanelOpen = true;
    let activeRequestController = null;
    let activeRequestEndpointKey = '';
    let activeRequestId = 0;
    let locationRequestId = 0;
    let currentPosition = null;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let startPanelAnimationFrame = 0;
    const apiCallCounts = {
      bootstrap: 0,
      browse: 0,
      route: 0,
    };

    const syncApiCallCounter = () => {
      if (!(refs.apiCallCounter instanceof HTMLElement)) {
        return;
      }

      const totalCalls = apiCallCounts.bootstrap + apiCallCounts.browse + apiCallCounts.route;
      const breakdown = `Bootstrap ${apiCallCounts.bootstrap}, Browse ${apiCallCounts.browse}, Route ${apiCallCounts.route}`;

      if (refs.apiCallCount instanceof HTMLElement) {
        refs.apiCallCount.textContent = String(totalCalls);
      }

      if (refs.apiCallBreakdown instanceof HTMLElement) {
        refs.apiCallBreakdown.textContent = breakdown;
      }

      refs.apiCallCounter.setAttribute('title', breakdown);
      refs.apiCallCounter.setAttribute('aria-label', `API calls: ${totalCalls}. ${breakdown}.`);
    };

    const recordApiCall = (apiCallType) => {
      if (!Object.prototype.hasOwnProperty.call(apiCallCounts, apiCallType)) {
        return;
      }

      apiCallCounts[apiCallType] += 1;
      syncApiCallCounter();
    };

    applyColorMode(root, refs, resolveColorMode(colorModeDefault, colorModeMediaQuery), strings);
    syncApiCallCounter();

    if (colorModeDefault === COLOR_MODE_SYSTEM && colorModeMediaQuery) {
      colorModeMediaQuery.addEventListener('change', () => {
        if (getStoredColorMode()) {
          return;
        }

        applyColorMode(root, refs, resolveColorMode(colorModeDefault, colorModeMediaQuery), strings);
      });
    }

    const renderAll = () => {
      // Restore temporary disabled states before calculating the new move boundaries.
      setRouteMutationBusyState(root, false);
      setBrowseControlsBusyState(root, false);
      renderCategoryPanels(refs, state, strings);
      renderTrip(refs, state, strings);
      renderPreview(refs, state, strings);
      syncWaypointStatus(refs, state, strings);
      syncHiddenInputs(refs, state);
      syncStartUi(refs, state, strings);
      syncCategorySearchUi(refs, state);
    };

    const applyLocalWaypointMove = (moveValue, focusRequest) => {
      const currentWaypointIds = toStringArray(state.route?.selectedWaypointIds);
      const nextWaypointIds = moveWaypointIds(currentWaypointIds, moveValue);
      const didMove =
        currentWaypointIds.length !== nextWaypointIds.length ||
        currentWaypointIds.some((waypointId, index) => waypointId !== nextWaypointIds[index]);

      if (!didMove) {
        return true;
      }

      const reordered = withWaypointOrder(state.route, nextWaypointIds);
      if (!reordered) {
        return false;
      }

      state.route = reordered;

      storeTrip(nextWaypointIds, state.travelMode);
      renderTrip(refs, state, strings);
      renderPreview(refs, state, strings);
      syncWaypointStatus(refs, state, strings);
      syncHiddenInputs(refs, state);
      restoreRouteActionFocus(refs, focusRequest);
      announce(refs.liveRegion, strings.tripUpdated || '');
      debugLog(config, 'info', 'route:move-local', {
        moveWaypoint: moveValue,
        selectedWaypointIds: nextWaypointIds,
      });

      return true;
    };

    const showRequestError = (message, announcementMessage = '') => {
      const messages = [{ type: 'warning', text: message || strings.requestFailed || '' }];
      if (state.route.needsRefresh) {
        state.route.messages = messages;
      }
      renderMessages(refs, messages);

      announce(refs.liveRegion, announcementMessage || message || strings.requestFailed || '');
    };

    const updateStartPanelState = (options = {}) => {
      if (!refs.startToggle || !refs.startPanel) {
        return;
      }

      const syncHidden = options.syncHidden !== false;

      refs.startToggle.hidden = false;
      refs.startToggle.setAttribute('aria-expanded', String(isStartPanelOpen));
      refs.startToggle.classList.toggle('is-collapsed', !isStartPanelOpen);

      if (syncHidden) {
        refs.startPanel.hidden = !isStartPanelOpen;
      }

      if (refs.startToggleLabel) {
        refs.startToggleLabel.textContent = isStartPanelOpen
          ? String(strings.hideStartOptions || 'Hide options')
          : String(strings.showStartOptions || 'Show options');
      }
    };

    const easeInOutCubic = (progress) =>
      progress < 0.5
        ? 4 * progress * progress * progress
        : 1 - Math.pow(-2 * progress + 2, 3) / 2;

    const animateStartPanel = (nextOpenState) => {
      if (!(refs.startPanel instanceof HTMLElement) || !refs.startToggle) {
        isStartPanelOpen = nextOpenState;
        updateStartPanelState();
        return;
      }

      const panel = refs.startPanel;
      const duration = prefersReducedMotion ? 0 : START_PANEL_ANIMATION_MS;

      if (startPanelAnimationFrame) {
        window.cancelAnimationFrame(startPanelAnimationFrame);
        startPanelAnimationFrame = 0;
      }

      const panelWasHidden = panel.hidden;
      const startHeight = panelWasHidden ? 0 : panel.getBoundingClientRect().height;

      panel.hidden = false;

      if (nextOpenState) {
        panel.style.height = '';
      }

      const endHeight = nextOpenState ? panel.scrollHeight : 0;
      const startOpacity = nextOpenState && endHeight > 0 ? Math.max(startHeight / endHeight, 0) : 1;
      const endOpacity = nextOpenState ? 1 : 0;

      isStartPanelOpen = nextOpenState;
      panel.style.overflow = 'hidden';
      panel.style.pointerEvents = 'none';
      panel.style.height = `${startHeight}px`;
      panel.style.opacity = String(startOpacity);
      updateStartPanelState({ syncHidden: false });

      if (duration <= 0 || startHeight === endHeight) {
        panel.style.height = '';
        panel.style.overflow = '';
        panel.style.pointerEvents = '';
        panel.style.opacity = '';
        panel.hidden = !nextOpenState;
        updateStartPanelState();

        return;
      }

      const startedAt = performance.now();

      const finishAnimation = () => {
        panel.style.height = '';
        panel.style.overflow = '';
        panel.style.pointerEvents = '';
        panel.style.opacity = '';
        panel.hidden = !nextOpenState;
        updateStartPanelState();

        startPanelAnimationFrame = 0;
      };

      const stepAnimation = (now) => {
        const rawProgress = Math.min((now - startedAt) / duration, 1);
        const easedProgress = easeInOutCubic(rawProgress);
        const currentHeight = startHeight + (endHeight - startHeight) * easedProgress;
        const currentOpacity = startOpacity + (endOpacity - startOpacity) * easedProgress;

        panel.style.height = `${Math.max(currentHeight, 0)}px`;
        panel.style.opacity = String(Math.max(Math.min(currentOpacity, 1), 0));

        if (rawProgress < 1) {
          startPanelAnimationFrame = window.requestAnimationFrame(stepAnimation);
          return;
        }

        finishAnimation();
      };

      startPanelAnimationFrame = window.requestAnimationFrame(stepAnimation);
    };

    const openStartPanel = () => {
      if (isStartPanelOpen) {
        return;
      }

      animateStartPanel(true);
    };

    const closeStartPanel = () => {
      if (!isStartPanelOpen) {
        return;
      }

      animateStartPanel(false);
    };

    const ensureEndpointToken = async () => {
      if (!canBootstrapEndpointToken) {
        return endpointToken;
      }

      if (hasBootstrappedEndpointToken && endpointToken !== '') {
        return endpointToken;
      }

      if (endpointTokenRequest) {
        return endpointTokenRequest;
      }

      recordApiCall('bootstrap');
      endpointTokenRequest = fetch(config.rest.bootstrapUrl, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      })
        .then(async (response) => {
          const responseBody = await response.json().catch(() => ({}));
          debugLog(config, response.ok ? 'info' : 'warn', 'request:bootstrap', {
            status: response.status,
            ok: response.ok,
            body: responseBody,
          });

          if (!response.ok) {
            throw new Error(responseBody?.message || strings.requestFailed || '');
          }

          const freshToken = String(responseBody?.endpointToken || '');

          if (freshToken === '') {
            throw new Error(strings.requestFailed || '');
          }

          endpointToken = freshToken;
          hasBootstrappedEndpointToken = true;

          return endpointToken;
        })
        .finally(() => {
          endpointTokenRequest = null;
        });

      return endpointTokenRequest;
    };

    const sendRequest = async (endpointKey, payload, requestOptions = {}) => {
      if (!hasRestConfig) {
        return 'unsupported';
      }

      const appendBrowseResults = Boolean(requestOptions.appendBrowseResults);
      const announcementMessage = String(requestOptions.announcementMessage || '');
      const errorMessage = String(requestOptions.errorMessage || '');
      const searchContextKey = String(requestOptions.searchContextKey || '');
      const refreshRoute = endpointKey === 'browse' ? requestOptions.refreshRoute !== false : false;
      let routeFocusRequest = requestOptions.routeFocusRequest;
      const payloadStartMode = String(payload.start_mode || '');
      const payloadCustomStart = String(payload.custom_start || '');
      const shouldCheckCustomStart =
        endpointKey === 'browse' &&
        !appendBrowseResults &&
        payloadStartMode === 'custom' &&
        payloadCustomStart.trim() !== '';
      const shouldClearRouteCustomStartStatus =
        endpointKey === 'route' &&
        (state.customStartStatus === CUSTOM_START_STATUS_CHECKING ||
          payloadStartMode !== 'custom' ||
          payloadCustomStart.trim() === '' ||
          payloadCustomStart !== String(state.customStart || ''));

      if (activeRequestController instanceof AbortController) {
        if (activeRequestEndpointKey === 'route') {
          debugLog(config, 'info', 'request:blocked', {
            endpointKey,
            blockedBy: activeRequestEndpointKey,
          });

          return 'busy';
        }

        activeRequestController.abort();
      }

      activeRequestId += 1;
      const requestId = activeRequestId;

      // While controls are disabled, even a click on blank space cancels recovery.
      const cancelRecovery = () => { routeFocusRequest = null; };
      if (routeFocusRequest) {
        document.addEventListener('focusin', cancelRecovery, true);
        document.addEventListener('pointerdown', cancelRecovery, true);
      }

      activeRequestController = new AbortController();
      activeRequestEndpointKey = endpointKey;
      setBusyState(root, true);
      setRegionBusyState(refs, state, true);
      setRouteMutationBusyState(root, endpointKey === 'route');
      setBrowseControlsBusyState(root, endpointKey === 'route');
      if (shouldCheckCustomStart) {
        state.customStartStatus = CUSTOM_START_STATUS_CHECKING;
        syncStartUi(refs, state, strings);
      } else if ((endpointKey === 'browse' && !appendBrowseResults) || shouldClearRouteCustomStartStatus) {
        state.customStartStatus = '';
        syncStartUi(refs, state, strings);
      }
      debugLog(config, 'info', 'request:start', {
        endpointKey,
        payload,
      });

      try {
        const requestEndpointToken = await ensureEndpointToken();

        if (requestId !== activeRequestId) {
          return 'stale';
        }

        if (requestEndpointToken === '') {
          throw new Error(strings.requestFailed || '');
        }

        const requestBody = {
          ...payload,
          endpoint_token: requestEndpointToken,
        };

        if (payloadStartMode === 'current') {
          if (!currentPosition) {
            throw new Error(strings.locationUnavailable);
          }

          requestBody.current_latitude = currentPosition.latitude;
          requestBody.current_longitude = currentPosition.longitude;
        }

        if (endpointKey === 'browse') {
          requestBody.refresh_route = refreshRoute;

          if (searchContextKey !== '') {
            requestBody.search_context_key = searchContextKey;
          }
        }

        recordApiCall(endpointKey);
        const response = await fetch(config.rest[endpointKey === 'browse' ? 'browseUrl' : 'routeUrl'], {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(requestBody),
          signal: activeRequestController.signal,
        });
        const responseBody = await response.json().catch(() => ({}));
        debugLog(config, response.ok ? 'info' : 'warn', 'request:response', {
          endpointKey,
          status: response.status,
          ok: response.ok,
          body: responseBody,
        });

        if (!response.ok) {
          throw new Error(responseBody?.message || strings.requestFailed || '');
        }

        if (requestId !== activeRequestId) {
          return true;
        }

        if (endpointKey === 'browse') {
          const previousCategory = state.category || '';
          const previousExpandedCategory = state.expandedCategory || '';
          const previousCategorySearch = state.categorySearch || '';
          const responseBrowse = responseBody?.browse || {};
          const loadMoreRequestFailed =
            appendBrowseResults && String(responseBrowse.searchResultsError || '') !== '';

          if (loadMoreRequestFailed) {
            state.isLoadingMore = false;
            renderCategoryPanels(refs, state, strings);
            showRequestError(errorMessage || strings.requestFailed || '', errorMessage || strings.requestFailed || '');

            return 'failed';
          }

          const appendResponseResults =
            appendBrowseResults &&
            searchContextKey !== '' &&
            searchContextKey === String(state.browse?.searchContextKey || '') &&
            searchContextKey === String(responseBrowse.searchContextKey || '');
          const appendedResults = appendResponseResults
            ? getAppendableSearchResults(state.browse, responseBrowse)
            : [];

          state.browse = appendResponseResults ? mergeBrowseResults(state.browse, responseBrowse, appendedResults) : responseBrowse;
          // A starting-point refresh can arrive after a local reorder. Keep the
          // new origin but apply the latest order to both directions URLs.
          const refreshed = responseBody?.route;
          const currentIds = state.route.selectedWaypointIds || [];
          if (refreshed && !waypointIdsMatch(payload.waypoints, currentIds)) {
            state.route = withWaypointOrder(refreshed, currentIds) || refreshed;
          } else if (refreshed) {
            state.route = refreshed;
          }
          storeTrip(state.route?.selectedWaypointIds, state.travelMode);
          state.category = String(state.browse.categoryKey || payload.category || '');
          state.categorySearch = String(state.browse.categorySearch || payload.category_search || '');
          state.customStartStatus = normalizeCustomStartStatus(state.browse.customStartStatus || '');
          state.isLoadingMore = false;

          if (state.category) {
            state.expandedCategory = state.category === previousCategory ? previousExpandedCategory : state.category;
            state.customResultsExpanded = false;
          } else if (!state.browse.hasSearch) {
            state.expandedCategory = '';
            state.customResultsExpanded = false;
          } else if (String(payload.category_search || '') !== previousCategorySearch) {
            state.expandedCategory = '';
            state.customResultsExpanded = true;
          }

          if (appendResponseResults) {
            renderCategoryPanels(refs, state, strings);
            syncStartUi(refs, state, strings);
            announce(
              refs.liveRegion,
              state.browse?.searchResultsError
                ? errorMessage || strings.requestFailed || ''
                : getLoadMoreAnnouncement(appendedResults.length, state.browse, strings)
            );

            return 'success';
          }
        } else {
          state.route = responseBody?.route || state.route || {};
          if (payload.clear_trip || payload.remove_waypoint) {
            state.tripLimitReached = false;
          }
          if (payload.clear_trip) {
            state.travelMode = 'walking';
            syncTravelMode();
          }
          storeTrip(state.route?.selectedWaypointIds, state.travelMode);
          state.category = String(state.route.categoryKey || state.category || '');
          state.categorySearch = String(state.route.categorySearch || payload.category_search || '');
        }

        state.startMode = String(payload.start_mode || state.startMode || 'default');
        state.customStart = String(payload.custom_start || '');

        renderAll();
        announce(refs.liveRegion, announcementMessage || '');

        return 'success';
      } catch (error) {
        if (error?.name === 'AbortError') {
          debugLog(config, 'info', 'request:aborted', {
            endpointKey,
          });
          if (requestId === activeRequestId && shouldCheckCustomStart) {
            state.customStartStatus = '';
            syncStartUi(refs, state, strings);
          }
          return 'aborted';
        }

        if (requestId !== activeRequestId) {
          return 'stale';
        }

        debugLog(config, 'error', 'request:failed', {
          endpointKey,
          error: error instanceof Error ? error.message : String(error || ''),
          payload,
        });
        if (appendBrowseResults) {
          state.isLoadingMore = false;
          renderCategoryPanels(refs, state, strings);
        }

        showRequestError(
          appendBrowseResults ? errorMessage || strings.requestFailed || '' : error instanceof Error ? error.message : strings.requestFailed || '',
          appendBrowseResults ? errorMessage || strings.requestFailed || '' : ''
        );
        if (shouldCheckCustomStart) {
          state.customStartStatus = '';
          syncStartUi(refs, state, strings);
        }

        return 'failed';
      } finally {
        document.removeEventListener('focusin', cancelRecovery, true);
        document.removeEventListener('pointerdown', cancelRecovery, true);
        if (requestId === activeRequestId) {
          if (appendBrowseResults && state.isLoadingMore) {
            state.isLoadingMore = false;
          }

          setBusyState(root, false);
          setRegionBusyState(refs, state, false);
          setRouteMutationBusyState(root, false);
          setBrowseControlsBusyState(root, false);
          activeRequestController = null;
          activeRequestEndpointKey = '';
          restoreRouteActionFocus(refs, routeFocusRequest);
        }
      }
    };

    const setLocationStatus = (message, pending = false) => {
      if (refs.locationStatus) {
        refs.locationStatus.textContent = message;
      }

      // Leave the start choices available so a visitor can cancel a pending lookup.
      for (const section of [refs.resultsHeading?.closest('section'), refs.tripHeading?.closest('section'), refs.previewCard]) {
        if (section) {
          section.inert = pending;
        }
      }
    };

    const locate = () => new Promise((resolve, reject) => {
      if (!window.isSecureContext) {
        reject(strings.locationInsecure);
        return;
      }
      if (!navigator.geolocation) {
        reject(strings.locationUnavailable);
        return;
      }

      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          const { latitude, longitude } = coords;
          if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
            reject(strings.locationUnavailable);
            return;
          }
          resolve({ latitude: Number(latitude.toFixed(4)), longitude: Number(longitude.toFixed(4)) });
        },
        (error) => reject(error.code === 1 ? strings.locationDenied : error.code === 3 ? strings.locationTimeout : strings.locationUnavailable),
        { timeout: 12000, maximumAge: 0, enableHighAccuracy: true }
      );
    });

    refs.travelModeInputs.forEach((input) => {
      input.addEventListener('change', () => {
        state.travelMode = input.value === 'driving' ? 'driving' : 'walking';
        if (state.route?.selectedWaypointIds?.length) {
          storeTrip(state.route.selectedWaypointIds, state.travelMode);
          renderPreview(refs, state, strings);
        }
      });
    });

    const discardLocationResults = () => {
      // Retain the chosen stops, never the previous origin or its pagination.
      const { selectedWaypointIds, tripWaypoints, tripCountLabel, mapsLinkLabel } = state.route;
      state.route = { selectedWaypointIds, tripWaypoints, tripCountLabel, mapsLinkLabel, needsRefresh: true };
      state.browse = {};
      state.isLoadingMore = false;
      state.category = '';
      state.expandedCategory = '';
      state.customResultsExpanded = Boolean(state.categorySearch);
      refs.resultsList.replaceChildren();
      refs.loadMoreWrap.hidden = true;
      renderCategoryPanels(refs, state, strings);
      renderPreview(refs, state, strings);
      syncHiddenInputs(refs, state);
    };

    refs.startModeInputs.forEach((input) => {
      input.addEventListener('change', async () => {
        const lookupId = ++locationRequestId;
        const previousMode = state.startMode;
        state.startMode = getCheckedStartMode(refs.startModeInputs) || 'default';
        currentPosition = null;
        setLocationStatus('');
        syncStartUi(refs, state, strings);

        if (state.startMode === 'current') {
          activeRequestController?.abort();
          setLocationStatus(strings.locationChecking, true);
          try {
            const position = await locate();
            if (lookupId !== locationRequestId) {
              return;
            }
            currentPosition = position;
            const payload = buildPayload(refs, state);
            if (payload.category || payload.category_search || payload.waypoints.length) {
              const result = await sendRequest('browse', payload, { refreshRoute: true });
              if (lookupId !== locationRequestId) {
                return;
              }
              if (result !== 'success') {
                throw strings.requestFailed;
              }
            }
            setLocationStatus(strings.locationFound);
          } catch (error) {
            if (lookupId !== locationRequestId) {
              return;
            }
            currentPosition = null;
            state.startMode = previousMode;
            syncStartUi(refs, state, strings);
            setLocationStatus(typeof error === 'string' ? error : strings.locationUnavailable);
          }
          return;
        }

        const payload = buildPayload(refs, state);
        if (previousMode === 'current') {
          discardLocationResults();
        }
        if (!hasRestConfig) {
          announce(refs.liveRegion, strings.startingPointUpdated || '');
          return;
        }

        void sendRequest('browse', payload, {
          announcementMessage: strings.startingPointUpdated || '',
          refreshRoute: true,
        });
      });
    });

    if (refs.customStartInput instanceof HTMLInputElement) {
      refs.customStartInput.addEventListener('change', () => {
        state.customStart = refs.customStartInput.value || '';
        syncStartUi(refs, state, strings);

        if (!hasRestConfig) {
          announce(refs.liveRegion, strings.startingPointUpdated || '');
          return;
        }

        void sendRequest('browse', buildPayload(refs, state), {
          announcementMessage: strings.startingPointUpdated || '',
          refreshRoute: true,
        });
      });
    }

    if (refs.categorySearchInput instanceof HTMLInputElement) {
      refs.categorySearchInput.addEventListener('input', () => {
        state.categorySearch = refs.categorySearchInput.value || '';
      });

      refs.categorySearchInput.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' || !hasRestConfig) {
          return;
        }

        event.preventDefault();

        const payload = buildPayload(refs, state);
        payload.category = '';
        payload.category_search = refs.categorySearchInput.value || '';
        state.expandedCategory = '';
        state.customResultsExpanded = true;

        void sendRequest('browse', payload, {
          announcementMessage: strings.resultsUpdated || '',
          refreshRoute: shouldRefreshBrowseRoute(state.route),
        });
      });
    }

    if (refs.form instanceof HTMLFormElement) {
      // Native keyboard and assistive activations have no pointer click count.
      let keyboardButton = null;
      refs.form.addEventListener('click', (event) => {
        keyboardButton = event.detail === 0 ? event.target.closest('button[data-plan-route-mutation]') : null;
      });

      refs.form.addEventListener('submit', (event) => {
        const submitter = event.submitter;
        const recoverFocus = keyboardButton === submitter && document.activeElement === submitter;
        keyboardButton = null;

        if (!(submitter instanceof HTMLButtonElement) || !hasRestConfig) {
          return;
        }

        let endpointKey = 'browse';
        let announcementMessage = strings.resultsUpdated || '';
        const payload = buildPayload(refs, state);
        const routeFocusRequest = recoverFocus ? {
          button: submitter,
          index: Array.from(refs.tripList.children).indexOf(submitter.closest('[data-waypoint-id]')),
        } : null;

        if (submitter.matches('[data-plan-category-button]')) {
          const nextCategory = submitter.getAttribute('data-category-key') || '';

          if (nextCategory === state.category) {
            const categoryLabel =
              submitter.querySelector('.plan-your-day__category-title')?.textContent?.trim() || nextCategory;

            event.preventDefault();
            state.expandedCategory = state.expandedCategory === nextCategory ? '' : nextCategory;
            state.customResultsExpanded = false;
            renderCategoryPanels(refs, state, strings);
            announce(
              refs.liveRegion,
              state.expandedCategory === nextCategory
                ? formatTemplate(strings.categoryResultsExpanded || '', { category: categoryLabel })
                : formatTemplate(strings.categoryResultsCollapsed || '', { category: categoryLabel })
            );
            return;
          }

          payload.category = nextCategory;
          payload.category_search = '';
          state.expandedCategory = nextCategory;
          state.customResultsExpanded = false;
        } else if (submitter.matches('[data-plan-action="search-category-query"]')) {
          payload.category = '';
          payload.category_search = refs.categorySearchInput instanceof HTMLInputElement ? refs.categorySearchInput.value || '' : '';
          state.expandedCategory = '';
          state.customResultsExpanded = true;
        } else if (submitter.matches('[data-plan-action="add-waypoint"]')) {
          payload.waypoints = [...payload.waypoints, submitter.getAttribute('data-place-id') || submitter.value || ''];
          endpointKey = 'route';
          announcementMessage = strings.tripUpdated || '';
        } else if (submitter.matches('[data-plan-action="remove-waypoint"]')) {
          payload.remove_waypoint = submitter.getAttribute('data-place-id') || submitter.value || '';
          endpointKey = 'route';
          announcementMessage = strings.tripUpdated || '';
        } else if (submitter.matches('[data-plan-clear-trip]')) {
          payload.clear_trip = true;
          endpointKey = 'route';
          announcementMessage = strings.tripUpdated || '';
        } else if (submitter.name === 'move_waypoint' && submitter.value) {
          event.preventDefault();
          if (applyLocalWaypointMove(submitter.value, routeFocusRequest)) {
            return;
          }

          payload.move_waypoint = submitter.value;
          endpointKey = 'route';
          announcementMessage = strings.tripUpdated || '';
        }

        event.preventDefault();
        void sendRequest(endpointKey, payload, {
          announcementMessage,
          refreshRoute: endpointKey === 'browse' ? shouldRefreshBrowseRoute(state.route) : undefined,
          routeFocusRequest,
        });
      });
    }

    root.addEventListener('click', (event) => {
      const target = event.target;

      if (!(target instanceof HTMLElement)) {
        return;
      }

      const disabledOpenLink = target.closest('[data-plan-open-link][aria-disabled="true"]');

      if (disabledOpenLink instanceof HTMLElement) {
        event.preventDefault();
        announce(refs.liveRegion, strings.openMapsDisabled || '');
        return;
      }

      const waypointStatus = target.closest('[data-plan-waypoint-status]');

      if (waypointStatus instanceof HTMLButtonElement) {
        const scrollTarget =
          refs.mapWrap instanceof HTMLElement && !refs.mapWrap.hidden
            ? refs.mapWrap
            : refs.previewCard;

        event.preventDefault();

        if (scrollTarget instanceof HTMLElement) {
          scrollTarget.scrollIntoView({
            behavior: prefersReducedMotion ? 'auto' : 'smooth',
            block: 'start',
          });
        }

        return;
      }

      const startToggle = target.closest('[data-plan-start-toggle]');

      if (startToggle instanceof HTMLButtonElement) {
        event.preventDefault();
        if (isStartPanelOpen) {
          closeStartPanel();
        } else {
          openStartPanel();
        }
        announce(
          refs.liveRegion,
          isStartPanelOpen ? strings.startOptionsExpanded || '' : strings.startOptionsCollapsed || ''
        );
        return;
      }

      const colorModeToggle = target.closest('[data-plan-color-mode-toggle]');

      if (colorModeToggle instanceof HTMLButtonElement) {
        event.preventDefault();

        const currentMode = root.getAttribute('data-plan-color-mode') === COLOR_MODE_DARK
          ? COLOR_MODE_DARK
          : COLOR_MODE_LIGHT;
        const nextMode = currentMode === COLOR_MODE_DARK ? COLOR_MODE_LIGHT : COLOR_MODE_DARK;

        setStoredColorMode(nextMode);
        applyColorMode(root, refs, nextMode, strings);
        return;
      }

      const customResultsButton = target.closest('[data-plan-custom-results-button]');

      if (customResultsButton instanceof HTMLButtonElement) {
        event.preventDefault();

        if (!state.browse?.hasSearch || state.category) {
          return;
        }

        state.expandedCategory = '';
        state.customResultsExpanded = !state.customResultsExpanded;
        renderCategoryPanels(refs, state, strings);
        announce(
          refs.liveRegion,
          state.customResultsExpanded
            ? String(strings.customResultsExpanded || '')
            : String(strings.customResultsCollapsed || '')
        );
        return;
      }

      const loadMoreButton = target.closest('[data-plan-load-more-button]');

      if (loadMoreButton instanceof HTMLButtonElement) {
        event.preventDefault();

        if (!hasRestConfig || state.isLoadingMore || loadMoreButton.disabled) {
          return;
        }

        const nextPageToken = String(state.browse?.nextPageToken || '');

        if (!nextPageToken) {
          announce(refs.liveRegion, strings.noMoreResults || '');
          return;
        }

        state.isLoadingMore = true;
        renderCategoryPanels(refs, state, strings);
        announce(refs.liveRegion, strings.loadingMoreResults || '');

        void sendRequest(
          'browse',
          {
            ...buildPayload(refs, state),
            page_token: nextPageToken,
            append_results: true,
          },
          {
            appendBrowseResults: true,
            errorMessage: strings.loadMoreError || '',
            refreshRoute: false,
            searchContextKey: String(state.browse?.searchContextKey || ''),
          }
        );
      }
    });

    root.addEventListener('keydown', (event) => {
      const target = event.target;

      if (!(target instanceof HTMLElement)) {
        return;
      }

      const disabledOpenLink = target.closest('[data-plan-open-link][aria-disabled="true"]');

      if (!(disabledOpenLink instanceof HTMLElement)) {
        return;
      }

      if (event.key !== 'Enter' && event.key !== ' ') {
        return;
      }

      event.preventDefault();
      announce(refs.liveRegion, strings.openMapsDisabled || '');
    });

    renderAll();
    updateStartPanelState();
    root.classList.add('is-enhanced');

    if (shouldHydrateOnLoad) {
      if (!hasRestConfig) {
        showRequestError(strings.requestFailed || '');
        return;
      }

      void sendRequest('browse', buildPayload(refs, state), {
        refreshRoute: true,
      });
    } else if (shouldHydrateStoredWaypoints) {
      if (!hasRestConfig) {
        showRequestError(strings.requestFailed || '');
        return;
      }

      void sendRequest('route', buildPayload(refs, state), {
        announcementMessage: '',
      });
    } else {
      storeTrip(state.route?.selectedWaypointIds, state.travelMode);
    }
  };

  const init = () => {
    document.querySelectorAll(ROOT_SELECTOR).forEach(initRoot);
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();

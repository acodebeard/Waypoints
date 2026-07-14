( function( blocks, blockEditor, components, element, i18n ) {
	'use strict';

	var el = element.createElement;
	var Fragment = element.Fragment;
	var __ = i18n.__;
	var sprintf = i18n.sprintf;
	var InspectorControls = blockEditor.InspectorControls;
	var useBlockProps = blockEditor.useBlockProps;
	var Button = components.Button;
	var PanelBody = components.PanelBody;
	var Placeholder = components.Placeholder;
	var SelectControl = components.SelectControl;
	var TextControl = components.TextControl;
	var useRef = element.useRef;
	var useState = element.useState;

	function getSettings() {
		if ( typeof window === 'undefined' || ! window.waypointsAddToWaypointsBlock ) {
			return {};
		}

		return window.waypointsAddToWaypointsBlock;
	}

	function getDefaultLabel() {
		var settings = getSettings();

		return settings.strings && settings.strings.defaultLabel ? settings.strings.defaultLabel : __( 'Add to waypoints', 'waypoints-trip-planner' );
	}

	function sanitizePlaceId( placeId ) {
		return String( placeId || '' ).replace( /[^A-Za-z0-9_-]/g, '' );
	}

	function stripMarkup( value ) {
		return String( value || '' )
			.replace( /<[^>]*>/g, '' )
			.replace( /&nbsp;/g, ' ' )
			.replace( /\s+/g, ' ' )
			.trim();
	}

	function getCategoryOptions() {
		var settings = getSettings();

		if ( Array.isArray( settings.categoryOptions ) && settings.categoryOptions.length ) {
			return settings.categoryOptions;
		}

		return [
			{ label: __( 'No category selected', 'waypoints-trip-planner' ), value: '' },
		];
	}

	function getPlaceLookupMinLength() {
		var settings = getSettings();
		var minLength = parseInt( settings.placeLookupMinLength, 10 );

		return Number.isInteger( minLength ) && minLength > 0 ? minLength : 3;
	}

	function buildPlaceLookupUrl( query ) {
		var settings = getSettings();

		try {
			var lookupUrl = new URL(
				settings.ajaxUrl || '/wp-admin/admin-ajax.php',
				window.location.origin
			);

			lookupUrl.searchParams.set( 'action', settings.placeLookupAction || 'waypoints_add_to_waypoints_place_lookup' );
			lookupUrl.searchParams.set( 'nonce', settings.placeLookupNonce || '' );
			lookupUrl.searchParams.set( 'query', query );

			return lookupUrl;
		} catch ( error ) {
			return null;
		}
	}

	function lookupGooglePlaces( query ) {
		var lookupUrl = buildPlaceLookupUrl( query );

		if ( ! lookupUrl || typeof window.fetch !== 'function' ) {
			return Promise.reject( new Error( __( 'Google place lookup is not available in this editor session.', 'waypoints-trip-planner' ) ) );
		}

		return window.fetch( lookupUrl.toString(), {
			credentials: 'same-origin',
			headers: {
				Accept: 'application/json',
			},
		} ).then( function( response ) {
			return response.json().catch( function() {
				return {};
			} ).then( function( payload ) {
				if ( ! response.ok || ! payload || ! payload.success ) {
					throw new Error(
						( payload && payload.data && payload.data.message ) ||
						__( 'Google place lookup is unavailable right now.', 'waypoints-trip-planner' )
					);
				}

				return Array.isArray( payload.data && payload.data.places ) ? payload.data.places : [];
			} );
		} );
	}

	blocks.registerBlockType( 'waypoints/add-to-waypoints', {
		edit: function( props ) {
			var attributes = props.attributes || {};
			var safePlaceId = sanitizePlaceId( attributes.placeId );
			var placeLabel = stripMarkup( attributes.placeLabel );
			var label = stripMarkup( attributes.label ) || getDefaultLabel();
			var blockProps = useBlockProps( {
				className: 'wp-block-waypoints-add-to-waypoints',
			} );
			var placeLookupMinLength = getPlaceLookupMinLength();
			var requestIdRef = useRef( 0 );
			var placeLookupState = useState( '' );
			var placeLookupQuery = placeLookupState[0];
			var setPlaceLookupQuery = placeLookupState[1];
			var resultsState = useState( [] );
			var placeLookupResults = resultsState[0];
			var setPlaceLookupResults = resultsState[1];
			var messageState = useState( '' );
			var placeLookupMessage = messageState[0];
			var setPlaceLookupMessage = messageState[1];
			var loadingState = useState( false );
			var isPlaceLookupLoading = loadingState[0];
			var setIsPlaceLookupLoading = loadingState[1];
			var activePlaceLookupQuery = stripMarkup( placeLookupQuery || placeLabel );
			var canSearchPlaces = activePlaceLookupQuery.length >= placeLookupMinLength && ! isPlaceLookupLoading;

			function setAttributes( nextAttributes ) {
				props.setAttributes( nextAttributes );
			}

			function runPlaceLookup() {
				var query = stripMarkup( placeLookupQuery || placeLabel );

				if ( query.length < placeLookupMinLength ) {
					setPlaceLookupResults( [] );
					setPlaceLookupMessage(
						sprintf( __( 'Enter at least %d characters to search Google places.', 'waypoints-trip-planner' ), placeLookupMinLength )
					);
					return;
				}

				var requestId = requestIdRef.current += 1;

				setIsPlaceLookupLoading( true );
				setPlaceLookupMessage( __( 'Searching Google Places.', 'waypoints-trip-planner' ) );

				lookupGooglePlaces( query ).then( function( places ) {
					if ( requestId !== requestIdRef.current ) {
						return;
					}

					setPlaceLookupResults( places );
					setPlaceLookupMessage(
						places.length === 1
							? __( 'Found 1 Google place result.', 'waypoints-trip-planner' )
							: places.length > 1
								? sprintf( __( 'Found %d Google place results.', 'waypoints-trip-planner' ), places.length )
								: __( 'No matching Google places found.', 'waypoints-trip-planner' )
					);
				} ).catch( function( error ) {
					if ( requestId !== requestIdRef.current ) {
						return;
					}

					setPlaceLookupResults( [] );
					setPlaceLookupMessage( error && error.message ? error.message : __( 'Google place lookup is unavailable right now.', 'waypoints-trip-planner' ) );
				} ).finally( function() {
					if ( requestId === requestIdRef.current ) {
						setIsPlaceLookupLoading( false );
					}
				} );
			}

			function selectPlace( place ) {
				var nextPlaceId = sanitizePlaceId( place && place.id );
				var nextPlaceLabel = stripMarkup( ( place && place.label ) || ( place && place.address ) || __( 'Google place', 'waypoints-trip-planner' ) );

				if ( ! nextPlaceId ) {
					return;
				}

				setAttributes( {
					placeId: nextPlaceId,
					placeLabel: nextPlaceLabel,
				} );
				setPlaceLookupMessage( sprintf( __( 'Selected %s.', 'waypoints-trip-planner' ), nextPlaceLabel ) );
			}

			return el(
				Fragment,
				null,
				el(
					InspectorControls,
					null,
					el(
						PanelBody,
						{
							title: __( 'Waypoint place', 'waypoints-trip-planner' ),
							initialOpen: true,
						},
						el(
							'div',
							{ className: 'waypoints-add-block-editor__place-lookup-search' },
							el( TextControl, {
								label: __( 'Find place', 'waypoints-trip-planner' ),
								value: placeLookupQuery || '',
								placeholder: placeLabel || __( 'Place name', 'waypoints-trip-planner' ),
								onChange: setPlaceLookupQuery,
								onKeyDown: function( event ) {
									if ( event.key === 'Enter' ) {
										event.preventDefault();
										runPlaceLookup();
									}
								},
								help: __( 'Search by place name, then choose the result for this Waypoints link.', 'waypoints-trip-planner' ),
							} ),
							el(
								Button,
								{
									className: 'waypoints-add-block-editor__place-lookup-search-button',
									variant: 'secondary',
									onClick: runPlaceLookup,
									isBusy: isPlaceLookupLoading,
									disabled: ! canSearchPlaces,
								},
								__( 'Search places', 'waypoints-trip-planner' )
							)
						),
						el(
							'p',
							{
								className: 'waypoints-add-block-editor__place-lookup-status',
								role: 'status',
								'aria-live': 'polite',
							},
							placeLookupMessage || ''
						),
						placeLookupResults.length > 0 &&
							el(
								'ul',
								{ className: 'waypoints-add-block-editor__place-lookup-results' },
								placeLookupResults.map( function( place ) {
									var resultPlaceId = sanitizePlaceId( place && place.id );
									var isSelected = Boolean( safePlaceId && resultPlaceId && safePlaceId === resultPlaceId );

									return el(
										'li',
										{
											key: resultPlaceId || place.id,
											className: 'waypoints-add-block-editor__place-lookup-result' + ( isSelected ? ' is-selected' : '' ),
										},
										el(
											'span',
											{ className: 'waypoints-add-block-editor__place-lookup-copy' },
											el(
												'strong',
												{ className: 'waypoints-add-block-editor__place-lookup-label' },
												place.label || __( 'Unnamed Google place', 'waypoints-trip-planner' )
											),
											place.address && el(
												'span',
												{ className: 'waypoints-add-block-editor__place-lookup-address' },
												place.address
											)
										),
										el(
											'div',
											{ className: 'waypoints-add-block-editor__place-lookup-result-actions' },
											isSelected && el(
												'span',
												{ className: 'waypoints-add-block-editor__selected-badge' },
												__( 'Selected', 'waypoints-trip-planner' )
											),
											el(
												Button,
												{
													className: 'waypoints-add-block-editor__place-lookup-result-button',
													variant: isSelected ? 'primary' : 'secondary',
													onClick: function() {
														selectPlace( place );
													},
													'aria-label': sprintf(
														__( 'Use %s for this Waypoints link', 'waypoints-trip-planner' ),
														place.label || place.address || __( 'this place', 'waypoints-trip-planner' )
													),
												},
												__( 'Use', 'waypoints-trip-planner' )
											)
										)
									);
								} )
							),
						el(
							'p',
							{ className: 'waypoints-add-block-editor__selected-place' },
							el(
								'strong',
								{ className: 'waypoints-add-block-editor__selected-place-label' },
								__( 'Selected place', 'waypoints-trip-planner' )
							),
							el(
								'span',
								{ className: 'waypoints-add-block-editor__selected-place-value' },
								placeLabel || safePlaceId || __( 'No place selected', 'waypoints-trip-planner' )
							)
						),
						el( SelectControl, {
							label: __( 'Planner category', 'waypoints-trip-planner' ),
							value: attributes.category || '',
							options: getCategoryOptions(),
							onChange: function( value ) {
								setAttributes( { category: value } );
							},
						} ),
						el( TextControl, {
							label: __( 'Button label', 'waypoints-trip-planner' ),
							value: attributes.label || '',
							placeholder: getDefaultLabel(),
							onChange: function( value ) {
								setAttributes( { label: value } );
							},
						} )
					),
					el(
						PanelBody,
						{
							title: __( 'Manual waypoint setup', 'waypoints-trip-planner' ),
							initialOpen: false,
						},
						el( TextControl, {
							label: __( 'Manual Google Place ID', 'waypoints-trip-planner' ),
							value: attributes.placeId || '',
							onChange: function( value ) {
								setAttributes( {
									placeId: sanitizePlaceId( value ),
									placeLabel: '',
								} );
							},
							help: __( 'Use this only when place search cannot find the exact waypoint.', 'waypoints-trip-planner' ),
						} )
					)
				),
				el(
					'div',
					blockProps,
					safePlaceId
						? el(
							'a',
							{
								className: 'waypoints-add-link',
								href: '#',
								onClick: function( event ) {
									event.preventDefault();
								},
							},
							label
						)
						: el(
							Placeholder,
							{
								label: __( 'Add to Waypoints', 'waypoints-trip-planner' ),
								instructions: __( 'Choose a Google place in the block settings.', 'waypoints-trip-planner' ),
							}
						)
				)
			);
		},
		save: function() {
			return null;
		},
	} );
} )( window.wp.blocks, window.wp.blockEditor, window.wp.components, window.wp.element, window.wp.i18n );

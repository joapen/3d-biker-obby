/**
 * Biker Obby - game-side SDK (bo-sdk.js)
 * --------------------------------------
 * OPTIONAL. Include this in the game build (you host it) so it can report runs
 * and load/save the player's progress to WordPress across origins. The game
 * talks only to its parent window via postMessage; the WordPress host validates
 * the message source and origin.
 *
 * API:
 *   BikerObby.ready()
 *   BikerObby.reportRun({ distanceKm, score, world, durationSeconds, meta })
 *   BikerObby.saveData(obj)                 // persist skills/progress
 *   BikerObby.loadData()                    // request saved data (see onData)
 *   BikerObby.onData(fn)                    // fn({ data, profile }) when loaded
 *   BikerObby.onStart(fn)                   // host asked to (re)start
 *
 * Messages game -> host: { type: "bo:ready" | "bo:run" | "bo:save" | "bo:load", ... }
 * Messages host -> game: { type: "bo:ack" | "bo:saved" | "bo:data" | "bo:start", ... }
 */
( function ( global ) {
	'use strict';
	if ( global.BikerObby && global.BikerObby.__bo_loaded ) {
		return;
	}
	var dataCbs = [];
	var startCbs = [];

	function post( payload ) {
		try {
			global.parent.postMessage( payload, '*' );
		} catch ( e ) { /* running standalone */ }
	}
	function num( v, d ) { var n = Number( v ); return isFinite( n ) ? n : ( d || 0 ); }

	var BikerObby = {
		__bo_loaded: true,
		ready: function () { post( { type: 'bo:ready' } ); },
		reportRun: function ( r ) {
			r = r || {};
			post( {
				type: 'bo:run',
				distanceKm: num( r.distanceKm ),
				score: num( r.score ),
				world: String( r.world || '' ),
				durationSeconds: num( r.durationSeconds ),
				meta: r.meta || {}
			} );
		},
		saveData: function ( obj ) { post( { type: 'bo:save', saveData: obj || {} } ); },
		loadData: function () { post( { type: 'bo:load' } ); },
		onData: function ( fn ) { if ( typeof fn === 'function' ) { dataCbs.push( fn ); } },
		onStart: function ( fn ) { if ( typeof fn === 'function' ) { startCbs.push( fn ); } }
	};

	global.addEventListener( 'message', function ( ev ) {
		var m = ev && ev.data;
		if ( ! m || typeof m !== 'object' ) { return; }
		if ( m.type === 'bo:data' ) {
			dataCbs.forEach( function ( fn ) { try { fn( { data: m.data || {}, profile: m.profile || null } ); } catch ( e ) {} } );
		} else if ( m.type === 'bo:start' ) {
			startCbs.forEach( function ( fn ) { try { fn(); } catch ( e ) {} } );
		}
	} );

	global.BikerObby = BikerObby;
	if ( global.document && global.document.readyState !== 'loading' ) {
		BikerObby.ready();
	} else if ( global.document ) {
		global.document.addEventListener( 'DOMContentLoaded', function () { BikerObby.ready(); } );
	}
} )( window );

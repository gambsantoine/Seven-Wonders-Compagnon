'use strict';
/* PUBLIC_URL mal formée : ignorée (pas d'injection dans la page). */
process.env.PUBLIC_URL = 'javascript:alert(1)//"><script>';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SITE } = require('../server.js');

test('PUBLIC_URL invalide ignorée', () => assert.equal(SITE, ''));

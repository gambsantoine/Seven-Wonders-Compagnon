/*
 * Point d'entrée pour Plesk / Phusion Passenger (« Application Startup File » = passenger.cjs).
 * Passenger charge ce fichier avec require() : on charge le serveur TypeScript, qui appelle lui-même listen().
 * Passenger intercepte listen() : PORT et HOST sont ignorés, c'est nginx qui reçoit le trafic.
 */
'use strict';

if (!process.features.typescript) {
  console.error('Compagnon 7 Wonders : Node.js ' + process.version + ' ne sait pas exécuter TypeScript. Choisissez Node.js 22.18 ou plus dans Plesk.');
  process.exit(1);
}

import('./server.ts').catch(err => {
  console.error('Compagnon 7 Wonders : échec du démarrage', err);
  process.exit(1);
});

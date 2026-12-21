/*
 * Compagnon 7 Wonders : point d'entrée du serveur (`node server.ts`).
 * TypeScript exécuté directement par Node ≥ 22.18 (suppression des types) : aucun build, aucune dépendance d'exécution.
 * Tout vit en mémoire ; une salle disparaît 4 heures après sa création.
 */
import { createApp } from './src/app.ts';
import { LIMITS, loadConfig } from './src/config.ts';

const config = loadConfig();
const app = createApp(config);
setInterval(() => app.sweep(), LIMITS.sweepEveryMs).unref();
app.server.listen(config.port, config.host, () => console.log(`Compagnon 7 Wonders sur http://${config.host}:${config.port}`));

# Compagnon 7 Wonders : serveur TypeScript exécuté directement par Node (≥ 22.18), sans build ni dépendance d'exécution.
FROM node:22-alpine

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000

WORKDIR /app

# Aucune dépendance d'exécution (TypeScript ne sert qu'à vérifier les types en dev) : pas de npm install.
COPY --chown=node:node package.json server.ts ./
COPY --chown=node:node src ./src
COPY --chown=node:node public ./public

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/" || exit 1

CMD ["node", "server.ts"]

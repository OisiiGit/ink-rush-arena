FROM node:24-alpine
WORKDIR /game
ENV HOST=0.0.0.0 PORT=4173
COPY --chown=node:node public/ ./public/
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-fund --no-audit
COPY --chown=node:node local-server.mjs broker.mjs relay-core.mjs ./
USER node
EXPOSE 4173
CMD ["node","local-server.mjs"]

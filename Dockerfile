FROM node:22-alpine
ENV NODE_ENV=production PORT=4181 HOTE=0.0.0.0
WORKDIR /app
COPY serveur.mjs analyse.mjs extracteurs.mjs referentiel.mjs sources.json ./
COPY public ./public
# donnees/ est un volume : il doit appartenir à l'utilisateur node
RUN mkdir donnees && chown node:node donnees
USER node
EXPOSE 4181
CMD ["node", "serveur.mjs"]

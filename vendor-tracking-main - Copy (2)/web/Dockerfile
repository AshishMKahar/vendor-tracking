FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm install --no-audit --no-fund
COPY . .
ARG EXPO_PUBLIC_POCKETBASE_URL
ENV EXPO_PUBLIC_POCKETBASE_URL=$EXPO_PUBLIC_POCKETBASE_URL
RUN npx expo export --platform web --clear

FROM caddy:2-alpine
COPY web/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv

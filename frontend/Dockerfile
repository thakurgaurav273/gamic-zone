# ── Development: Vite dev server (source is bind-mounted by compose)
FROM node:20-slim AS dev
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --no-audit --no-fund
COPY . .
EXPOSE 8081
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--port", "8081"]

# ── Build static bundle (VITE_* values are baked in at build time)
FROM dev AS build
ARG VITE_API_URL=http://localhost:3001/api
ARG VITE_WS_URL=http://localhost:3001
ARG VITE_SITE_URL=https://joyrack.rentrik.in
ENV VITE_API_URL=$VITE_API_URL VITE_WS_URL=$VITE_WS_URL VITE_SITE_URL=$VITE_SITE_URL
RUN npm run build

# ── Production: nginx serving the SPA
FROM nginx:1.27-alpine AS prod
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80

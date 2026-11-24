# Build
FROM <OCI_REGISTRY_URL>/base-images/node-nodeprune:24.9.0-alpine3.22 AS build

RUN yarn config set registry https://<VERDACCIO-SERVER>

WORKDIR /opt
COPY package.json yarn.lock ./

RUN yarn install --frozen-lockfile --ignore-scripts && \
    yarn upgrade 2020-71_mp_biblioteca-morpheus-utilidades --latest

COPY . .

RUN yarn build


# Runtime
FROM <OCI_REGISTRY_URL>/base-images/node:24.9.0-alpine3.22

ENV NODE_ENV=production \
    PORT=80 \
    PROJECT_NAME="<PROJECT_NAME>"

WORKDIR /opt

COPY --from=build /opt/dist ./dist
COPY --from=build /opt/package.json ./
COPY --from=build /opt/node_modules ./node_modules

RUN apk --no-cache add tzdata

EXPOSE 80
CMD ["node", "dist/index.js"]

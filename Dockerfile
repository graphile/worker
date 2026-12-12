FROM node:24-alpine AS builder

WORKDIR /worker/

COPY package.json yarn.lock .yarnrc.yml ./
RUN corepack enable
RUN yarn install --immutable

COPY tsconfig.json eslint.config.js .lintignore .prettierrc.js ./
COPY ./sql ./sql
COPY ./src ./src
COPY ./scripts ./scripts

RUN yarn run prepack
RUN yarn workspaces focus --all --production && yarn cache clean

FROM node:24-alpine
LABEL description="High performance Node.js/PostgreSQL job queue "

WORKDIR /worker/
ENTRYPOINT ["./dist/cli.js"]

COPY package.json yarn.lock .yarnrc.yml *.md /worker/
COPY --from=builder /worker/node_modules/ /worker/node_modules/
COPY --from=builder /worker/dist/ /worker/dist/
COPY --from=builder /worker/sql/ /worker/sql/

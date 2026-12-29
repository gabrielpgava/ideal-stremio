FROM node:24-alpine
WORKDIR /app
COPY --chown=node:node src/ src/
COPY --chown=node:node public/ public/
COPY --chown=node:node package.json .
USER node
ENV HOST=0.0.0.0 PORT=7000 STATE_DIRECTORY=/home/node/.ideal-state
EXPOSE 7000
HEALTHCHECK --interval=30s --timeout=4s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "src/server.mjs"]

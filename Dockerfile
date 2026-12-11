# The AccessRescue web platform: the built React app plus server.py's data API, in one small image.
# No Spark or Java: the server reads the saved Gold tables with pandas. See docs/deploy.md.
#
#   docker build -t accessrescue-web .
#   docker run --rm -p 8765:8765 accessrescue-web        ->  http://127.0.0.1:8765

# 1. Build the site.
FROM node:22-slim AS site
WORKDIR /web
COPY web/package.json web/package-lock.json ./
# Playwright is only for the browser checks; do not download its browsers into the image.
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npm run build

# 2. Serve it.
FROM python:3.12-slim
WORKDIR /app
RUN pip install --no-cache-dir pandas==2.2.3 pyarrow==26.0.1 numpy==2.5.5
COPY server.py assistant.py llm.py planner.py whatsapp_bot.py ./
COPY data/gold ./data/gold
COPY --from=site /web/dist ./web/dist
# Listen on every interface inside the container. Hosts that set PORT (Render, Hugging Face) override it.
ENV ACCESSRESCUE_WEB_HOST=0.0.0.0 PORT=8765 PYTHONUNBUFFERED=1
# Run as an unprivileged user.
RUN useradd --create-home app && chown -R app /app
USER app
EXPOSE 8765
CMD ["python", "server.py"]

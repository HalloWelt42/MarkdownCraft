FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    MARKDOWNCRAFT_DATEN_ORDNER=/daten \
    MARKDOWNCRAFT_PORT=8597

# Kein git nötig: appkern kommt als Archiv eines festen Commits.
WORKDIR /app
# Genau die Pakete der Sperrdatei (aufgelöst aus requirements.txt für Linux aarch64, Python 3.12), ohne weitere
# Auflösung; LIZENZEN.txt nennt ihre Lizenzen mit Texten (erzeugt von tools/lizenzen.mjs).
COPY requirements.lock LIZENZEN.txt ./
RUN pip install --no-cache-dir --no-deps -r requirements.lock
COPY markdowncraft_sync ./markdowncraft_sync

RUN useradd --create-home --uid 1000 markdowncraft && mkdir -p /daten && chown markdowncraft /daten
USER markdowncraft

EXPOSE 8597
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD python -c "import urllib.request,os; urllib.request.urlopen(f'http://127.0.0.1:{os.environ[\"MARKDOWNCRAFT_PORT\"]}/api/v1/zustand', timeout=4)"

CMD ["python", "-m", "markdowncraft_sync"]

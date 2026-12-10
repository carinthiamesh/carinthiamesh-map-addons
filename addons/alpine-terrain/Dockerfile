FROM python:3.12-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
        gdal-bin \
        ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && pip install --no-cache-dir numpy

WORKDIR /app
COPY build_tiles.py /app/build_tiles.py

ENTRYPOINT ["python3", "/app/build_tiles.py"]

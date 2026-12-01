# =====================================================================
# Modular-NeuroClips Studio - Production Container
# =====================================================================
FROM python:3.12-slim

ARG INSTALL_GPU_STACK=false

# Set environment variables
ENV PYTHONUNBUFFERED=1 \
    DEBIAN_FRONTEND=noninteractive \
    DASHBOARD_HOST=0.0.0.0 \
    DASHBOARD_PORT=8000 \
    DEVICE=cpu

# Install system dependencies, FFmpeg, Chromium NSS/NSPR runtime libs & Fonts
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    fonts-dejavu-core \
    fonts-liberation \
    libnspr4 \
    libnss3 \
    curl \
    git \
    build-essential \
    ca-certificates \
    && curl -fsSL https://deb.nodesource.com/setup_20.x | bash - \
    && apt-get install -y nodejs \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install Python dependencies (slim core runtime by default; opt-in GPU stack)
COPY requirements.txt requirements-core.txt ./
RUN pip install --no-cache-dir --upgrade pip && \
    if [ "$INSTALL_GPU_STACK" = "true" ]; then \
        pip install --no-cache-dir torch torchvision --index-url https://download.pytorch.org/whl/cpu && \
        pip install --no-cache-dir -r requirements.txt; \
    else \
        pip install --no-cache-dir -r requirements-core.txt; \
    fi

# Install Remotion dependencies strictly, pre-fetch headless browser, and pre-bundle composition
COPY remotion ./remotion
RUN cd remotion && \
    npm install --omit=dev && \
    npx remotion browser ensure && \
    npx remotion bundle src/index.ts --out-dir build

# Copy full application codebase
COPY . .

# Create required runtime directories and run as non-root user
RUN useradd -m -u 10001 -s /bin/bash appuser && \
    mkdir -p render_output curriculum_output exports identities assets_library remotion/build/public/renders && \
    chown -R appuser:appuser /app

USER appuser

# Expose Web Portal Port
EXPOSE 8000

# Launch Studio
CMD ["uvicorn", "src.dashboard:app", "--host", "0.0.0.0", "--port", "8000"]

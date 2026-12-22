# SOCIALHAUS STUDIO · procesador de video
# Build context: repository root.  docker build -f apps/worker/Dockerfile .
FROM node:22-bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg fontconfig fonts-dejavu-core curl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

# The 12 brand fonts offered in the brand kit (Google Fonts, OFL licence)
ENV FONTS_DIR=/app/fonts
RUN mkdir -p $FONTS_DIR && cd $FONTS_DIR && for f in \
    "montserrat/Montserrat%5Bwght%5D.ttf" "poppins/Poppins-Bold.ttf" "poppins/Poppins-Regular.ttf" \
    "inter/Inter%5Bopsz,wght%5D.ttf" "lato/Lato-Bold.ttf" "lato/Lato-Regular.ttf" "raleway/Raleway%5Bwght%5D.ttf" \
    "nunito/Nunito%5Bwght%5D.ttf" "josefinsans/JosefinSans%5Bwght%5D.ttf" "archivoblack/ArchivoBlack-Regular.ttf" \
    "bebasneue/BebasNeue-Regular.ttf" "playfairdisplay/PlayfairDisplay%5Bwght%5D.ttf" \
    "dmserifdisplay/DMSerifDisplay-Regular.ttf" "cormorantgaramond/CormorantGaramond%5Bwght%5D.ttf"; do \
      curl -fsSLO "https://raw.githubusercontent.com/google/fonts/main/ofl/$f" || echo "font not found: $f"; \
    done && fc-cache -f

WORKDIR /app
RUN corepack enable
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages/core packages/core
COPY apps/worker apps/worker
RUN pnpm install --frozen-lockfile --filter @sh/worker...

ENV NODE_ENV=production WORK_DIR=/tmp
CMD ["pnpm", "-F", "@sh/worker", "start"]

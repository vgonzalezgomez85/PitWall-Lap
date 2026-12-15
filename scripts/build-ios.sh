#!/usr/bin/env bash
# Genera el archivo de release de iOS y lo sube a App Store Connect (TestFlight).
#
# Pasos: sync del changelog → expo prebuild (aplica app.json a ios/: versión,
# bundle ID y config plugins) → xcodebuild archive → exportArchive con
# destino "upload" (firma con Apple Distribution y sube el build).
#
# Requisitos (una sola vez, ver docs/testflight.md):
#   - Cuenta de pago del Apple Developer Program y la app creada en App Store
#     Connect con el mismo bundle ID que app.json.
#   - Haber iniciado sesión con ese Apple ID en Xcode → Ajustes → Cuentas.
#   - APPLE_TEAM_ID: el Team ID de la cuenta de pago (developer.apple.com →
#     Cuenta → Membresía).
#
# El número de build (CFBundleVersion) se genera con la fecha y la hora, para
# que cada subida sea única: TestFlight rechaza repetir (versión, build).
#
# Tras subirlo, scripts/testflight-grupos.js espera a que se procese, rellena
# el «Qué probar» desde el CHANGELOG y lo asigna a los grupos internos y
# externos de su línea (scripts/testflight-grupos.json; con revisión beta):
# pública 2.x, o 1.x si se compila con EXPO_PUBLIC_RADIO_RELAY_URL. Necesita
# la clave de la API en ~/.appstoreconnect.
#
# Uso: APPLE_TEAM_ID=XXXXXXXXXX npm run ios:testflight [-- --sin-subida|--solo-internos]
#   --sin-subida     solo genera el .ipa (en ~/Desktop), sin subirlo.
#   --solo-internos  sube, pero solo lo da a los internos de la línea.

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SUBIR=1
GRUPOS=()
for arg in "$@"; do
  case "$arg" in
    --sin-subida) SUBIR=0 ;;
    --solo-internos) GRUPOS+=(--solo-internos) ;;
    *) echo "error: argumento desconocido: $arg" >&2; exit 1 ;;
  esac
done

if [ -z "${APPLE_TEAM_ID:-}" ]; then
  echo "error: define APPLE_TEAM_ID (Team ID de la cuenta de pago de Apple Developer)" >&2
  exit 1
fi

VERSION="$(node -e "process.stdout.write(require('$ROOT/scripts/version-linea').versionDelBuild(require('$ROOT/app.json').expo.version, process.env.EXPO_PUBLIC_RADIO_RELAY_URL))")"
BUILD="$(date +%y%m%d%H%M)"
ARCHIVE="$ROOT/ios/build/PitWallLap.xcarchive"
EXPORT_DIR="$ROOT/ios/build/export"
OPCIONES="$ROOT/ios/build/ExportOptions.plist"

# Radio por internet: solo si se compila con la dirección del relé (si no, el
# build no la lleva y no enseña ese modo). Ej.: EXPO_PUBLIC_RADIO_RELAY_URL=wss://…
if [ -n "${EXPO_PUBLIC_RADIO_RELAY_URL:-}" ]; then
  echo "==> Radio por internet: SÍ ($EXPO_PUBLIC_RADIO_RELAY_URL) — línea 1.x ($VERSION)"
  LINEA=internet
else
  echo "==> Radio por internet: no — línea pública ($VERSION)"
  LINEA=publica
fi

echo "==> Changelog embebido"
node "$ROOT/scripts/sync-changelog.js"

echo "==> Prebuild (app.json → ios/: versión $VERSION y plugins)"
# --clean: ios/ se genera desde cero. @bacons/apple-targets falla al
# ACTUALIZAR la extensión de widget si ya existe («Cannot read properties of
# undefined (reading 'removeFromProject')»); creándola de nuevo va bien.
# ios/ es generado: no hay nada a mano que perder.
(cd "$ROOT" && CI=1 npx expo prebuild --platform ios --no-install --clean)

# El Info.plist que genera prebuild trae CFBundleVersion fijo a «1» (no usa
# $(CURRENT_PROJECT_VERSION)), así que pasarlo a xcodebuild no basta: el primer
# build se subió como 1.11.0 (1) y el siguiente lo rechazaría por repetido.
/usr/libexec/PlistBuddy -c "Set :CFBundleVersion $BUILD" "$ROOT/ios/PitWallLap/Info.plist"

echo "==> pod install"
(cd "$ROOT/ios" && pod install)

# Solo borramos lo nuestro: en ios/build vive también el codegen de RN, que
# genera pod install y no xcodebuild.
rm -rf "$ARCHIVE" "$EXPORT_DIR"

# La versión que enseña la app sale del `app.config` que expo-constants embebe al
# compilar, y Xcode NO lo regenera si ya existe (la app decía 1.8.0 siendo la
# 1.10.1). Se borran las copias viejas para que se genere con la versión de ahora.
find "$ROOT/ios/build" ~/Library/Developer/Xcode/DerivedData/PitWallLap-* \
  -name app.config -path '*EXConstants.bundle*' -delete 2>/dev/null || true

echo "==> Archive (versión $VERSION, build $BUILD)"
xcodebuild archive \
  -workspace "$ROOT/ios/PitWallLap.xcworkspace" \
  -scheme PitWallLap \
  -configuration Release \
  -destination 'generic/platform=iOS' \
  -archivePath "$ARCHIVE" \
  -allowProvisioningUpdates \
  DEVELOPMENT_TEAM="$APPLE_TEAM_ID" \
  CURRENT_PROJECT_VERSION="$BUILD" \
  ENABLE_USER_SCRIPT_SANDBOXING=NO

DESTINO=export
[ "$SUBIR" = 1 ] && DESTINO=upload
cat > "$OPCIONES" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>$DESTINO</string>
  <key>teamID</key><string>$APPLE_TEAM_ID</string>
  <key>signingStyle</key><string>automatic</string>
  <key>uploadSymbols</key><true/>
</dict>
</plist>
EOF

echo "==> Export ($DESTINO)"
xcodebuild -exportArchive \
  -archivePath "$ARCHIVE" \
  -exportPath "$EXPORT_DIR" \
  -exportOptionsPlist "$OPCIONES" \
  -allowProvisioningUpdates

echo
if [ "$SUBIR" = 1 ]; then
  echo "==> Subido a App Store Connect: $VERSION ($BUILD)"
  echo
  node "$ROOT/scripts/testflight-grupos.js" "$BUILD" "--linea=$LINEA" ${GRUPOS[@]+"${GRUPOS[@]}"}
else
  IPA="$(ls "$EXPORT_DIR"/*.ipa)"
  OUT="$HOME/Desktop/pitwall-lap-$VERSION-$BUILD.ipa"
  cp "$IPA" "$OUT"
  echo "==> IPA: $OUT"
fi

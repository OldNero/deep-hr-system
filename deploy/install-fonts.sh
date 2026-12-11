#!/usr/bin/env bash
# Document fonts for the printed forms.
#
# PDFs are converted by LibreOffice on this Linux host, while the owner edits
# the same documents in Microsoft Word on Windows. Calibri (Word's default) is
# not on Linux, so LibreOffice used to fall back to DejaVu Sans and the printed
# sheets looked nothing like the owner's copy. Carlito is the metric-compatible
# Calibri replacement; Noto Sans Arabic replaces DejaVu for the Arabic cells.
#
# Idempotent: safe to run on every deploy.
set -euo pipefail

need_packages=()
dpkg -s fonts-crosextra-carlito >/dev/null 2>&1 || need_packages+=(fonts-crosextra-carlito)
dpkg -s fonts-noto-core >/dev/null 2>&1 || need_packages+=(fonts-noto-core)

if [ "${#need_packages[@]}" -gt 0 ]; then
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "${need_packages[@]}"
fi

# Word selects Calibri for Latin and lets Arabic fall through to its own
# fallback; fontconfig maps the same request to the metric clone and a real
# Arabic face so LibreOffice draws the same form.
cat > /etc/fonts/conf.d/99-shared-documents.conf <<'XML'
<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">
<fontconfig>
  <alias binding="same">
    <family>Calibri</family>
    <accept><family>Carlito</family></accept>
  </alias>
  <match target="pattern">
    <test name="family"><string>Calibri</string></test>
    <test name="lang" compare="contains"><string>ar</string></test>
    <edit name="family" mode="assign" binding="strong"><string>Noto Sans Arabic</string></edit>
  </match>
</fontconfig>
XML

fc-cache -f >/dev/null

#!/bin/sh
# Builds _preview.html: the popup with a fake chrome.* API and sample data, so it can be screenshotted without a browser extension.
# Usage:  sh tools/preview.sh
#   then open  _preview.html?theme=dark&pick=kd_page_view   (also: &cookies=1  &storage=1  &settings=1  &side=1)
cd "$(dirname "$0")/.." || exit 1
sed 's#<script src="popup.js">#<script src="tools/stub.js"></script><script src="popup.js">#' popup.html > _preview.html
echo "wrote _preview.html"

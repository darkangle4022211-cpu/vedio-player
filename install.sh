#!/bin/bash
set -e

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEB_FILE="$DIR/aeroplayer_1.0.0_amd64.deb"

echo "=========================================================="
echo "          AeroPlayer Desktop Installer (.deb)"
echo "=========================================================="

if [ ! -f "$DEB_FILE" ]; then
    echo "❌ Error: $DEB_FILE was not found in $DIR"
    exit 1
fi

echo "📦 Clearing previous Ubuntu crash reports for AeroPlayer..."
sudo rm -f /var/crash/_opt_aeroplayer* 2>/dev/null || rm -f /var/crash/_opt_aeroplayer* 2>/dev/null || true

echo "📦 Installing AeroPlayer package..."
if command -v apt-get >/dev/null 2>&1; then
    sudo apt-get install -y --reinstall "$DEB_FILE" 2>/dev/null || sudo dpkg -i "$DEB_FILE" || sudo apt-get install -f -y
else
    sudo dpkg -i "$DEB_FILE"
fi

echo "🧹 Clearing lingering Apport notifications..."
sudo rm -f /var/crash/_opt_aeroplayer* 2>/dev/null || true

# Update desktop and icon databases
if [ -x /usr/bin/update-desktop-database ]; then
    sudo update-desktop-database -q /usr/share/applications || true
fi

if [ -x /usr/bin/gtk-update-icon-cache ]; then
    sudo gtk-update-icon-cache -q -t -f /usr/share/icons/hicolor || true
fi

echo ""
echo "=========================================================="
echo "✅ Installation completed successfully!"
echo "✨ You can launch AeroPlayer from your Applications menu"
echo "   or run 'aeroplayer' in your terminal."
echo "=========================================================="

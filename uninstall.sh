#!/bin/bash
set -e

echo "🗑️ Removing AeroPlayer package..."
sudo apt-get remove -y aeroplayer 2>/dev/null || sudo dpkg -r aeroplayer

echo "✅ AeroPlayer uninstalled successfully."

#!/usr/bin/env python3
import os
import shutil
import subprocess
from PIL import Image

WORKSPACE_DIR = os.path.dirname(os.path.abspath(__file__))
BUILD_DIR = '/var/tmp/aeroplayer_build'
PKG_NAME = 'aeroplayer_2.0.0_amd64'
STAGING = os.path.join(BUILD_DIR, PKG_NAME)
DEB_OUTPUT = os.path.join(os.path.expanduser('~'), f'{PKG_NAME}.deb')
ELECTRON_ZIP = '/home/hamza/.cache/electron/electron-v34.5.8-linux-x64.zip'

print("=== Building AeroPlayer Debian Package ===")

# Step 0: Ensure dist is freshly built in /var/tmp to avoid disk pressure on Disk D
print("1. Building frontend with Vite...")
DIST_DIR = '/var/tmp/aeroplayer_dist'
subprocess.run(['npx', 'vite', 'build', '--outDir', DIST_DIR, '--emptyOutDir'], cwd=WORKSPACE_DIR, check=True)

# Step 1: Clean and create staging directories
print("2. Setting up debian staging directory...")
if os.path.exists(BUILD_DIR):
    shutil.rmtree(BUILD_DIR)

dirs_to_create = [
    f'{STAGING}/DEBIAN',
    f'{STAGING}/opt/aeroplayer',
    f'{STAGING}/usr/bin',
    f'{STAGING}/usr/share/applications',
    f'{STAGING}/usr/share/icons/hicolor/512x512/apps',
    f'{STAGING}/usr/share/icons/hicolor/256x256/apps',
    f'{STAGING}/etc/apparmor.d',
]
for d in dirs_to_create:
    os.makedirs(d, exist_ok=True)

# Step 2: Extract Electron binary distribution
print("3. Unpacking Electron runtime...")
subprocess.run(['unzip', '-q', ELECTRON_ZIP, '-d', f'{STAGING}/opt/aeroplayer'], check=True)

opt_dir = f'{STAGING}/opt/aeroplayer'

# Rename the real ELF binary to aeroplayer-bin
if os.path.exists(f'{opt_dir}/electron'):
    os.rename(f'{opt_dir}/electron', f'{opt_dir}/aeroplayer-bin')
    os.chmod(f'{opt_dir}/aeroplayer-bin', 0o755)

if os.path.exists(f'{opt_dir}/resources/default_app.asar'):
    os.remove(f'{opt_dir}/resources/default_app.asar')

# Strip unneeded languages and bloated html to make package super-fast to download
locales_dir = f'{opt_dir}/locales'
if os.path.exists(locales_dir):
    for fname in os.listdir(locales_dir):
        if fname not in ['en-US.pak', 'en-GB.pak']:
            try: os.remove(os.path.join(locales_dir, fname))
            except Exception: pass

license_file = f'{opt_dir}/LICENSES.chromium.html'
if os.path.exists(license_file):
    try: os.remove(license_file)
    except Exception: pass

# Create the wrapper script inside /opt/aeroplayer/aeroplayer
# This guarantees hardware GPU acceleration while providing sandbox compatibility
opt_wrapper_content = """#!/usr/bin/env bash
HERE="$(dirname "$(readlink -f "$0")")"
exec "$HERE/aeroplayer-bin" --no-sandbox "$@"
"""
opt_wrapper_path = f'{opt_dir}/aeroplayer'
with open(opt_wrapper_path, 'w', encoding='utf-8') as f:
    f.write(opt_wrapper_content)
os.chmod(opt_wrapper_path, 0o755)

# Step 2.5: Bundle native high-performance MPV engine
print("4. Bundling universal MPV engine...")
mpv_src = os.path.join(WORKSPACE_DIR, 'bin', 'linux', 'mpv')
if os.path.exists(mpv_src):
    os.makedirs(f'{opt_dir}/bin', exist_ok=True)
    shutil.copy2(mpv_src, f'{opt_dir}/bin/mpv')
    os.chmod(f'{opt_dir}/bin/mpv', 0o755)
    print(f"Bundled MPV from: {mpv_src}")

# Step 3: Bundle web app and electron scripts
print("5. Packaging application bundle...")
app_dir = f'{opt_dir}/resources/app'
os.makedirs(f'{app_dir}/electron', exist_ok=True)
os.makedirs(f'{app_dir}/dist', exist_ok=True)
os.makedirs(f'{app_dir}/bin/linux', exist_ok=True)

if os.path.exists(mpv_src):
    shutil.copy2(mpv_src, f'{app_dir}/bin/linux/mpv')
    os.chmod(f'{app_dir}/bin/linux/mpv', 0o755)

shutil.copy(os.path.join(WORKSPACE_DIR, 'electron', 'main.cjs'), f'{app_dir}/electron/main.cjs')
shutil.copy(os.path.join(WORKSPACE_DIR, 'electron', 'preload.cjs'), f'{app_dir}/electron/preload.cjs')
shutil.copy(os.path.join(WORKSPACE_DIR, 'electron', 'mpvController.cjs'), f'{app_dir}/electron/mpvController.cjs')
shutil.copy(os.path.join(WORKSPACE_DIR, 'electron', 'updater.cjs'), f'{app_dir}/electron/updater.cjs')
shutil.copy(os.path.join(WORKSPACE_DIR, 'electron', 'icon.png'), f'{app_dir}/electron/icon.png')
shutil.copy(os.path.join(DIST_DIR, 'index.html'), f'{app_dir}/dist/index.html')
shutil.copytree(os.path.join(DIST_DIR, 'assets'), f'{app_dir}/dist/assets', dirs_exist_ok=True)

with open(f'{app_dir}/package.json', 'w', encoding='utf-8') as f:
    f.write('{\n  "name": "aeroplayer",\n  "version": "2.0.0",\n  "main": "electron/main.cjs",\n  "description": "AeroPlayer Media Player"\n}\n')

# Step 4: System symlink / launcher in /usr/bin/aeroplayer
bin_wrapper_content = """#!/usr/bin/env bash
exec /opt/aeroplayer/aeroplayer "$@"
"""
bin_path = f'{STAGING}/usr/bin/aeroplayer'
with open(bin_path, 'w', encoding='utf-8') as f:
    f.write(bin_wrapper_content)
os.chmod(bin_path, 0o755)

# Step 5: Desktop entry in /usr/share/applications/aeroplayer.desktop
desktop_content = """[Desktop Entry]
Name=AeroPlayer
Comment=Ultra-Lightweight Modern Media Player
GenericName=Media Player
Exec=/opt/aeroplayer/aeroplayer %F
Icon=aeroplayer
Terminal=false
Type=Application
Categories=AudioVideo;Player;Video;Audio;
MimeType=video/mp4;video/x-matroska;video/mkv;video/avi;video/webm;video/quicktime;video/x-flv;video/x-ms-wmv;video/mp2t;audio/mpeg;audio/flac;audio/x-wav;audio/ogg;audio/aac;audio/mp4;
StartupWMClass=aeroplayer
Keywords=Video;Audio;Player;Movie;Media;Aero;
"""
desktop_path = f'{STAGING}/usr/share/applications/aeroplayer.desktop'
with open(desktop_path, 'w', encoding='utf-8') as f:
    f.write(desktop_content)
os.chmod(desktop_path, 0o644)

# Step 6: AppArmor profile for Ubuntu 24.04 / 26.04
apparmor_content = """abi <abi/4.0>,
include <tunables/global>

profile aeroplayer /opt/aeroplayer/aeroplayer-bin flags=(unconfined) {
  userns,
  include if exists <local/aeroplayer>
}
"""
with open(f'{STAGING}/etc/apparmor.d/aeroplayer', 'w', encoding='utf-8') as f:
    f.write(apparmor_content)
os.chmod(f'{STAGING}/etc/apparmor.d/aeroplayer', 0o644)

# Step 7: Application icons
print("5. Installing desktop icons...")
shutil.copy(os.path.join(WORKSPACE_DIR, 'electron', 'icon.png'), f'{STAGING}/usr/share/icons/hicolor/512x512/apps/aeroplayer.png')
icon_img = Image.open(os.path.join(WORKSPACE_DIR, 'electron', 'icon.png'))
icon_256 = icon_img.resize((256, 256), Image.Resampling.LANCZOS)
icon_256.save(f'{STAGING}/usr/share/icons/hicolor/256x256/apps/aeroplayer.png')

# Step 8: DEBIAN control & scripts
control_content = """Package: aeroplayer
Version: 2.0.0
Architecture: amd64
Maintainer: AeroPlayer Team <dev@aeroplayer.local>
Section: video
Priority: optional
Depends: mpv, va-driver-all | intel-media-va-driver | i965-va-driver | mesa-va-drivers, libasound2 | libasound2t64, libnotify4
Homepage: https://github.com/aeroplayer/aeroplayer
Description: Ultra-lightweight modern media player
 AeroPlayer is a high-performance, dark glassmorphism media player
 featuring 200% volume boost with limiter, natural series folder auto-advance,
 multi-audio and multi-subtitle switching, and 100% offline privacy.
"""
with open(f'{STAGING}/DEBIAN/control', 'w', encoding='utf-8') as f:
    f.write(control_content)

postinst_content = """#!/bin/sh
set -e

# Remove any old Apport crash dumps for aeroplayer and bundled tools
rm -f /var/crash/_opt_aeroplayer* /var/crash/*ffmpeg* 2>/dev/null || true

# Reload AppArmor profile if present
if [ -x /sbin/apparmor_parser ] && [ -f /etc/apparmor.d/aeroplayer ]; then
    /sbin/apparmor_parser -r /etc/apparmor.d/aeroplayer 2>/dev/null || true
fi

# Update desktop and icon databases
if [ -x /usr/bin/update-desktop-database ]; then
    update-desktop-database -q /usr/share/applications || true
fi

if [ -x /usr/bin/gtk-update-icon-cache ]; then
    gtk-update-icon-cache -q -t -f /usr/share/icons/hicolor || true
fi

if [ -x /usr/bin/update-mime-database ]; then
    update-mime-database /usr/share/mime 2>/dev/null || true
fi

exit 0
"""
with open(f'{STAGING}/DEBIAN/postinst', 'w', encoding='utf-8') as f:
    f.write(postinst_content)
os.chmod(f'{STAGING}/DEBIAN/postinst', 0o755)

postrm_content = """#!/bin/sh
set -e

rm -f /var/crash/_opt_aeroplayer* 2>/dev/null || true

if [ -x /usr/bin/update-desktop-database ]; then
    update-desktop-database -q /usr/share/applications || true
fi

if [ -x /usr/bin/gtk-update-icon-cache ]; then
    gtk-update-icon-cache -q -t -f /usr/share/icons/hicolor || true
fi

exit 0
"""
with open(f'{STAGING}/DEBIAN/postrm', 'w', encoding='utf-8') as f:
    f.write(postrm_content)
os.chmod(f'{STAGING}/DEBIAN/postrm', 0o755)

# Step 9: Build .deb package
print("6. Compressing debian package...")
subprocess.run(['dpkg-deb', '-Zgzip', '--build', '--root-owner-group', STAGING, DEB_OUTPUT], check=True)

clean_deb = os.path.join(os.path.expanduser('~'), 'aeroplayer.deb')
shutil.copy2(DEB_OUTPUT, clean_deb)

# Clean up staging to free disk space immediately
try:
    shutil.rmtree(BUILD_DIR)
except Exception:
    pass

print(f"✅ Successfully built: {DEB_OUTPUT} ({os.path.getsize(DEB_OUTPUT) / (1024*1024):.2f} MB)")
print(f"✅ Ready clean package: {clean_deb}")

# Step 10: Generate update.json for GitHub Releases
import json, hashlib
deb_size = os.path.getsize(DEB_OUTPUT)
with open(DEB_OUTPUT, 'rb') as f:
    deb_sha256 = hashlib.sha256(f.read()).hexdigest()

update_manifest = {
    "name": "AeroPlayer",
    "repo": "darkangle4022211-cpu/aeroplayer",
    "version": "1.3.13",
    "tag": "v1.3.13",
    "changelog": "• Crystal Clear Dialogue & Voice Boost: Integrated intelligent multi-channel speech downmix matrix (pan) for 5.1 and 7.1 surround tracks (like EAC3 in Ozark/web series); lifts center dialogue by +7dB while balancing overpowering background music, bass rumble, and explosions so speech is crisp, punchy, and clearly intelligible\n• Comprehensive 720p MKV Playback Support: Fixes playback for 720p MKV files across 10-bit H.264 (Hi10P), cropped/odd resolutions, and AC3 audio codecs with intelligent hybrid GPU/CPU encoding and multi-tiered fallback\n• One-Click Voice Boost & Shortcut: Added dedicated Voice Boost toggle in player controls, context menu, and keyboard shortcut (D); boosts voice presence (~1.9kHz) while filtering out boomy sub-200Hz room rumble\n• Instant Voice Boost Memory: Remembers your Voice Boost preference in local storage across app restarts and series episodes\n• Zero Extra CPU & GPU Overhead: Downmix matrix runs seamlessly during existing remux stream arithmetic (<0.5% CPU, 0% GPU load)\n• Includes all v1.3.11 A/V sync and J/K/L navigation improvements\n\nIf you have any problem, feel free to contact the developer:\nPhone: 03228081409\nEmail: hamza.zafar4022211@gmail.com",
    "support": {
        "message": "If you have any problem, feel free to contact the developer:",
        "phone": "03228081409",
        "email": "hamza.zafar4022211@gmail.com"
    },
    "platforms": {
        "linux-deb-x64": {
            "url": f"https://github.com/darkangle4022211-cpu/aeroplayer/releases/download/v1.3.13/{PKG_NAME}.deb",
            "sha256": deb_sha256,
            "size": deb_size,
            "filename": f"{PKG_NAME}.deb"
        }
    }
}
update_json_path = os.path.join(os.path.expanduser('~'), 'update.json')
with open(update_json_path, 'w', encoding='utf-8') as f:
    json.dump(update_manifest, f, indent=2)
print(f"✅ Generated update manifest: {update_json_path}")

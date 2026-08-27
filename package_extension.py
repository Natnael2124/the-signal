#!/usr/bin/env python3
"""
The Signal - Extension Packaging Script
Creates a clean release ZIP for GitHub Releases containing only production extension files.
"""

import json
import zipfile
import shutil
from pathlib import Path

ROOT = Path(__file__).parent
EXT_DIR = ROOT / "extension"
DIST_DIR = ROOT / "dist"

# Files to include in the release ZIP
INCLUDE_FILES = [
    "manifest.json",
    "background.js",
    "content.js",
    "styles.css",
    "icons/icon48.png",
    "icons/icon128.png",
]

def main():
    # Read version from manifest
    manifest_path = EXT_DIR / "manifest.json"
    with open(manifest_path) as f:
        manifest = json.load(f)
    version = manifest["version"]
    
    zip_name = f"TheSignal-v{version}.zip"
    zip_path = DIST_DIR / zip_name
    
    # Clean and create dist directory
    if DIST_DIR.exists():
        shutil.rmtree(DIST_DIR)
    DIST_DIR.mkdir(parents=True)
    
    # Create ZIP
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for rel_path in INCLUDE_FILES:
            src = EXT_DIR / rel_path
            if not src.exists():
                raise FileNotFoundError(f"Required file not found: {src}")
            # Store as extension/manifest.json etc.
            arcname = f"extension/{rel_path}"
            zf.write(src, arcname)
            print(f"  Added: {arcname}")
    
    print(f"\nCreated {zip_path}")
    print(f"   Size: {zip_path.stat().st_size:,} bytes")
    print(f"   Version: {version}")
    
    # Verify contents
    print("\nZIP contents:")
    with zipfile.ZipFile(zip_path, "r") as zf:
        for info in zf.infolist():
            print(f"  {info.filename} ({info.file_size:,} bytes)")

if __name__ == "__main__":
    main()

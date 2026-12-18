"""
TrustLend Encrypted IPFS Uploader (Pinata / Local Kubo Node)
Never fabricates a CID. Encrypts file bytes with AES-256-GCM before upload.
"""

import os
from typing import Any
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
import requests


def encrypt_aes_gcm(plaintext: bytes, key_hex: str) -> tuple[bytes, str]:
    key = bytes.fromhex(key_hex)
    if len(key) != 32:
        raise ValueError("DOCUMENT_ENCRYPTION_KEY must be a 64-character hex string (32 bytes).")
    iv = os.urandom(12)
    ciphertext = AESGCM(key).encrypt(iv, plaintext, None)
    return ciphertext, iv.hex()


def pin_encrypted_bytes(ciphertext: bytes, filename: str) -> dict[str, Any]:
    pinata_jwt = os.getenv("PINATA_JWT", "").strip()
    ipfs_api = os.getenv("IPFS_API_URL", "").strip()

    if pinata_jwt:
        resp = requests.post(
            "https://api.pinata.cloud/pinning/pinFileToIPFS",
            headers={"Authorization": f"Bearer {pinata_jwt}"},
            files={"file": (f"{filename}.enc", ciphertext, "application/octet-stream")},
            timeout=20,
        )
        resp.raise_for_status()
        cid = resp.json().get("IpfsHash")
        return {"provider": "pinata", "pin_status": "pinned_pinata" if cid else "failed", "cid": cid}

    if ipfs_api:
        resp = requests.post(
            f"{ipfs_api.rstrip('/')}/api/v0/add?pin=true&cid-version=1",
            files={"file": (f"{filename}.enc", ciphertext, "application/octet-stream")},
            timeout=20,
        )
        resp.raise_for_status()
        cid = resp.json().get("Hash")
        return {"provider": "local_ipfs_node", "pin_status": "pinned_node" if cid else "failed", "cid": cid}

    return {
        "provider": "none_configured",
        "pin_status": "awaiting_ipfs_config",
        "cid": None,
        "error": "Neither PINATA_JWT nor IPFS_API_URL is configured; no CID fabricated.",
    }

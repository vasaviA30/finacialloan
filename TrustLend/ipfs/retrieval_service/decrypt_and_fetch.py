"""
TrustLend Encrypted IPFS Retrieval & Decryption Helper
Fetches an encrypted ciphertext blob by CID from a configured gateway and
decrypts it using the 256-bit AES-GCM key and stored 12-byte IV.
"""

import os
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
import requests


def fetch_and_decrypt(cid: str, iv_hex: str, key_hex: str) -> bytes:
    gateway = os.getenv("IPFS_GATEWAY_URL", "https://gateway.pinata.cloud/ipfs").rstrip("/")
    resp = requests.get(f"{gateway}/{cid}", timeout=20)
    resp.raise_for_status()
    key = bytes.fromhex(key_hex)
    iv = bytes.fromhex(iv_hex)
    return AESGCM(key).decrypt(iv, resp.content, None)

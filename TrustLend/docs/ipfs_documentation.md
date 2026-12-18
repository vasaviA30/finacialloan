# Encrypted Vault & IPFS Documentation

## Upload Pipeline
1. **Type & Size Check:** Multer accepts `PDF`, `JPG`, `JPEG`, `PNG` up to 10 MB.
2. **Magic-Byte Validation:** Raw file header bytes are inspected so spoofed extensions/MIME types are rejected.
3. **Hashing & Encryption:** Computes plaintext SHA-256, then encrypts with **AES-256-GCM** using a unique 96-bit IV and authentication tag.
4. **Honest IPFS Pinning:**
   - If `PINATA_JWT` is configured, ciphertext is uploaded via Pinata `pinFileToIPFS`.
   - Else if `IPFS_API_URL` is configured, ciphertext is added via `/api/v0/add?pin=true&cid-version=1`.
   - Otherwise, status is stored honestly as `awaiting_ipfs_config` with `ipfsCid: null`. **CIDs are never fabricated.**
5. **Access Control:** Sensitive `Identity Documents` are restricted to `owner_admin_auditor` and never returned to lenders. Every preview/download streams decrypted bytes after Bearer authorization and logs a row in `file_access_logs`.

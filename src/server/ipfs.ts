/**
 * Honest IPFS Upload & Pinning Service
 * ------------------------------------
 * Never fabricates a CID. Uploads ONLY encrypted ciphertext buffers to Pinata
 * (when PINATA_JWT is set) or a configured IPFS HTTP API node (IPFS_API_URL).
 * When neither is configured, returns `awaiting_ipfs_config` with `cid: null`.
 */

export interface IpfsPinResult {
  provider: 'pinata' | 'local_ipfs_node' | 'none_configured';
  pinStatus: 'pinned_pinata' | 'pinned_node' | 'awaiting_ipfs_config' | 'failed';
  cid: string | null;
  errorMessage: string | null;
}

export function getIpfsConfigurationStatus() {
  if (process.env['PINATA_JWT']?.trim()) {
    return { configured: true, provider: 'pinata', label: 'Pinata Cloud IPFS (Configured)' };
  }
  if (process.env['IPFS_API_URL']?.trim()) {
    return { configured: true, provider: 'local_ipfs_node', label: 'IPFS HTTP API Node (Configured)' };
  }
  return {
    configured: false,
    provider: 'none_configured',
    label: 'IPFS Not Configured (Encrypted Vault Fallback — No Fabricated CIDs)',
  };
}

export async function pinEncryptedBufferToIpfs(
  ciphertext: Buffer,
  encryptedFilename: string,
): Promise<IpfsPinResult> {
  const pinataJwt = process.env['PINATA_JWT']?.trim();
  const ipfsApiUrl = process.env['IPFS_API_URL']?.trim();

  if (pinataJwt) {
    try {
      const form = new FormData();
      const blob = new Blob([new Uint8Array(ciphertext)], { type: 'application/octet-stream' });
      form.append('file', blob, `${encryptedFilename}.enc`);
      form.append(
        'pinataMetadata',
        JSON.stringify({
          name: `trustlend-enc-${encryptedFilename}`,
          keyvalues: { platform: 'TrustLend', encrypted: 'AES-256-GCM' },
        }),
      );

      const response = await fetch('https://api.pinata.cloud/pinning/pinFileToIPFS', {
        method: 'POST',
        headers: { Authorization: `Bearer ${pinataJwt}` },
        body: form,
        signal: AbortSignal.timeout(15000),
      });

      if (!response.ok) {
        const errText = await response.text().catch(() => response.statusText);
        return {
          provider: 'pinata',
          pinStatus: 'failed',
          cid: null,
          errorMessage: `Pinata returned HTTP ${response.status}: ${errText.slice(0, 180)}`,
        };
      }

      const data = (await response.json()) as { IpfsHash?: string };
      if (!data.IpfsHash) {
        return {
          provider: 'pinata',
          pinStatus: 'failed',
          cid: null,
          errorMessage: 'Pinata response did not include an IpfsHash CID.',
        };
      }

      return {
        provider: 'pinata',
        pinStatus: 'pinned_pinata',
        cid: data.IpfsHash,
        errorMessage: null,
      };
    } catch (err) {
      return {
        provider: 'pinata',
        pinStatus: 'failed',
        cid: null,
        errorMessage: err instanceof Error ? err.message : 'Unable to reach Pinata API.',
      };
    }
  }

  if (ipfsApiUrl) {
    try {
      const parsed = new URL(ipfsApiUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('IPFS_API_URL must use http or https protocol.');
      }
      const endpoint = `${parsed.origin}${parsed.pathname.replace(/\/$/, '')}/api/v0/add?pin=true&cid-version=1`;
      const form = new FormData();
      const blob = new Blob([new Uint8Array(ciphertext)], { type: 'application/octet-stream' });
      form.append('file', blob, `${encryptedFilename}.enc`);

      const response = await fetch(endpoint, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(15000),
      });

      if (!response.ok) {
        return {
          provider: 'local_ipfs_node',
          pinStatus: 'failed',
          cid: null,
          errorMessage: `IPFS node returned HTTP ${response.status}.`,
        };
      }

      const data = (await response.json()) as { Hash?: string };
      if (!data.Hash) {
        return {
          provider: 'local_ipfs_node',
          pinStatus: 'failed',
          cid: null,
          errorMessage: 'IPFS node response missing CID Hash.',
        };
      }

      return {
        provider: 'local_ipfs_node',
        pinStatus: 'pinned_node',
        cid: data.Hash,
        errorMessage: null,
      };
    } catch (err) {
      return {
        provider: 'local_ipfs_node',
        pinStatus: 'failed',
        cid: null,
        errorMessage: err instanceof Error ? err.message : 'Unable to connect to IPFS node.',
      };
    }
  }

  return {
    provider: 'none_configured',
    pinStatus: 'awaiting_ipfs_config',
    cid: null,
    errorMessage:
      'Neither PINATA_JWT nor IPFS_API_URL is configured. Encrypted file is safely stored in the local vault with no fabricated CID.',
  };
}

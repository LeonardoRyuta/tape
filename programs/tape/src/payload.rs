//! Decoder for the 328-byte card payload signed by the attestor.
//! Mirrors `packages/core/src/payload.ts`; the golden fixture test below keeps them in step.

use anchor_lang::prelude::*;

use crate::errors::TapeError;

pub const PAYLOAD_VERSION: u8 = 1;
pub const PAYLOAD_LEN: usize = 328;

const OFF_ATTESTOR: usize = 1;
const OFF_COMMITMENT: usize = 33;
const OFF_WINDOW_START: usize = 97;
const OFF_WINDOW_END: usize = 105;
const OFF_ISSUED_AT: usize = 113;
const OFF_WALLET_COUNT: usize = 121;
const OFF_PROFILE_ID: usize = 288;
const OFF_BOUND_SINCE: usize = 320;

/// The fields the program checks. The rest of the payload is stored verbatim.
#[derive(Debug, Clone, PartialEq)]
pub struct PayloadHeader {
    pub version: u8,
    pub attestor: Pubkey,
    pub commitment: [u8; 32],
    pub window_start: i64,
    pub window_end: i64,
    pub issued_at: i64,
    pub wallet_count: u8,
    pub profile_id: [u8; 32],
    pub bound_since: i64,
}

fn arr32(b: &[u8], off: usize) -> [u8; 32] {
    let mut out = [0u8; 32];
    out.copy_from_slice(&b[off..off + 32]);
    out
}

fn i64_at(b: &[u8], off: usize) -> i64 {
    i64::from_le_bytes(b[off..off + 8].try_into().unwrap())
}

impl PayloadHeader {
    pub fn decode(b: &[u8]) -> Result<Self> {
        require!(b.len() == PAYLOAD_LEN, TapeError::BadPayload);
        let h = PayloadHeader {
            version: b[0],
            attestor: Pubkey::new_from_array(arr32(b, OFF_ATTESTOR)),
            commitment: arr32(b, OFF_COMMITMENT),
            window_start: i64_at(b, OFF_WINDOW_START),
            window_end: i64_at(b, OFF_WINDOW_END),
            issued_at: i64_at(b, OFF_ISSUED_AT),
            wallet_count: b[OFF_WALLET_COUNT],
            profile_id: arr32(b, OFF_PROFILE_ID),
            bound_since: i64_at(b, OFF_BOUND_SINCE),
        };
        require!(h.version == PAYLOAD_VERSION, TapeError::BadPayload);
        require!(h.commitment != [0u8; 32], TapeError::BadPayload);
        require!(h.profile_id != [0u8; 32], TapeError::BadPayload);
        require!(h.wallet_count > 0, TapeError::BadPayload);
        require!(h.window_start < h.window_end, TapeError::BadWindow);
        Ok(h)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn golden() -> Vec<u8> {
        let hex = include_str!("../../../packages/core/test/fixtures/payload_v1.hex").trim();
        (0..hex.len()).step_by(2).map(|i| u8::from_str_radix(&hex[i..i + 2], 16).unwrap()).collect()
    }

    #[test]
    fn decodes_the_typescript_fixture() {
        let b = golden();
        assert_eq!(b.len(), PAYLOAD_LEN);
        let h = PayloadHeader::decode(&b).unwrap();
        assert_eq!(h.version, 1);
        assert_eq!(h.commitment, [0x11; 32]);
        assert_eq!(h.profile_id, [0x55; 32]);
        assert_eq!(h.window_start, 1_700_000_000);
        assert_eq!(h.window_end, 1_700_000_000 + 30 * 86_400);
        assert_eq!(h.issued_at, 1_700_000_000 + 30 * 86_400 + 5);
        assert_eq!(h.wallet_count, 2);
        assert_eq!(h.bound_since, 1_699_000_000);
    }

    #[test]
    fn rejects_bad_payloads() {
        let b = golden();
        assert!(PayloadHeader::decode(&b[..PAYLOAD_LEN - 1]).is_err());
        let mut v = b.clone();
        v[0] = 2;
        assert!(PayloadHeader::decode(&v).is_err());
        let mut z = b.clone();
        z[OFF_COMMITMENT..OFF_COMMITMENT + 32].fill(0);
        assert!(PayloadHeader::decode(&z).is_err());
        let mut w = b.clone();
        w[OFF_WINDOW_END..OFF_WINDOW_END + 8].copy_from_slice(&0i64.to_le_bytes());
        assert!(PayloadHeader::decode(&w).is_err());
        let mut c = b;
        c[OFF_WALLET_COUNT] = 0;
        assert!(PayloadHeader::decode(&c).is_err());
    }
}

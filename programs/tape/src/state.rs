use anchor_lang::prelude::*;

use crate::payload::PAYLOAD_LEN;

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    pub bump: u8,
}

/// How an attestor key was admitted.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, PartialEq, Eq, InitSpace)]
pub enum AttestationMode {
    /// Development key. Cards it signs are labelled dev everywhere.
    Dev,
    /// Admin registered the key with the hash of a TEE quote that binds it; anyone can verify the quote offchain.
    QuoteRegistered,
    /// Admitted by reading an attested-signer record written by a TEE verifier program.
    VerifierAttested,
}

#[account]
#[derive(InitSpace)]
pub struct Attestor {
    pub key: Pubkey,
    pub mode: AttestationMode,
    /// 5 = Intel TDX, 0 = none.
    pub tee_type: u8,
    /// RTMR3 (dstack measures the app's compose hash into it).
    pub measurement: [u8; 48],
    pub quote_hash: [u8; 32],
    pub verifier: Pubkey,
    /// 0 = never expires.
    pub expires_at: i64,
    pub active: bool,
    pub registered_at: i64,
    pub cards: u64,
    pub bindings: u64,
    pub bump: u8,
}

/// A trader. Identified only by an id derived inside the enclave; holds no addresses.
#[account]
#[derive(InitSpace)]
pub struct Profile {
    pub id: [u8; 32],
    /// Wallets bound so far. Wallets can be added, never removed, and every card must cover all of them.
    pub wallet_count: u8,
    pub created_at: i64,
    pub cards: u32,
    pub latest_card: Pubkey,
    pub bump: u8,
}

/// One wallet's binding to a profile, keyed by its enclave-only tag. Exists once per wallet,
/// so the same wallet cannot be bound to two profiles.
#[account]
#[derive(InitSpace)]
pub struct Binding {
    pub tag: [u8; 32],
    pub profile: [u8; 32],
    pub bound_at: i64,
    pub attestor: Pubkey,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Card {
    pub profile: [u8; 32],
    pub seq: u32,
    pub attestor: Pubkey,
    /// Attestor's mode when the card was published, copied so it can't change later.
    pub attestation_mode: AttestationMode,
    pub slot: u64,
    pub published_at: i64,
    pub bump: u8,
    pub payload: [u8; PAYLOAD_LEN],
}

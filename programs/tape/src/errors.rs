use anchor_lang::prelude::*;

#[error_code]
pub enum TapeError {
    #[msg("Only the config admin can do this")]
    NotAdmin,
    #[msg("Attestor is not active")]
    AttestorInactive,
    #[msg("Attestor registration has expired")]
    AttestationExpired,
    #[msg("Attestation record is invalid")]
    BadAttestation,
    #[msg("Payload is malformed")]
    BadPayload,
    #[msg("Payload window is invalid")]
    BadWindow,
    #[msg("Payload was not signed by this attestor")]
    WrongAttestor,
    #[msg("Payload is too old or from the future")]
    StalePayload,
    #[msg("Payload is for another profile")]
    WrongProfile,
    #[msg("Card must cover every wallet bound to the profile")]
    WalletCountMismatch,
    #[msg("Card sequence number is not the next one for this profile")]
    BadSequence,
    #[msg("Profile has too many wallets")]
    TooManyWallets,
}

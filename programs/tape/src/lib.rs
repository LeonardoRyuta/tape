//! Tape: attested trader scorecards that never reveal a wallet address.
//!
//! An attestor (a key that lives inside an Intel TDX enclave) reads a trader's swap history,
//! computes a scorecard and publishes it here. The program:
//!  - admits attestor keys (dev keys, keys bound to a TEE quote, or keys attested by a
//!    Solana Confidential Compute verifier record), and labels every card with that mode;
//!  - binds wallets to profiles by an enclave-only tag, once per wallet, so a wallet can
//!    belong to one trader only and can never be dropped from that trader's later cards;
//!  - stores each card as an immutable, sequenced account.
//! The trader's wallet never signs or pays for anything here, so nothing onchain links it.

pub mod attestation;
pub mod errors;
pub mod payload;
pub mod state;

use anchor_lang::prelude::*;

use crate::attestation::{read_attested_signer, PLATFORM_INTEL_TDX};
use crate::errors::TapeError;
use crate::payload::{PayloadHeader, PAYLOAD_LEN};
use crate::state::*;

declare_id!("mNhXDqQG1kTaWTRABJY3tVvP7WBg79yfxBxpa8ZtYuC");

pub const CONFIG_SEED: &[u8] = b"config";
pub const ATTESTOR_SEED: &[u8] = b"attestor";
pub const PROFILE_SEED: &[u8] = b"profile";
pub const BINDING_SEED: &[u8] = b"binding";
pub const CARD_SEED: &[u8] = b"card";

/// A payload must reach the chain within this many seconds of being signed.
pub const MAX_PAYLOAD_AGE: i64 = 600;
pub const MAX_WALLETS: u8 = 16;

/// Checks that do not need accounts, kept separate so they can be unit tested.
pub fn check_payload(h: &PayloadHeader, signer: &Pubkey, profile_id: &[u8; 32], profile_wallets: u8, now: i64) -> Result<()> {
    require_keys_eq!(h.attestor, *signer, TapeError::WrongAttestor);
    require!(h.profile_id == *profile_id, TapeError::WrongProfile);
    require!(h.wallet_count == profile_wallets, TapeError::WalletCountMismatch);
    require!(now.abs_diff(h.issued_at) <= MAX_PAYLOAD_AGE as u64, TapeError::StalePayload);
    require!(h.window_end <= h.issued_at + 60, TapeError::BadWindow);
    require!(h.bound_since <= h.issued_at, TapeError::BadPayload);
    Ok(())
}

fn require_live(a: &Attestor, now: i64) -> Result<()> {
    require!(a.active, TapeError::AttestorInactive);
    if a.expires_at != 0 {
        require!(now < a.expires_at, TapeError::AttestationExpired);
    }
    Ok(())
}

#[program]
pub mod tape {
    use super::*;

    /// One-time setup. The caller becomes admin (the deploy workflow calls it right after deploying).
    pub fn initialize(ctx: Context<Initialize>) -> Result<()> {
        let c = &mut ctx.accounts.config;
        c.admin = ctx.accounts.admin.key();
        c.bump = ctx.bumps.config;
        Ok(())
    }

    /// Admits a development key. Its cards say "dev" everywhere.
    pub fn register_attestor_dev(ctx: Context<RegisterAttestor>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let a = &mut ctx.accounts.attestor_account;
        set_attestor(a, ctx.accounts.attestor.key(), AttestationMode::Dev, 0, [0; 48], [0; 32], Pubkey::default(), 0, now, ctx.bumps.attestor_account);
        emit!(AttestorRegistered { attestor: a.key, mode: 0, measurement: [0; 48], expires_at: 0 });
        Ok(())
    }

    /// Admits an enclave key with the hash of the TEE quote that binds it. The quote itself is
    /// published by the attestor; anyone can check its hash, Intel's signature chain, the
    /// measurement and that report_data carries this key.
    pub fn register_attestor_quote(
        ctx: Context<RegisterAttestor>,
        tee_type: u8,
        measurement: [u8; 48],
        quote_hash: [u8; 32],
        expires_at: i64,
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require!(expires_at == 0 || expires_at > now, TapeError::AttestationExpired);
        let a = &mut ctx.accounts.attestor_account;
        set_attestor(a, ctx.accounts.attestor.key(), AttestationMode::QuoteRegistered, tee_type, measurement, quote_hash, Pubkey::default(), expires_at, now, ctx.bumps.attestor_account);
        emit!(AttestorRegistered { attestor: a.key, mode: 1, measurement, expires_at });
        Ok(())
    }

    /// Admits the key named in an attested-signer record written by a TEE verifier program
    /// (Solana Confidential Compute), with the verifier and measurement pinned by the admin.
    pub fn register_attestor_attested(ctx: Context<RegisterAttestorAttested>, verifier: Pubkey, measurement: [u8; 48]) -> Result<()> {
        let clock = Clock::get()?;
        let rec = read_attested_signer(&ctx.accounts.attested_signer.to_account_info(), &verifier, PLATFORM_INTEL_TDX, &measurement, &clock)?;
        require_keys_eq!(rec.signer, ctx.accounts.attestor.key(), TapeError::BadAttestation);
        let a = &mut ctx.accounts.attestor_account;
        set_attestor(a, rec.signer, AttestationMode::VerifierAttested, rec.platform, rec.measurement, [0; 32], verifier, rec.expires_unix, clock.unix_timestamp, ctx.bumps.attestor_account);
        emit!(AttestorRegistered { attestor: a.key, mode: 2, measurement, expires_at: rec.expires_unix });
        Ok(())
    }

    pub fn set_attestor_active(ctx: Context<AdminAttestor>, active: bool) -> Result<()> {
        ctx.accounts.attestor_account.active = active;
        Ok(())
    }

    /// Binds one wallet (by its enclave-only tag) to a profile. Fails if the wallet is already
    /// bound anywhere, because the binding account already exists.
    pub fn bind(ctx: Context<Bind>, tag: [u8; 32], profile_id: [u8; 32]) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require_live(&ctx.accounts.attestor_account, now)?;
        let p = &mut ctx.accounts.profile;
        if p.created_at == 0 {
            p.id = profile_id;
            p.created_at = now;
            p.bump = ctx.bumps.profile;
        }
        require!(p.wallet_count < MAX_WALLETS, TapeError::TooManyWallets);
        p.wallet_count += 1;
        let b = &mut ctx.accounts.binding;
        b.tag = tag;
        b.profile = profile_id;
        b.bound_at = now;
        b.attestor = ctx.accounts.attestor.key();
        b.bump = ctx.bumps.binding;
        ctx.accounts.attestor_account.bindings += 1;
        emit!(WalletBound { profile: profile_id, tag, wallet_count: p.wallet_count });
        Ok(())
    }

    /// Publishes the profile's next card.
    pub fn publish(ctx: Context<Publish>, profile_id: [u8; 32], seq: u32, payload: Vec<u8>) -> Result<()> {
        let clock = Clock::get()?;
        require_live(&ctx.accounts.attestor_account, clock.unix_timestamp)?;
        let h = PayloadHeader::decode(&payload)?;
        let p = &mut ctx.accounts.profile;
        require!(seq == p.cards, TapeError::BadSequence);
        check_payload(&h, &ctx.accounts.attestor.key(), &profile_id, p.wallet_count, clock.unix_timestamp)?;

        let card_key = ctx.accounts.card.key();
        let c = &mut ctx.accounts.card;
        c.profile = profile_id;
        c.seq = seq;
        c.attestor = ctx.accounts.attestor.key();
        c.attestation_mode = ctx.accounts.attestor_account.mode;
        c.slot = clock.slot;
        c.published_at = clock.unix_timestamp;
        c.bump = ctx.bumps.card;
        let mut buf = [0u8; PAYLOAD_LEN];
        buf.copy_from_slice(&payload);
        c.payload = buf;

        p.cards += 1;
        p.latest_card = card_key;
        ctx.accounts.attestor_account.cards += 1;
        emit!(CardPublished { card: card_key, profile: profile_id, seq, commitment: h.commitment });
        Ok(())
    }
}

#[allow(clippy::too_many_arguments)]
fn set_attestor(
    a: &mut Attestor,
    key: Pubkey,
    mode: AttestationMode,
    tee_type: u8,
    measurement: [u8; 48],
    quote_hash: [u8; 32],
    verifier: Pubkey,
    expires_at: i64,
    now: i64,
    bump: u8,
) {
    a.key = key;
    a.mode = mode;
    a.tee_type = tee_type;
    a.measurement = measurement;
    a.quote_hash = quote_hash;
    a.verifier = verifier;
    a.expires_at = expires_at;
    a.active = true;
    a.registered_at = now;
    a.bump = bump;
}

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = 8 + Config::INIT_SPACE, seeds = [CONFIG_SEED], bump)]
    pub config: Account<'info, Config>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct RegisterAttestor<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ TapeError::NotAdmin)]
    pub config: Account<'info, Config>,
    /// The attestor signs too, proving it holds the key being admitted.
    pub attestor: Signer<'info>,
    #[account(init_if_needed, payer = admin, space = 8 + Attestor::INIT_SPACE, seeds = [ATTESTOR_SEED, attestor.key().as_ref()], bump)]
    pub attestor_account: Account<'info, Attestor>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct RegisterAttestorAttested<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ TapeError::NotAdmin)]
    pub config: Account<'info, Config>,
    pub attestor: Signer<'info>,
    #[account(init_if_needed, payer = admin, space = 8 + Attestor::INIT_SPACE, seeds = [ATTESTOR_SEED, attestor.key().as_ref()], bump)]
    pub attestor_account: Account<'info, Attestor>,
    /// CHECK: validated in `read_attested_signer` (owner, discriminator, PDA, platform, measurement, expiry).
    pub attested_signer: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AdminAttestor<'info> {
    pub admin: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ TapeError::NotAdmin)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [ATTESTOR_SEED, attestor_account.key.as_ref()], bump = attestor_account.bump)]
    pub attestor_account: Account<'info, Attestor>,
}

#[derive(Accounts)]
#[instruction(tag: [u8; 32], profile_id: [u8; 32])]
pub struct Bind<'info> {
    #[account(mut)]
    pub attestor: Signer<'info>,
    #[account(mut, seeds = [ATTESTOR_SEED, attestor.key().as_ref()], bump = attestor_account.bump)]
    pub attestor_account: Account<'info, Attestor>,
    #[account(init_if_needed, payer = attestor, space = 8 + Profile::INIT_SPACE, seeds = [PROFILE_SEED, profile_id.as_ref()], bump)]
    pub profile: Account<'info, Profile>,
    #[account(init, payer = attestor, space = 8 + Binding::INIT_SPACE, seeds = [BINDING_SEED, tag.as_ref()], bump)]
    pub binding: Account<'info, Binding>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(profile_id: [u8; 32], seq: u32)]
pub struct Publish<'info> {
    #[account(mut)]
    pub attestor: Signer<'info>,
    #[account(mut, seeds = [ATTESTOR_SEED, attestor.key().as_ref()], bump = attestor_account.bump)]
    pub attestor_account: Account<'info, Attestor>,
    #[account(mut, seeds = [PROFILE_SEED, profile_id.as_ref()], bump = profile.bump)]
    pub profile: Account<'info, Profile>,
    #[account(init, payer = attestor, space = 8 + Card::INIT_SPACE, seeds = [CARD_SEED, profile_id.as_ref(), &seq.to_le_bytes()], bump)]
    pub card: Account<'info, Card>,
    pub system_program: Program<'info, System>,
}

#[event]
pub struct AttestorRegistered {
    pub attestor: Pubkey,
    pub mode: u8,
    pub measurement: [u8; 48],
    pub expires_at: i64,
}

#[event]
pub struct WalletBound {
    pub profile: [u8; 32],
    pub tag: [u8; 32],
    pub wallet_count: u8,
}

#[event]
pub struct CardPublished {
    pub card: Pubkey,
    pub profile: [u8; 32],
    pub seq: u32,
    pub commitment: [u8; 32],
}

#[cfg(test)]
mod tests {
    use super::*;

    fn header() -> PayloadHeader {
        PayloadHeader {
            version: 1,
            attestor: Pubkey::new_from_array([9; 32]),
            commitment: [1; 32],
            window_start: 1_000,
            window_end: 2_000,
            issued_at: 2_010,
            wallet_count: 2,
            profile_id: [5; 32],
            bound_since: 900,
        }
    }

    #[test]
    fn accepts_a_fresh_matching_payload() {
        let h = header();
        assert!(check_payload(&h, &h.attestor, &[5; 32], 2, 2_100).is_ok());
    }

    #[test]
    fn rejects_mismatches() {
        let h = header();
        assert!(check_payload(&h, &Pubkey::new_from_array([8; 32]), &[5; 32], 2, 2_100).is_err(), "other signer");
        assert!(check_payload(&h, &h.attestor, &[6; 32], 2, 2_100).is_err(), "other profile");
        assert!(check_payload(&h, &h.attestor, &[5; 32], 3, 2_100).is_err(), "a bound wallet left out");
        assert!(check_payload(&h, &h.attestor, &[5; 32], 2, 2_010 + MAX_PAYLOAD_AGE + 1).is_err(), "stale");
        let mut w = header();
        w.window_end = w.issued_at + 61;
        assert!(check_payload(&w, &w.attestor, &[5; 32], 2, 2_100).is_err(), "window ends after issue");
    }
}

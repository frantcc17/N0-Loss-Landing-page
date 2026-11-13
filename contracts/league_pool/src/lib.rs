//! LeaguePool (SPEC.md, "Contratos Soroban"): one contract for the whole demo. Each epoch
//! is one close of one cohort (cohort number × 100 + day) with its own Merkle root of
//! prizes. Funds come from each cohort's DemoVault (its 30% of the yield) and from the
//! keeper (ads, sponsor and the simulated participants' share); winners claim with a
//! Merkle proof, verified with OpenZeppelin's verifier (sorted pairs, SHA-256).
#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, token, xdr::ToXdr, Address, BytesN, Env, Vec,
};
use stellar_access::ownable;
use stellar_contract_utils::crypto::{merkle::Verifier, sha256::Sha256};

/// About 30 days of ledgers (5 s each); entries are extended to this on every write.
pub const TTL_EXTEND_TO: u32 = 30 * 17_280;
/// Extend when fewer than about 29 days remain.
pub const TTL_THRESHOLD: u32 = TTL_EXTEND_TO - 17_280;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EpochInfo {
    pub root: Option<BytesN<32>>,
    pub total: i128,
    pub funded: i128,
    pub claimed: i128,
    pub expires_at: u64,
}

/// A prize leaf. Hash = SHA-256 of its XDR (an ScMap with keys account, amount, index),
/// built identically by packages/merkle.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Leaf {
    pub index: u32,
    pub account: Address,
    pub amount: i128,
}

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Asset,
    Epoch(u64),
    Claimed(u64, u32),
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum PoolError {
    InvalidAmount = 1,
    RootAlreadyPublished = 2,
    NotFunded = 3,
    NoRoot = 4,
    Expired = 5,
    AlreadyClaimed = 6,
    InvalidProof = 7,
    ExceedsTotal = 8,
    NotExpired = 9,
}

#[contractevent(topics = ["fund"], data_format = "vec")]
pub struct Funded {
    #[topic]
    pub epoch: u64,
    pub from: Address,
    pub amount: i128,
}

#[contractevent(topics = ["root"], data_format = "vec")]
pub struct RootPublished {
    #[topic]
    pub epoch: u64,
    pub root: BytesN<32>,
    pub total: i128,
}

#[contractevent(topics = ["claim"], data_format = "vec")]
pub struct Claimed {
    #[topic]
    pub epoch: u64,
    pub index: u32,
    pub account: Address,
    pub amount: i128,
}

#[contract]
pub struct LeaguePool;

fn load_epoch(e: &Env, epoch: u64) -> EpochInfo {
    e.storage().persistent().get(&DataKey::Epoch(epoch)).unwrap_or(EpochInfo { root: None, total: 0, funded: 0, claimed: 0, expires_at: 0 })
}

fn save_epoch(e: &Env, epoch: u64, info: &EpochInfo) {
    let key = DataKey::Epoch(epoch);
    e.storage().persistent().set(&key, info);
    e.storage().persistent().extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
}

fn asset(e: &Env) -> token::Client<'_> {
    let address: Address = e.storage().instance().get(&DataKey::Asset).expect("asset not set");
    e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
    token::Client::new(e, &address)
}

/// SHA-256 of the leaf's XDR, as packages/merkle computes it.
pub fn leaf_hash(e: &Env, leaf: &Leaf) -> BytesN<32> {
    e.crypto().sha256(&leaf.clone().to_xdr(e)).to_bytes()
}

#[contractimpl]
impl LeaguePool {
    pub fn __constructor(e: Env, admin: Address, asset: Address) {
        ownable::set_owner(&e, &admin);
        e.storage().instance().set(&DataKey::Asset, &asset);
        e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    /// `from` signs. Adds funds to an epoch (DemoVault with its 30%, the keeper with the rest).
    pub fn fund(e: Env, from: Address, epoch: u64, amount: i128) {
        from.require_auth();
        if amount <= 0 {
            panic_with_error!(&e, PoolError::InvalidAmount);
        }
        asset(&e).transfer(&from, &e.current_contract_address(), &amount);
        let mut info = load_epoch(&e, epoch);
        info.funded += amount;
        save_epoch(&e, epoch, &info);
        Funded { epoch, from, amount }.publish(&e);
    }

    /// Admin. Once per epoch; fails if the epoch is not funded for `total`.
    pub fn publish_root(e: Env, epoch: u64, root: BytesN<32>, total: i128, expires_at: u64) {
        ownable::enforce_owner_auth(&e);
        if total < 0 {
            panic_with_error!(&e, PoolError::InvalidAmount);
        }
        let mut info = load_epoch(&e, epoch);
        if info.root.is_some() {
            panic_with_error!(&e, PoolError::RootAlreadyPublished);
        }
        if info.funded < total {
            panic_with_error!(&e, PoolError::NotFunded);
        }
        info.root = Some(root.clone());
        info.total = total;
        info.expires_at = expires_at;
        save_epoch(&e, epoch, &info);
        RootPublished { epoch, root, total }.publish(&e);
    }

    /// Anyone can call it; the money always goes to `account`.
    pub fn claim(e: Env, epoch: u64, index: u32, account: Address, amount: i128, proof: Vec<BytesN<32>>) {
        let mut info = load_epoch(&e, epoch);
        let Some(root) = info.root.clone() else {
            panic_with_error!(&e, PoolError::NoRoot);
        };
        if e.ledger().timestamp() > info.expires_at {
            panic_with_error!(&e, PoolError::Expired);
        }
        let claimed_key = DataKey::Claimed(epoch, index);
        if e.storage().persistent().has(&claimed_key) {
            panic_with_error!(&e, PoolError::AlreadyClaimed);
        }
        let leaf = Leaf { index, account: account.clone(), amount };
        if amount <= 0 || !Verifier::<Sha256>::verify(&e, proof, root, leaf_hash(&e, &leaf)) {
            panic_with_error!(&e, PoolError::InvalidProof);
        }
        if info.claimed + amount > info.total {
            panic_with_error!(&e, PoolError::ExceedsTotal);
        }
        info.claimed += amount;
        save_epoch(&e, epoch, &info);
        e.storage().persistent().set(&claimed_key, &true);
        e.storage().persistent().extend_ttl(&claimed_key, TTL_THRESHOLD, TTL_EXTEND_TO);
        asset(&e).transfer(&e.current_contract_address(), &account, &amount);
        Claimed { epoch, index, account, amount }.publish(&e);
    }

    /// Admin, after `expires_at`. Moves what was not claimed to another epoch.
    pub fn sweep_expired(e: Env, epoch: u64, to_epoch: u64) {
        ownable::enforce_owner_auth(&e);
        let mut info = load_epoch(&e, epoch);
        if info.root.is_none() || e.ledger().timestamp() <= info.expires_at {
            panic_with_error!(&e, PoolError::NotExpired);
        }
        let remaining = info.funded - info.claimed;
        if remaining > 0 {
            info.funded = info.claimed;
            save_epoch(&e, epoch, &info);
            let mut target = load_epoch(&e, to_epoch);
            target.funded += remaining;
            save_epoch(&e, to_epoch, &target);
        }
    }

    pub fn epoch_info(e: Env, epoch: u64) -> EpochInfo {
        load_epoch(&e, epoch)
    }

    pub fn is_claimed(e: Env, epoch: u64, index: u32) -> bool {
        e.storage().persistent().has(&DataKey::Claimed(epoch, index))
    }
}

#[cfg(test)]
mod test;
#[cfg(test)]
mod test_fixture;
